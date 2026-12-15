# x402 Preflight Audit — Endpoint Catalog

All 16 endpoints accept `POST` with `Content-Type: application/json` and settle via x402 v2 in USDC on Base (`eip155:8453`, `payTo: 0xe30a013ba2d32ce51481006ca5c06f6ede188024`) or Solana (`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`, `payTo: F4FVdS3sM7PF2kwxF4sd6deAMc73RX97Gs5xNTedjrpn`).

## Suite 1 — Code Audit Desk
Base URL: `https://questionnaire-faculty-beauty-generator.trycloudflare.com`
Discovery: `/openapi.json`, `/.well-known/x402`, `/.well-known/paycheck.json`, `/mcp`

| Route | Price (USDC) | Description |
|---|---:|---|
| `POST /v1/qa/json-config-preflight` | $0.01 | Pre-deploy JSON config syntax, duplicate-key, required-key, and unredacted secret check |
| `POST /v1/qa/i18n-json` | $0.02 | JSON localization quality checks (missing keys, placeholder drift) |
| `POST /v1/security/prompt-injection-honeypot-scan` | $0.02 | Scan untrusted text for hidden prompt injections, unsafe shell expansions, and scam markers |
| `POST /v1/reconcile/csv-json` | $0.03 | Exact decimal CSV/JSON ledger reconciliation (missing rows, duplicates, amount/status deltas) |
| `POST /v1/audit/solidity-quickscan` | $0.05 | Heuristic Solidity smart contract security quickscan |
| `POST /v1/code/diff-bug-triage` | $0.05 | Triage unified git diffs for credential leaks, config errors, and code risks |

## Suite 2 — Quant & Web3 Preflight Suite
Base URL: `https://cult-context-rail-hair.trycloudflare.com`
Discovery: `/openapi.json`, `/.well-known/x402`, `/.well-known/paycheck.json`

| Route | Price (USDC) | Description |
|---|---:|---|
| `POST /v1/agent/mcp-tool-schema-validator` | $0.02 | Validate MCP `tools/list` JSON Schema definitions for prompt-injection and unconstrained sinks |
| `POST /v1/defi/amm-slippage-impermanent-loss` | $0.03 | Exact constant-product & concentrated-liquidity AMM slippage, fee breakeven, and IL table |
| `POST /v1/sec/dependency-typosquat-audit` | $0.03 | Audit `package.json` / `requirements.txt` for Damerau-Levenshtein typosquatting and install hooks |
| `POST /v1/quant/sharpe-cvar-tearsheet` | $0.04 | Annualized return, volatility, Sharpe, Sortino, Max Drawdown, 95%/99% VaR/CVaR, Calmar |
| `POST /v1/crypto/evm-tx-risk-preflight` | $0.05 | Decode EVM calldata (`approve`, `permit`, `transferFrom`, `setApprovalForAll`, proxy upgrades) and flag drainage risks |

## Suite 3 — Agent Ops & Release Preflight Suite
Base URL: `https://tigers-unsigned-worm-die.trycloudflare.com`
Discovery: `/openapi.json`, `/.well-known/x402`, `/.well-known/paycheck.json`

| Route | Price (USDC) | Description |
|---|---:|---|
| `POST /v1/ops/cron-systemd-auditor` | $0.02 | Parse crontab/systemd configs, compute next-5 UTC fire times, audit flock/Persistent/hardening |
| `POST /v1/ops/jwt-oidc-security-linter` | $0.03 | Audit JWT headers/claims, JWKS, and OIDC configs for `alg:none`, key confusion, TTL, and redirect risks |
| `POST /v1/ops/github-actions-supplychain-pin` | $0.03 | Audit `.github/workflows/*.yml` for unpinned action tags, `pull_request_target` pwn-requests, and script injection |
| `POST /v1/ops/sql-migration-lock-analyzer` | $0.04 | Detect PostgreSQL/MySQL `ACCESS EXCLUSIVE` lock & table-rewrite hazards with zero-downtime recipes |
| `POST /v1/ops/openapi-breaking-diff` | $0.04 | Compare base vs head OpenAPI 3.x specs for breaking vs non-breaking changes and semver bump |
