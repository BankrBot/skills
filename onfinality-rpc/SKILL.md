---
name: onfinality-rpc
description: Use OnFinality to verify RPC networks, read EVM logs and Solana accounts, check finalized blocks on Polkadot or Bittensor, and troubleshoot RPC errors across EVM, Solana, Substrate and Cosmos networks.
metadata:
  homepage: https://onfinality.io
  install: external
---

# OnFinality RPC

This catalog entry points to the [OnFinality RPC skill](https://github.com/OnFinality-io/agent-plugins/tree/c65ff67a8d3772b47651ab46d5755f2cbda81250/plugins/onfinality-web3/skills/onfinality-rpc). If only this entry is installed, direct the user to install the full skill from that link before making RPC calls. The full skill includes the network catalog, chain guides and read-only scripts.

## Example requests

- “My app shows a different balance on Base and Base Sepolia. How can I check which network my backend uses?”
- “Show me how to verify the Polkadot relay chain and look up its latest finalized block.”
- “My event log query returns HTTP 429. How should I adjust retries and block ranges?”

Start with offline guidance. Ask before making live reads that may consume quota. Keep authenticated URLs and API keys out of chat and logs. Never request a wallet key, sign a transaction or broadcast one.
