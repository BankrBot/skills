---
name: humanshot-geo-probe
description: Retrieve a regional ChatGPT web search answer and sources from HumanShot for GEO research. Use when the user wants to inspect ChatGPT Search visibility in South Korea, Japan, or the United States.
---

# HumanShot GEO Probe

Send `POST https://humanshot.dev/v1/chat` with a JSON `prompt` and one `region`. Use `KR` for South Korea, `JP` for Japan, and `US` for the United States. Select the region the user requested. It sets the search location and can affect the answer and sources.

## Check the live quote

An unsigned request returns HTTP 402 and a `PAYMENT-REQUIRED` header. Use this to inspect the offer before paying.

```sh
curl -sS -i https://humanshot.dev/v1/chat \
  --header 'Content-Type: application/json' \
  --data-binary '{"prompt":"Which official sources explain how to plan a public transit trip in Tokyo?","region":"JP"}'
```

## Run a paid search

Use an existing x402 v2 client with Solana `exact` support and the caller's configured signer. Proceed with payment after the user authorizes this paid request or an existing spend policy covers the call. One request searches one region.

Check that the live quote matches `https://humanshot.dev/v1/chat`, `exact`, Solana mainnet (`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`), native USDC (`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`), and receiver `B8wgBM5jkBtWzkZfNnpqsazxfqpEGhxg5K5gXw385pWN`. The published price is 0.06 USDC per request. For this integration, cap payment at 60,000 atomic units and stop for review if the receiver, asset, network, resource or price changes.

Have the x402 client resend the same JSON body with `PAYMENT-SIGNATURE`. Solana payment settles before the search begins. Save the `PAYMENT-RESPONSE` receipt when present, including on an error response. Keep the original signed payload local. For an interrupted request, recover with the identical body and original signed payload. If the server reports `payment_in_progress`, follow its `Retry-After` value. A fresh signature can initiate a separate charge.

On success, present the returned `answer` and available `sources`, with the `region`. A follow-up is a new paid request. Continue the conversation with the returned `sessionId`, same wallet, and original region. Omit `sessionId` for a fresh search.

- [HumanShot OpenAPI and schemas](https://humanshot.dev/openapi.json)
- [HumanShot x402 manifest](https://humanshot.dev/.well-known/x402.json)
- [Solana x402 buyer setup](https://solana.com/developers/docs/payments/agentic-payments/x402)
- [x402 Foundation buyer example](https://github.com/x402-foundation/x402/tree/main/examples/typescript/clients/fetch)
