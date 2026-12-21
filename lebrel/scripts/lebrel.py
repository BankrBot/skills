#!/usr/bin/env python3
"""Lebrel API helper for agents. Python standard library only.

Reads the key from the LEBREL_API_KEY environment variable and never prints it.

  lebrel.py chat "prompt" --max-tokens N [--system TEXT] [--model ID]
  lebrel.py image "prompt" [--size WxH] [--quality hd|standard] [--seed N] [--out FILE]
  lebrel.py video "prompt" --confirm-usd PRICE [--seconds N] [--aspect 16:9] [--turbo]
                  [--silent] [--image FILE] [--idempotency-key KEY] [--out FILE]
  lebrel.py video-status ID [--out FILE]
  lebrel.py receipt REQUEST_ID [--out FILE]
"""
import argparse
import base64
import json
import mimetypes
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from decimal import Decimal, InvalidOperation

TEXT_BASE = "https://attested.lebrel.ai/v1"
MEDIA_BASE = "https://api.lebrel.ai/v1"
TEXT_MODEL = "lebrel/deepseek-v4.1-flash-uncensored"
IMAGE_MODEL = "lebrel/chroma1-hd"
VIDEO_MODELS = {False: ("wan/wan-3.0", Decimal("0.10")), True: ("wan/wan-3.0-turbo", Decimal("0.14"))}
USER_AGENT = "lebrel-bankr-skill/1"
PASSING = (500, 502, 503, 504)
POLL_SECONDS = 5
# The key is only ever sent to these origins. Downloads elsewhere go without it.
AUTH_ORIGINS = {"https://attested.lebrel.ai", "https://api.lebrel.ai"}
DOWNLOAD_SCHEMES = ("https",)
NAME = re.compile(r"[A-Za-z0-9_-]{1,128}")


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


class Redirected(Exception):
    def __init__(self, location):
        super().__init__(f"redirected to {location}")
        self.location = location


class RefuseRedirect(urllib.request.HTTPRedirectHandler):
    """Never follow a redirect with the key: the 3xx comes back as an error."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class HttpsRedirectOnly(urllib.request.HTTPRedirectHandler):
    """For downloads without the key: follow redirects to allowed schemes only."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urllib.parse.urlsplit(newurl).scheme not in DOWNLOAD_SCHEMES:
            raise urllib.error.URLError(f"refused redirect to {newurl}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


AUTHED = urllib.request.build_opener(RefuseRedirect)
PLAIN = urllib.request.build_opener(HttpsRedirectOnly)


def origin(url):
    parts = urllib.parse.urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}"


def checked_name(value, what):
    if not isinstance(value, str) or not NAME.fullmatch(value):
        sys.exit(f"{what} is not a valid ID: {str(value)[:80]!r}")
    return value


def call(method, url, body=None, headers=None, timeout=300, raw=False):
    """One HTTP request with the key. Returns (status, response headers, parsed JSON or bytes)."""
    if origin(url) not in AUTH_ORIGINS:
        sys.exit(f"refusing to send the key to {origin(url)}")
    send = {"Authorization": f"Bearer {key()}", "User-Agent": USER_AGENT}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        send["Content-Type"] = "application/json"
    send.update(headers or {})
    request = urllib.request.Request(url, data=data, headers=send, method=method)
    try:
        with AUTHED.open(request, timeout=timeout) as response:
            content = response.read()
            return response.status, response.headers, content if raw else json.loads(content)
    except urllib.error.HTTPError as failure:
        if 300 <= failure.code < 400:
            raise Redirected(urllib.parse.urljoin(url, failure.headers.get("Location", ""))) from None
        text = failure.read().decode("utf-8", "replace")
        try:
            error = json.loads(text).get("error", {})
            message = error.get("message") or text
            if error.get("code"):
                message = f"{error['code']}: {message}"
        except (ValueError, AttributeError):
            message = text[:300]
        raise ApiError(failure.code, message, failure.headers.get("Retry-After")) from None


def download(url, timeout=600):
    """Fetch a result that lives somewhere else, without the key."""
    if urllib.parse.urlsplit(url).scheme not in DOWNLOAD_SCHEMES:
        sys.exit(f"refusing to download from {url}")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with PLAIN.open(request, timeout=timeout) as response:
        return response.read()


def call_named(method, url, body, timeout, idempotency_key=None):
    """A request with an Idempotency-Key: safe to send again with the same key, charged once."""
    idempotency_key = checked_name(idempotency_key or str(uuid.uuid4()), "--idempotency-key")
    print(f"idempotency-key: {idempotency_key} (reuse it with --idempotency-key if this run ends "
          "without an answer)", file=sys.stderr)
    named = {"Idempotency-Key": idempotency_key}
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
    sys.exit(f"Lebrel could not be reached after three tries: {last}. It may still have been "
             f"accepted: run again with --idempotency-key {idempotency_key}, never a new key.")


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
    _, headers, answer = call_named("POST", f"{TEXT_BASE}/images/generations", body, 300, args.idempotency_key)
    save(args.out, base64.b64decode(answer["data"][0]["b64_json"]))
    print(f"request-id: {headers.get('X-Request-ID', 'unknown')} | price: $0.009")


def wait_for_video(video, out):
    video_id = checked_name(video.get("id"), "the video ID Lebrel returned")
    passing = 0
    while video.get("status") in ("queued", "in_progress"):
        time.sleep(POLL_SECONDS)
        try:
            _, _, video = call("GET", f"{MEDIA_BASE}/videos/{video_id}", timeout=60)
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
    try:
        _, _, content = call("GET", f"{MEDIA_BASE}/videos/{video_id}/content", timeout=600, raw=True)
    except Redirected as moved:
        content = download(moved.location)
    save(out, content)
    print(f"video: {video_id} | charged: ${video.get('charged_usd', video.get('price_usd', '?'))}")


def usd(text):
    """A finite, positive dollar amount, read exactly."""
    try:
        amount = Decimal(text.strip())
    except (InvalidOperation, AttributeError):
        sys.exit(f"--confirm-usd must be a dollar amount such as 0.50, not {text!r}")
    if not amount.is_finite() or amount <= 0:
        sys.exit(f"--confirm-usd must be a finite amount above zero, not {text!r}")
    return amount


def video(args):
    model, rate = VIDEO_MODELS[args.turbo]
    if not 2 <= args.seconds <= 30:
        sys.exit("--seconds must be from 2 to 30")
    price = (args.seconds * rate).quantize(Decimal("0.01"))
    confirmed = None if args.confirm_usd is None else usd(args.confirm_usd)
    if confirmed != price:
        sys.exit(f"This video costs ${price} ({args.seconds} s of {model} at ${rate} per second). "
                 f"Tell the user, and when they agree run again with --confirm-usd {price}")
    body = {"model": model, "prompt": args.prompt, "seconds": args.seconds}
    if args.silent:
        body["audio"] = False
    if args.image:
        kind = mimetypes.guess_type(args.image)[0] or "image/jpeg"
        with open(args.image, "rb") as file:
            body["image"] = f"data:{kind};base64," + base64.b64encode(file.read()).decode("ascii")
    else:
        body["aspect_ratio"] = args.aspect
    _, _, made = call_named("POST", f"{MEDIA_BASE}/videos", body, 120, args.idempotency_key)
    checked_name(made.get("id"), "the video ID Lebrel returned")
    print(f"video: {made['id']} | status: {made.get('status')} | eta: {made.get('eta_seconds', '?')} s")
    wait_for_video(made, args.out)


def video_status(args):
    _, _, made = call("GET", f"{MEDIA_BASE}/videos/{checked_name(args.id, 'the video ID')}", timeout=60)
    print(json.dumps({name: made.get(name) for name in
                      ("id", "status", "eta_seconds", "price_usd", "charged_usd", "error")}))
    if args.out and made.get("status") == "completed":
        wait_for_video(made, args.out)


def receipt(args):
    _, _, content = call("GET", f"{TEXT_BASE}/receipts/{checked_name(args.id, 'the request ID')}",
                         timeout=60, raw=True)
    if args.out:
        save(args.out, content)
    else:
        print(content.decode("utf-8"))
    print("check it at https://lebrel.ai/verify", file=sys.stderr)


def positive(text):
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError("must be 1 or more")
    return value


def main():
    parser = argparse.ArgumentParser(description="Lebrel API helper")
    commands = parser.add_subparsers(dest="command", required=True)

    one = commands.add_parser("chat", help="uncensored text")
    one.add_argument("prompt")
    one.add_argument("--system")
    one.add_argument("--model", default=TEXT_MODEL)
    one.add_argument("--max-tokens", type=positive, required=True,
                     help="the most output tokens the user agreed to pay for")
    one.set_defaults(run=chat)

    one = commands.add_parser("image", help="one image, $0.009")
    one.add_argument("prompt")
    one.add_argument("--size", default="1024x1024", choices=["1024x1024", "1024x1536", "1536x1024"])
    one.add_argument("--quality", default="hd", choices=["hd", "standard"])
    one.add_argument("--seed", type=int)
    one.add_argument("--idempotency-key", help="the key printed by a run that ended without an answer")
    one.add_argument("--out", default="lebrel-image.webp")
    one.set_defaults(run=image)

    one = commands.add_parser("video", help="a video with sound, priced per second")
    one.add_argument("prompt")
    one.add_argument("--seconds", type=int, default=5)
    one.add_argument("--aspect", default="16:9", choices=["9:16", "1:1", "16:9"])
    one.add_argument("--turbo", action="store_true", help="wan/wan-3.0-turbo, faster, $0.14 per second")
    one.add_argument("--silent", action="store_true")
    one.add_argument("--image", help="image file the video starts from")
    one.add_argument("--confirm-usd", help="the price the user agreed to, such as 0.50")
    one.add_argument("--idempotency-key", help="the key printed by a run that ended without a video ID")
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
    except Redirected as moved:
        sys.exit(f"Lebrel answered with a redirect to {moved.location}; the key was not sent there.")
    except OSError as failure:
        sys.exit(f"Lebrel could not be reached: {failure}. A text request is not sent again "
                 "automatically; ask the user before retrying.")


if __name__ == "__main__":
    main()
