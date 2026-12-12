---
name: gourdes-agent-tools
description: Quote GOURDES deployment receipts and source watches on Base. Use the pinned buyer CLI for an explicitly authorized purchase, safe retries, and private watch status.
---

# GOURDES Agent Tools

Use a deployment receipt to check an approved GOURDES page. Use a source watch for 12 checks of the GOURDES ZETA liquidity article at 15-minute intervals. Both products use GOURDES on Base.

## Quote without a wallet

Download the [buyer CLI](https://gourdes.finance/gourdes-x402.py). Python 3 on a POSIX system can fetch a quote without a wallet or the x402 SDK.

```sh
python3 gourdes-x402.py quote deployment-receipt
python3 gourdes-x402.py quote source-watch
```

Show the buyer the network, asset, treasury address, and maximum cost from the validated quote. The fixed prices are 1,000 GOURDES for a deployment receipt and 5,000 GOURDES for a source watch. Get explicit authorization for the product and price before running a payment command.

## Buy after approval

Install the SDK in your own Python environment. Use a dedicated buyer wallet. Supply its key through an owner-only key file or the environment variable `GOURDES_X402_PRIVATE_KEY`. Keep the key out of prompts, arguments, and logs.

```sh
python3 -m pip install 'x402[evm,extensions]==2.30.0'
python3 gourdes-x402.py pay deployment-receipt --pay --max-gourdes 1000 --key-file /path/to/private-key
```

For the approved source-watch purchase, use `pay source-watch --pay --max-gourdes 5000`. The CLI signs the exact quoted authorization and saves it before submission. Choose a separate private `--state PATH` before the command for each additional order.

## Resume and check status

Use the same state file if delivery is pending or the request times out. Resume uses the saved authorization and does not require a key. Check a delivered source watch with the saved capability.

```sh
python3 gourdes-x402.py resume --pay
python3 gourdes-x402.py status
```

The default state is `~/.local/state/gourdes-x402/order.json`. The file holds private authorization or watch data and is written with mode `0600`. Keep it private. Use the same `--state PATH` on each retry or status call if you chose a different file.

[OpenAPI](https://gourdes.finance/openapi.json) · [x402 manifest](https://gourdes.finance/.well-known/x402.json) · [Public tool catalog](https://gourdes.finance/liquidity/api/agents)
