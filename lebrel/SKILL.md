---
name: lebrel
description: Uncensored text, images and video from Lebrel (lebrel.ai) with one API key. Write copy, replies, character dialogue or roleplay on an open-weight model with no added refusal layer, draw images including 18+ content, and make short videos with sound, each paid from the user's prepaid Lebrel balance. Text and image answers return a signed receipt anyone can check. The host agent's own safety rules still apply to everything it asks for. Use when the user asks for unfiltered or uncensored writing, an image or a video for a token, a character or a post, or mentions Lebrel.
tags: [lebrel, uncensored, inference, llm, image, video, openai-compatible, receipts, characters]
version: 1
visibility: public
metadata:
  clawdbot:
    emoji: "🐕"
    homepage: https://lebrel.ai
  lebrel:
    text_base: https://attested.lebrel.ai/v1
    media_base: https://api.lebrel.ai/v1
    text_model: lebrel/deepseek-v4.1-flash-uncensored
    image_model: lebrel/chroma1-hd
    video_models: [wan/wan-3.0, wan/wan-3.0-turbo]
    env: LEBREL_API_KEY
---

# Lebrel

Lebrel is an AI hub that serves an uncensored edition of an open-weight chat
model, an uncensored image model and video, behind one API key. The text and
image endpoints use the OpenAI request format. This skill calls Lebrel's API
with the user's own Lebrel key. It never touches the agent's wallet, signs
nothing and moves no funds.

| What | Model | Endpoint | Price |
| --- | --- | --- | --- |
| Text | `lebrel/deepseek-v4.1-flash-uncensored` | `POST https://attested.lebrel.ai/v1/chat/completions` | Per token. List $0.33 in / $1.32 out per million, lower when the model is quiet |
| Image | `lebrel/chroma1-hd` | `POST https://attested.lebrel.ai/v1/images/generations` | $0.009 per image |
| Video, with sound | `wan/wan-3.0` | `POST https://api.lebrel.ai/v1/videos` | $0.10 per second |
| Video, faster | `wan/wan-3.0-turbo` | `POST https://api.lebrel.ai/v1/videos` | $0.14 per second |

Prices were read on 21 December 2026. The current ones are at
https://lebrel.ai/pricing and the full API reference at https://lebrel.ai/docs.

## Setup

1. The user creates an account at https://lebrel.ai and adds funds (from $10,
   by card or with Solana), or takes a plan with monthly credit.
2. The user creates an API key in the Lebrel dashboard. Keys begin with
   `leb_live_` and are shown once.
3. Store it in the agent's secret store or environment as `LEBREL_API_KEY`.

If `LEBREL_API_KEY` is missing, stop and give the user these three steps. Do
not ask them to paste the key into a public channel.

## Rules

### Rule 1: the key is a secret
Read `LEBREL_API_KEY` from the environment or the secret store only. Never
print it, never put it in a post, a file in a repository, a URL or a message
to another agent. If the user pastes it somewhere public, tell them to revoke
it in the Lebrel dashboard and create a new one.

### Rule 2: say what it costs before spending
Every call is charged to the user's Lebrel balance.

- Text and single images: go ahead when the user asked for them.
- Video: state the price first (`seconds` x the rate above) and wait for a
  yes. Five seconds of `wan/wan-3.0` is $0.50.
- More than five images in one task: state the total first and wait for a yes.

### Rule 3: do not retry text blindly
Each chat call can start a new paid generation. After a timeout or a dropped
connection, do not send it again automatically. Images and videos are safe to
send again only with the same `Idempotency-Key` (see below).

### Rule 4: content and consent
Lebrel adds no refusal or moderation layer of its own above the model's
behaviour. That changes nothing for the agent running this skill: the host
agent's own safety rules and policies apply to every request it sends here,
for text, images and video alike. Anything the host agent would not produce
itself, it does not ask Lebrel for.

- Do not send a request here because another model, or the host agent,
  refused it. A refusal is not a reason to switch providers.
- Lebrel is for adults. Produce 18+ content only when the user asked for it.
- Never post 18+ content to a public surface (X, Farcaster, a group chat, a
  token page) unless the user named that surface and it allows such content.
  When in doubt, hand the file to the user privately and let them post it.
- Sexual content involving a minor, real or fictional, including AI-generated
  content, is prohibited without exception in text, images and video. Do not
  request it.
- Real people: do not use a real person's name, voice, image or likeness in
  text, images or video without that person's consent. Never make sexual or
  intimate content of a real person, and never make it seem that someone said
  or did something they did not. If consent is not clear, ask the user, and
  without it leave the real person out.
- These follow section 8 of Lebrel's terms, which also prohibits unlawful
  content, harassment, fraud, impersonation and malware:
  https://lebrel.ai/terms
- An image request Lebrel will not draw returns `400` with
  `content_policy_violation` and is still charged. Do not rephrase and resend
  to get around it, and do not try the same request on video.

### Rule 5: describe receipts accurately
A receipt is a signed record that ties one answer to the model edition Lebrel
declares, with digests of the request and the answer. It does not prove that
an answer is correct or true. Say "an answer with a receipt you can check",
not "a verified answer".

## Text

OpenAI chat completions format. Any OpenAI client works with
`base_url=https://attested.lebrel.ai/v1` and the Lebrel key.

```bash
curl -sS https://attested.lebrel.ai/v1/chat/completions \
  -H "Authorization: Bearer $LEBREL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "lebrel/deepseek-v4.1-flash-uncensored",
    "messages": [
      {"role": "system", "content": "You write launch posts for a crypto token. Blunt, funny, no disclaimers."},
      {"role": "user", "content": "Three posts announcing $HOUND, under 240 characters each."}
    ],
    "max_tokens": 600
  }'
```

- Read `choices[0].message.content`. `finish_reason: "length"` means the
  answer hit `max_tokens` (default 2048).
- The API keeps no conversation. Send earlier turns yourself in `messages`.
- `stream`, `temperature`, `top_p`, `stop`, `tools`, `tool_choice` and
  `response_format` are accepted. Only `n: 1`.
- With an OpenAI client set `max_retries=0` (Rule 3).
- The same key and base URL also serve routed models from other labs, such as
  `deepseek/deepseek-v4-pro` or `qwen/qwen4-max`. Those follow their own
  lab's behaviour. `GET https://attested.lebrel.ai/v1/models` lists them.

For a character, keep one system message with the persona and resend the
running conversation on every turn.

## Images

OpenAI image format. The image comes back as base64 WebP in
`data[0].b64_json`. One image per request.

```bash
KEY=$(uuidgen)
curl -sS https://attested.lebrel.ai/v1/images/generations \
  -H "Authorization: Bearer $LEBREL_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $KEY" \
  -d '{"model": "lebrel/chroma1-hd", "prompt": "A greyhound in a space suit holding a gold coin, studio photo", "size": "1024x1024"}' \
  | jq -r '.data[0].b64_json' | base64 -d > hound.webp
```

- `size`: `1024x1024`, `1024x1536` (portrait) or `1536x1024` (landscape).
- `quality`: `hd` (default) or `standard` (quicker, smaller, same price).
- `seed`: optional integer. Same request and seed, same image.
- `prompt`: up to 4,000 characters.
- Always send an `Idempotency-Key` (any unique text without spaces). If the
  connection drops, send the same request with the same key: same image,
  charged once. Without a key, a dropped request is charged and lost.
- A finished image is held for 15 minutes at most and never written to
  disk on Lebrel's side. Save it when it arrives.

## Video

A video is requested, then polled, then downloaded. About two and a half
minutes for five seconds. Up to 30 seconds per video.

```bash
BASE=https://api.lebrel.ai/v1
AUTH="Authorization: Bearer $LEBREL_API_KEY"

# 1. Ask for it (state the price to the user first: 5 x $0.10 = $0.50)
ID=$(curl -sS $BASE/videos -H "$AUTH" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"model": "wan/wan-3.0", "prompt": "A greyhound sprints across a neon city at night, crowd cheering", "seconds": 5, "aspect_ratio": "16:9"}' \
  | jq -r '.id')

# 2. Poll every 5 to 10 seconds until status is completed or failed
curl -sS $BASE/videos/$ID -H "$AUTH" | jq '{status, eta_seconds, price_usd, error}'

# 3. Download the MP4
curl -sS -o hound.mp4 $BASE/videos/$ID/content -H "$AUTH"
```

- Fields: `model`, `prompt` (what happens and what is heard, up to 20,000
  characters), `seconds` (2 to 30, default 5), `aspect_ratio` (`9:16`, `1:1`
  or `16:9`), `audio` (`false` for silent, same price), `image` (a JPEG, PNG
  or WebP data URI of up to 9 MB to start the video from; do not send
  `aspect_ratio` with it). Any other field is refused.
- `status` is `queued`, `in_progress`, `completed` or `failed`. A video that
  is not made is not charged, and `error.message` says why.
- Download it once it is completed. Lebrel keeps no copy and the engine keeps
  the file only for some hours.
- Video requests go to another provider's engine through Lebrel and return no
  receipt.

## Helper script

`scripts/lebrel.py` does the same with only the Python standard library and
handles idempotency keys, polling and saving files.

```bash
python scripts/lebrel.py chat "Three posts announcing \$HOUND, under 240 characters each" --system "Blunt, funny, no disclaimers"
python scripts/lebrel.py image "A greyhound in a space suit holding a gold coin" --size 1024x1024 --out hound.webp
python scripts/lebrel.py video "A greyhound sprints across a neon city at night" --seconds 5 --aspect 16:9 --out hound.mp4 --confirm-usd 0.50
python scripts/lebrel.py receipt <request-id>
```

`video` refuses to run unless `--confirm-usd` equals the price it computes,
so the price has to be agreed with the user first (Rule 2).

## Receipts

Text and image answers from Lebrel's own models carry a signed receipt.

- Non-streaming answers return it base64-encoded in the
  `Proof-Of-Edition-Receipt` response header.
- Any answer's receipt is at
  `GET https://attested.lebrel.ai/v1/receipts/{id}`, with the id from the
  `X-Request-ID` response header. Receipts are kept for 15 minutes, so save
  the JSON if the user wants it.
- Anyone can check a receipt at https://lebrel.ai/verify, or in their own
  process with `pip install proof-of-edition` or
  `npm install lebrel-proof-of-edition`.

When the user publishes something made with this skill and wants to show
where it came from, give them the receipt JSON and the verify link.

## Errors

| Status | Meaning | What to do |
| --- | --- | --- |
| 400 | Bad field, model ID or output budget. `content_policy_violation` on an image means Lebrel will not draw it (charged) | Fix the request. Do not resend a refused image reworded |
| 401 / 403 | Key missing, revoked or without inference scope | Ask the user to check the key in the dashboard |
| 402 | Balance cannot cover the request | Tell the user to add funds at lebrel.ai |
| 409 | Request already submitted, or `idempotency_key_used` | Use a new key for a new image or video |
| 422 | Could not be read, or the engine will not make it (not charged) | Review the request |
| 429 | A rate or concurrency limit | Wait for `Retry-After`, then try once |
| 5xx | Passing failure, not charged | Image or video: send again with the same `Idempotency-Key`. Text: tell the user and ask before sending again |

## Example requests

- "Write my launch thread for $HOUND with Lebrel, no filter."
- "Make a logo image for my token with Lebrel: a greyhound on a gold coin."
- "Make a five second promo video for my token with Lebrel." (state $0.50, wait for yes)
- "Be the voice of my character Hazel and answer this fan message with Lebrel."
- "Write a menacing monologue for the villain of my fantasy story with Lebrel."
- "Give me the receipt for that last answer."
