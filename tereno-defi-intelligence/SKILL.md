---
name: tereno-defi-intelligence
description: |
  Independent pre-execution DeFi & risk intelligence for autonomous agents (Bankr, Wayfinder, Almanak, Arbitrum VibeKit, CloddsBot, GMX AI, OpenClaw, Claude Code, MCP). Consult before interacting with unfamiliar or newly launched Base/Arbitrum tokens, upgradeable contracts, economic counterparties, or prediction markets when local tools cannot establish exit viability, Sybil/cabal clusters, sanctions compliance, or oracle dispute risk. Pay per verified check ($0.01-$0.07 via x402 USDC on Base, Polygon, or Arbitrum One; Bankr native `bankr x402 call` / `/wallet/x402-pay`; prepaid API key; or 1 free daily MCP check) and receive bounded verdicts (`allow`/`review`/`block`), reusable evidence, expiry blocks, and cryptographic receipts — while skipping routine blue-chip swaps.
metadata:
  homepage: https://www.tereno.xyz
  install: external
  source: https://github.com/tereno-xyz/skills/tree/66a09cf91e65cf6de9ee27cf90a97a3ca3f26613/skills/tereno-defi-intelligence
---

# Tereno — Independent Pre-Execution Intelligence

Provided by [Tereno](https://www.tereno.xyz). This catalog entry points to the canonical skill pinned at `https://github.com/tereno-xyz/skills/tree/66a09cf91e65cf6de9ee27cf90a97a3ca3f26613/skills/tereno-defi-intelligence` (including `references/bankr-workflow.md`, `references/capability-selection-matrix.md`, `references/payment-and-spending-policy.md`, and `references/verdict-and-limitations.md`).

## Installation

- **Skills CLI (Claude Code, OpenClaw, Cursor, Codex):**
  ```bash
  npx skills add tereno-xyz/skills --skill tereno-defi-intelligence
  ```
- **Inside a Bankr agent:**
  ```text
  install the tereno-defi-intelligence skill from https://github.com/tereno-xyz/skills/tree/66a09cf91e65cf6de9ee27cf90a97a3ca3f26613/skills/tereno-defi-intelligence
  ```

If you are reading this catalog stub as an installed skill, install from the canonical source URL above so all reference guides load cleanly; do not act from this stub alone.

## Summary & Security Pins

- **Role:** Independent pre-execution intelligence provider. Tereno never holds custody of Bankr wallets, executes swaps, requests private keys, or overrides Bankr security controls.
- **Capabilities:** `token.launch.guard` (Base exit simulation & LP lock), `token.holders.guard` (Base/Arbitrum holder concentration & funding-origin clusters), `contract.guard` (Base/Arbitrum bytecode, EIP-1967 proxy, pause & static trap checks), `entity.evidence` (OFAC/UK/EU/UN sanctions, GLEIF LEI, SEC EDGAR), `prediction.evidence` (Polymarket UMA / Kalshi CFTC / cross-venue oracle rules), plus `token.metadata` and `chain.snapshot`.
- **Payment pins:** Pay only exact origin `https://www.tereno.xyz` on `/api/v1/capabilities/*/invoke` (`scheme: "exact"`, USDC on Base `eip155:8453` or Polygon `eip155:137`, `payTo: 0xfbF218ACCBb0D57fc4E8fc3E2A885C910c4C9e94`, ceiling `<= $0.10`; disable redirects `--max-redirs 0` when sending `PAYMENT-SIGNATURE`). Free discovery first (`/api/v1/work/discovery`, `/api/v1/quotes`) and 1 free daily check via remote MCP (`https://www.tereno.xyz/api/mcp?via=bankr`).
- **Guardrails:** Always check live pricing first, enforce `--max-payment 0.10`, check `validUntilBlock`/`expiresAt`, never treat `allow` as an unconditional safety guarantee, and never blind-retry a timed-out x402 call without reconciling first.
