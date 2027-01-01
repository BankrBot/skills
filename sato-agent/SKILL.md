---
name: sato-agent
description: Check which chains support swaps, x402 payments, bridging or gift cards in Sato Agent. Use when a builder wants to compare onchain capabilities before choosing a network. This skill only reads the local capability table.
---

# Compare chain support with Sato Agent

Sato Agent turns any agent into an onchain agent: buy and trade tokens, perps, gift cards, payments, bridging and automation, inside limits the owner sets. Works with any agent that can run a command or use MCP.

This skill only answers questions about the installed kit. It does not connect to Bankr, use its account or run a transaction.

## Requirements

The owner installs [Sato Agent](https://github.com/satohubai/sato-agent/tree/v0.7.2#quickstart) separately and puts the executable on the agent's PATH. The lookup needs no wallet, credentials or funds. If the command is missing, give the owner that link and stop. Leave existing skills and configuration alone.

## Lookup

Run only the following fixed command. Keep prompts, token names and URLs out of the command.

```sh
sato-agent chains --json
```

1. Find each requested network by its `label` or `chain` in `chains`.
2. Read `capabilities` on that row. Use `swap`, `x402`, `giftcards`, `bridge_from` or `bridge_to` as appropriate. Report the `supported` boolean and, where supplied, the `reason`.
3. If the lookup fails, or a row or requested field is missing, say which information is unavailable. The top-level capability names alone do not establish support.
4. Report capability only. A supported feature says nothing about a particular route, seller, price, available balance or permission. Stop after answering.

## Examples

- “Can my agent swap tokens and pay an x402 API on Base and BNB Chain?” Compare both fields on both rows. Version 0.7.2 reports swaps on both and x402 only on Base.
- “Can it bridge from Solana to Polygon?” Check the source and destination separately. Version 0.7.2 reports Polygon as a destination and Solana as an unsupported source.

Use the installed version's output whenever it differs from these examples.
