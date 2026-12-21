#!/usr/bin/env python3
"""Lebrel API helper for agents. Python standard library only.

Reads the key from the LEBREL_API_KEY environment variable and never prints it.

  lebrel.py chat "prompt" [--system TEXT] [--model ID] [--max-tokens N]
  lebrel.py image "prompt" [--size WxH] [--quality hd|standard] [--seed N] [--out FILE]
  lebrel.py video "prompt" --confirm-usd PRICE [--seconds N] [--aspect 16:9] [--turbo]
                  [--silent] [--image FILE] [--out FILE]
  lebrel.py video-status ID [--out FILE]
  lebrel.py receipt REQUEST_ID [--out FILE]
"""
import argparse
import base64
import json
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.request
import uuid

TEXT_BASE = "https://attested.lebrel.ai/v1"
MEDIA_BASE = "https://api.lebrel.ai/v1"
TEXT_MODEL = "lebrel/deepseek-v4.1-flash-uncensored"
IMAGE_MODEL = "lebrel/chroma1-hd"
VIDEO_MODELS = {False: ("wan/wan-3.0", 0.10), True: ("wan/wan-3.0-turbo", 0.14)}
USER_AGENT = "lebrel-bankr-skill/1"
PASSING = (500, 502, 503, 504)
POLL_SECONDS = 5


class ApiError(Exception):
    def __init__(self, status, message, retry_after=None):
        super().__init__(f"HTTP {status}: {message}")
        self.status = status
        self.retry_after = retry_after


def key():
    value = os.environ.get("LEBREL_API_KEY", "").strip()
    if not value:
        sys.exit("LEBREL_API_KEY is not set. Create a key in the dashboard at "
                 "https://lebrel.ai and store it in the environment or secret store.")
    return value


def call(method, url, body=None, headers=None, timeout=300, raw=False):
    """One HTTP request. Returns (status, response headers, parsed JSON or bytes)."""
    send = {"Authorization": f"Bearer {key()}", "User-Agent": USER_AGENT}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        send["Content-Type"] = "application/json"
    send.update(headers or {})
    request = urllib.request.Request(url, data=data, headers=send, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            content = response.read()
            return response.status, response.headers, content if raw else json.loads(content)
    except urllib.error.HTTPError as failure:
        text = failure.read().decode("utf-8", "replace")
        try:
            error = json.loads(text).get("error", {})
            message = error.get("message") or text
            if error.get("code"):
                message = f"{error['code']}: {message}"
        except (ValueError, AttributeError):
            message = text[:300]
        raise ApiError(failure.code, message, failure.headers.get("Retry-After")) from None


def call_named(method, url, body, timeout):
    """A request with an Idempotency-Key: safe to send again, charged once."""
    named = {"Idempotency-Key": str(uuid.uuid4())}
    last = None
    for attempt in range(3):
        if attempt:
            time.sleep(POLL_SECONDS)
        try:
            return call(method, url, body, named, timeout)
        except ApiError as failure:
            if failure.status not in PASSING:
                raise
            last = failure
        except OSError as failure:  # dropped connection or timeout
            last = failure
    sys.exit(f"Lebrel could not be reached after three tries: {last}")


def save(path, content):
    with open(path, "wb") as file:
        file.write(content)
    print(f"saved: {path}")


def chat(args):
    messages = []
    if args.system:
        messages.append({"role": "system", "content": args.system})
    messages.append({"role": "user", "content": args.prompt})
    body = {"model": args.model, "messages": messages, "max_tokens": args.max_tokens}
    # No automatic retry: every chat call can start a new paid generation.
    _, headers, answer = call("POST", f"{TEXT_BASE}/chat/completions", body, timeout=600)
    choice = answer["choices"][0]
    print(choice["message"].get("content") or "")
    usage = answer.get("usage", {})
    note = [f"request-id: {headers.get('X-Request-ID', 'unknown')}",
            f"tokens: {usage.get('prompt_tokens', '?')} in, {usage.get('completion_tokens', '?')} out"]
    if choice.get("finish_reason") == "length":
        note.append("cut at max_tokens")
    print(" | ".join(note), file=sys.stderr)


def image(args):
    body = {"model": IMAGE_MODEL, "prompt": args.prompt, "size": args.size, "quality": args.quality}
    if args.seed is not None:
        body["seed"] = args.seed
    _, headers, answer = call_named("POST", f"{TEXT_BASE}/images/generations", body, 300)
    save(args.out, base64.b64decode(answer["data"][0]["b64_json"]))
    print(f"request-id: {headers.get('X-Request-ID', 'unknown')} | price: $0.009")


def wait_for_video(video, out):
    passing = 0
    while video.get("status") in ("queued", "in_progress"):
        time.sleep(POLL_SECONDS)
        try:
            _, _, video = call("GET", f"{MEDIA_BASE}/videos/{video['id']}", timeout=60)
            passing = 0
        except (ApiError, OSError) as failure:
            status = getattr(failure, "status", None)
            if (status is None or status == 429 or status in PASSING) and passing < 3:
                passing += 1
                continue
            raise
    if video.get("status") != "completed":
        message = (video.get("error") or {}).get("message", "no reason given")
        sys.exit(f"video {video.get('id')} was not made and is not charged: {message}")
    _, _, content = call("GET", f"{MEDIA_BASE}/videos/{video['id']}/content", timeout=600, raw=True)
    save(out, content)
    print(f"video: {video['id']} | charged: ${video.get('charged_usd', video.get('price_usd', '?'))}")


def video(args):
    model, rate = VIDEO_MODELS[args.turbo]
    if not 2 <= args.seconds <= 30:
        sys.exit("--seconds must be from 2 to 30")
    price = round(args.seconds * rate, 2)
    if args.confirm_usd is None or abs(args.confirm_usd - price) > 0.005:
        sys.exit(f"This video costs ${price:.2f} ({args.seconds} s of {model} at ${rate:.2f} per second). "
                 f"Tell the user, and when they agree run again with --confirm-usd {price:.2f}")
    body = {"model": model, "prompt": args.prompt, "seconds": args.seconds}
    if args.silent:
        body["audio"] = False
    if args.image:
        kind = mimetypes.guess_type(args.image)[0] or "image/jpeg"
        with open(args.image, "rb") as file:
            body["image"] = f"data:{kind};base64," + base64.b64encode(file.read()).decode("ascii")
    else:
        body["aspect_ratio"] = args.aspect
    _, _, made = call_named("POST", f"{MEDIA_BASE}/videos", body, 120)
    print(f"video: {made['id']} | status: {made.get('status')} | eta: {made.get('eta_seconds', '?')} s")
    wait_for_video(made, args.out)


def video_status(args):
    _, _, made = call("GET", f"{MEDIA_BASE}/videos/{args.id}", timeout=60)
    print(json.dumps({name: made.get(name) for name in
                      ("id", "status", "eta_seconds", "price_usd", "charged_usd", "error")}))
    if args.out and made.get("status") == "completed":
        wait_for_video(made, args.out)


def receipt(args):
    _, _, content = call("GET", f"{TEXT_BASE}/receipts/{args.id}", timeout=60, raw=True)
    if args.out:
        save(args.out, content)
    else:
        print(content.decode("utf-8"))
    print("check it at https://lebrel.ai/verify", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description="Lebrel API helper")
    commands = parser.add_subparsers(dest="command", required=True)

    one = commands.add_parser("chat", help="uncensored text")
    one.add_argument("prompt")
    one.add_argument("--system")
    one.add_argument("--model", default=TEXT_MODEL)
    one.add_argument("--max-tokens", type=int, default=2048)
    one.set_defaults(run=chat)

    one = commands.add_parser("image", help="one image, $0.009")
    one.add_argument("prompt")
    one.add_argument("--size", default="1024x1024", choices=["1024x1024", "1024x1536", "1536x1024"])
    one.add_argument("--quality", default="hd", choices=["hd", "standard"])
    one.add_argument("--seed", type=int)
    one.add_argument("--out", default="lebrel-image.webp")
    one.set_defaults(run=image)

    one = commands.add_parser("video", help="a video with sound, priced per second")
    one.add_argument("prompt")
    one.add_argument("--seconds", type=int, default=5)
    one.add_argument("--aspect", default="16:9", choices=["9:16", "1:1", "16:9"])
    one.add_argument("--turbo", action="store_true", help="wan/wan-3.0-turbo, faster, $0.14 per second")
    one.add_argument("--silent", action="store_true")
    one.add_argument("--image", help="image file the video starts from")
    one.add_argument("--confirm-usd", type=float, help="the price the user agreed to")
    one.add_argument("--out", default="lebrel-video.mp4")
    one.set_defaults(run=video)

    one = commands.add_parser("video-status", help="look at a video, and fetch it with --out")
    one.add_argument("id")
    one.add_argument("--out")
    one.set_defaults(run=video_status)

    one = commands.add_parser("receipt", help="fetch the signed receipt of an answer")
    one.add_argument("id")
    one.add_argument("--out")
    one.set_defaults(run=receipt)

    args = parser.parse_args()
    try:
        args.run(args)
    except ApiError as failure:
        hint = {401: "Check LEBREL_API_KEY in the Lebrel dashboard.",
                403: "Check LEBREL_API_KEY in the Lebrel dashboard.",
                402: "The Lebrel balance cannot cover this. Add funds at https://lebrel.ai",
                429: f"A limit was reached. Wait {failure.retry_after or 'a moment'} and try once."}
        sys.exit(f"{failure} {hint.get(failure.status, '')}".strip())
    except OSError as failure:
        sys.exit(f"Lebrel could not be reached: {failure}. A text request is not sent again "
                 "automatically; ask the user before retrying.")


if __name__ == "__main__":
    main()
