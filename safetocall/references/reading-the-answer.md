# Reading a SafeToCall answer (schema `safetocall/v0.2`)

| Field | Content |
| --- | --- |
| `verdict` | exactly `no_flags_found`, `caution` or `stop`; any other value is malformed: treat it as caution or worse |
| `reason` | the leading verdict signal (or the no_flags_found text); a text for people that can be reworded - the decision field is `verdict` |
| `checked_at_block` | block all chain reads were pinned to |
| `evidence[]` | `{label, what, url}` explorer links backing the answer (`label` equals `what`; answers made before 2026-12-09 carry `what` alone) |
| `schema` | `safetocall/v0.2` |
| `account.type` | `contract`, `eoa`, `eoa-eip7702-delegated`, ...; an address without code gets `caution` |
| `proxy` | proxy pattern and implementation, if any |
| `control` | who can change the contract: `authority_leaves[]` (single key, multisig (Gnosis Safe) with threshold, timelock with delay, governor, unrecognized contract) |
| `code_history` | last upgrade/creation, code age, `upgraded_last_7d`, `code_changed_last_24h` |
| `pending_changes.operations[]` | queued timelock operations against the contract, with ETA (`radar_covers_chain`, `coverage_note` say what the radar sees) |
| `hidden_paths` | bytecode heuristics (delegatecall/call targets held in storage, selfdestruct, ...) |
| `token` | ERC-20 tokens (`null` otherwise): owner powers, pools, LP, buy/sell simulation, `checks_passed`, `checks_not_passed[]` |
| `flags`, `verdict_signals[]` | the individual signals behind the verdict (stop reasons, then caution reasons) |
| `unknowns[]` | `{field, reason}` items that could not be determined (that field is `null`) |
| `not_checked[]` | what this answer did not check; mandatory and never empty (missing or empty = malformed answer) |
| `billing.tier` | `x402` (paid), `free` (free tier) or `internal` (own ACP provider / remote MCP, not charged) |
| `signature` | `{scheme: "EIP-191 personal_sign", signer, message, signature, verify}`, added last over everything else |

## Verdict rules

- `stop`: a queued code or control change executing within 48 hours or executable now; a code change in the last 24 hours; unverified source code on an upgradeable proxy; for tokens, a simulated sell that reverts, fails later or depends on the environment, a sell or buy tax above 10 %, a high round-trip loss, or a blocked transfer.
- `caution`: any other warning signal (for example a single-key admin, a queued change further out, an authority SafeToCall cannot classify, token owner powers, liquidity a single key can pull, or an address with no contract code).
- `no_flags_found`: no listed check raised a warning signal. This is not a statement that the contract is free of bugs or that a transaction to it is harmless. For a token, `no_flags_found` requires `token.checks_passed: true`.

## Token texts (all with verdict `caution`)

- `token: not all token checks passed - deep check recommended: <what did not pass>` (`token.checks_passed` is false)
- a pool contract text ending `... - deep check recommended`
- `liquidity owner not determined (<reason>)`
- `liquidity is not locked - normal for large tokens` (still `caution`, never `no_flags_found`)

These are texts for people and can be reworded; the decision field is the `verdict` word.

## Checking the signature

`GET https://safetocall.xyz/v1/verify?message=<signature.message>&signature=<signature.signature>` checks the signature. `POST https://safetocall.xyz/v1/verify` with the whole answer as the body also checks that the body was not edited (`"signature is genuine but the answer body was modified"`). `GET /v1/signer` returns the service address. All three are free.
