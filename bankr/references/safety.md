# Safety & Access Control Reference

Bankr has two independent layers of controls: **wallet-level** settings at [bankr.bot](https://bankr.bot) → Security, which apply to every surface, and **per-API-key** settings at [bankr.bot/api-keys](https://bankr.bot/api-keys), which apply to one key. A transaction must pass both.

## Wallet-Level Security Settings

These are enforced where transactions are signed, so they cover chat, the agent, the Wallet API, the CLI and x402 alike. Changing them needs a signed-in web session, plus an MFA step-up for a change that loosens them (tightening doesn't ask). An API key can't change them, and no API-key endpoint returns them (a swap quote does report your price-impact ceiling).

| Control | Default | Effect |
|---------|---------|--------|
| Pause all transactions | Off | Blocks every outbound transaction and every signature until unpaused |
| Enable arbitrary contract calls | Off | Needs MFA (see below). While off, blocks the agent's `write_contract`, `submit_raw_transaction` and `deploy_contract` tools and raw `/wallet/submit`, and signing typed data, transactions or 32-byte messages through `/wallet/sign` or the agent's `sign_data`. Named operations like swaps and transfers still work, and so do sign-in messages |
| Daily spending limit | $500 per rolling 24h | Rejects a transaction that would push USD outflow past the limit |
| Per-transaction limit | $500 | Rejects any single transaction priced above the limit |
| Price impact limit | On, 15% | Rejects a swap whose estimated price impact exceeds the limit (adjustable 1–100%, up to 25% without MFA) |
| Permitted recipients | Off | Only allowlisted addresses (plus your own) can receive funds; new entries wait out a cooldown. While on, `/wallet/sign` and `sign_data` sign typed data only as a standard token permit or transfer authorization whose spender or recipient is listed (or your own), and refuse transactions, 32-byte messages and all other typed data (orders and NFT listings included), since their recipient can't be checked; plain messages still sign. Raw `/wallet/submit` is refused while it's on, for the same reason. The agent's raw calls are checked on their `to` address only when they send native value; one that sends none isn't checked, because Bankr doesn't decode the recipient from calldata. Turn off arbitrary contract calls to block those |
| Allow NFT transfers | Off | Turns on only for 10, 30, 60 or 1440 minutes. Off blocks NFT sends, direct ERC-721/1155 transfer calls, operator approvals (`setApprovalForAll`, ERC-721 `approve`) and signed NFT permits, raw ones included; on has no count with MFA and allows 5 per rolling 24h without it. Marketplace sales and revocations aren't counted; NFTs moved inside a batch or smart-wallet call (multicall, Safe, ERC-7579) are |
| Response channels | All on | Per channel (X, Farcaster, Telegram). Bankr stops replying on a disabled channel; Telegram `/start` and wallet linking stay live |

USD limits accept `1` to `1,000,000` (`1,000` without MFA). `0` is rejected, so disable the limit instead, which needs MFA. The recipient cooldown is `0` to `168` hours (default 24), and re-adding a removed recipient restarts it.

### Without MFA

Until the account owner turns on MFA, the daily and per-transaction limits stay on at $1,000 or less, price impact protection stays on at 25% or less, NFT transfers allow at most 5 a day, and arbitrary contract calls stay off: `/wallet/submit` and `/wallet/sign` for transactions, typed data or 32-byte messages answer `403` with `code: "MFA_REQUIRED"`, and the agent's contract tools refuse the same way. Tightening always works. Turning MFA off brings the settings back inside these caps; turning it on leaves contract calls off until the owner switches them on, and on a wallet holding a larger balance the caps stay for 24 hours after MFA goes on. Partner-provisioned wallets have no login, so these caps don't apply to them, and their NFT transfers keep a daily count of 5 instead of a window.

### Spend limits are enforced everywhere

A wallet that has never opened the Security page is still capped at **$500 a day and $500 per transaction**, on every signing path: agent tools, limit/stop/DCA/TWAP order fills, Wallet API swaps (the sell side is priced, cross-chain and Solana legs included) and transfers, raw `/wallet/submit`, x402 paid calls, Polymarket bets, LLM credit top-ups, Bankr Club sign-up, Hyperliquid deposits, Avantis opens (their USDC collateral), NFT collection offers, Glidepath deposits (from the token page or the agent), airdrops, launch dev buys, and direct signer callers. A Club renewal counts toward the daily total but is never refused by a limit (a paused wallet still blocks it). Launch fee recipients and fee-recipient hand-offs must pass the permitted-recipients list. If an integration needs to move more, raise the limit deliberately.

- Each transaction is priced at submission from on-chain quotes (0x on EVM, Jupiter on Solana). If pricing fails while a USD limit is on, the transaction is **rejected**, not waved through.
- Successful transactions count toward the rolling 24h total. The spend log is keyed on transaction hash, so retries can't inflate it.
- Raw `/wallet/submit` has its own rules (the native `value` is priced, calldata counts as $0, and a `403` comes in two shapes). See [sign-submit-api.md](sign-submit-api.md).

### Timed windows

Instead of changing a control indefinitely, an account with MFA can turn the daily, per-transaction or price-impact limit **off**, or arbitrary contract calls **on**, for **10, 30, 60 or 1440 minutes**. Any account can do the same for a response channel, and NFT transfers only ever turn on this way.

- A deadline only ever resolves toward the safer state. A limit turns itself back on; arbitrary calls, NFT transfers and a response channel switch back off.
- Deadlines resolve at read time, so an expired window is already in force at the next transaction.
- Any explicit edit to a control (toggling it or changing its amount) replaces its timer.
- The server computes the deadline from the duration you pick. A client-supplied timestamp is rejected.

A long-running integration shouldn't cache "the limit is off": the window can close without notice.

### Price impact limit

Before a swap is signed, Bankr estimates its price impact and rejects it above your limit. This stops catastrophic fills on thin pools while leaving normal trading alone. If impact can't be estimated, the check fails open, and slippage and minimum-received bounds still protect the fill.

- Over the Wallet API the check uses the quote's fee-exclusive `swapImpactBps`, not `priceImpactBps` (the display figure, which folds in token taxes). The quote also returns your ceiling as `maxPriceImpactBps` (`null` when protection is off), so you can decide before executing.
- A `403` from `/wallet/swap` is your own protection rejecting the fresh execution quote, not an auth or location failure. A `400` with `price_impact_too_high` is the venue refusing a trade its pool can't absorb, so retry smaller.
- **One venue fails closed.** A new Solana token still on its Raydium LaunchLab bonding curve reports no impact figure, so with the limit on, that fallback is refused as no-route. Turn the limit off if you need those fills.

### Token guards

- **Never trade an address copied out of a balance listing.** Airdropped dust that reports a canonical ticker (`USDG`, `USDC`, `USDT`, `EURC`, a native or wrapped symbol) from the wrong address is a standing attack on agents. Bankr treats a negative security verdict on that shape as decisive, so the dust drops out of the portfolio listing. Genuine canonical tokens and tokens you bought through Bankr are never hidden. Name the **ticker** and let Bankr resolve it to the vetted contract.
- The agent refuses to swap a few protected tokens where a swap is almost always a costly mistake, such as staked Avantis (AVNT) on Base. The token stays visible and transferable; exit through its redeem flow.

## API Key Controls

Every key uses the `bk_...` format and carries independent settings, managed at [bankr.bot/api-keys](https://bankr.bot/api-keys). Editing, rotating and revoking a key need a signed-in session (plus a passkey step-up when MFA is on), so an API key can't change its own settings.

| Setting | Gates | New-key default |
|---------|-------|-----------------|
| `walletApiEnabled` | `/wallet/swap-quote`, `/wallet/swap`, `/wallet/transfer`, `/wallet/bridge*`, `/wallet/sign`, `/wallet/submit`, `/wallet/x402-pay` and creator-fee claims. `/wallet/me` and `/wallet/portfolio` work with any key | On |
| `agentApiEnabled` | `/agent/*` (prompt, job status, cancel, project pages), plus files, x402 Cloud, webhooks, skills, MCP servers and apps | On |
| `tokenLaunchApiEnabled` | `/token-launches/deploy` and the agent's launch tool | On |
| `llmGatewayEnabled` | `llm.bankr.bot` and `/llm/credits/*` | Off |
| `readOnly` | See [Read-only keys](#read-only-keys) | Off (keys from `bankr login siwe` start read-only) |
| `allowedIps` | IP and CIDR allowlist | Empty, so any IP |
| `allowedRecipients` | EVM and Solana send allowlist | Empty, so any address |

One key can serve the Agent API, the Wallet API and the LLM gateway. A separate gateway key (`BANKR_LLM_KEY` or `llmKey`) lets you revoke gateway access on its own; see [llm-gateway.md](llm-gateway.md). Each `bankr login email` mints a new key, and the dashboard and email login stop at 30 active keys per account, so revoke stale keys rather than piling them up.

### Read-only keys

- Wallet API writes (`/wallet/swap`, `/wallet/transfer`, `/wallet/bridge/deposit` and `/withdraw`, `/wallet/sign`, `/wallet/submit`, `/wallet/x402-pay`), token deploys, fee or vesting claims and LLM credit transfers answer `403`. Reads work, including `/wallet/swap-quote`.
- `/agent/prompt` still works, but the agent session gets only read tools (prices, balances, portfolio, research). Asked to transact, it explains that the key is read-only.
- **Read-only doesn't cover account management.** A read-only key can still buy or cancel a Bankr Club subscription and, with the gateway flag, top up credits from the wallet, auto top-up included. Writes to files, x402 Cloud, webhooks and project pages answer `403`.

### IP allowlist

`allowedIps` takes single IPs and CIDR ranges. IPv4 ranges must be `/8` or narrower and IPv6 `/16` or narrower; broader ranges are rejected. api.bankr.bot checks it at authentication, before any endpoint runs, and a request from elsewhere gets `403 IP address not allowed`. The LLM gateway (llm.bankr.bot) doesn't enforce it, so don't rely on the allowlist to fence a gateway key.

### Recipient allowlist

`allowedRecipients` limits where this key can send: agent tools with a known recipient, `/wallet/transfer`, `/wallet/x402-pay`, LLM credit transfers, a deploy's fee recipient, and an x402 Cloud endpoint's payout address (deploying one or changing its payout to an unlisted address answers `403 Restricted API key`). A list on either chain restricts both chains; your own addresses still pass, so on a chain with an empty list only they do. `/wallet/transfer` is stricter: it accepts only addresses on the list for the transfer's chain (`solana` on Solana, `evm` otherwise), so a key with only one chain's list can't send on the other. It's independent of the wallet's permitted recipients, and when both are set, both must pass.

**A non-empty allowlist on either chain also refuses operations whose recipient can't be checked:**

- Polymarket buys and sells.
- Hyperliquid perp and spot trades, closes and deposits, and opening Avantis positions. Withdrawing from Hyperliquid to your own wallet still works.
- NFT purchases, Seadrop and Manifold mints, listings, accepting offers and creating collection offers.
- Airdrops (both the general and the top-members tool), scheduled prompt automations, and the agent's raw transactions, contract writes and contract deploys (a listed contract could still pay an unlisted address through its arguments).
- Over the Wallet API: every `/wallet/submit`, and `/wallet/sign` for `eth_signTransaction`, `eth_signTypedData_v4` and a 32-byte `personal_sign` message (`403 Restricted API key`). The agent's `sign_data` refuses typed data and 32-byte messages the same way. Other messages, such as logins, still sign.

The agent's error names the action and points at the key administrator. It isn't transient, so retrying won't help. Swaps are unaffected because their output returns to the wallet. If an agent needs these operations, give it a key without an allowlist and bound it with wallet spend limits and an IP allowlist instead.

### Rotation and revocation

Rotate or revoke keys at [bankr.bot/api-keys](https://bankr.bot/api-keys); there's no key-authenticated endpoint for either. Rotation atomically issues a new key and deactivates the old one. The new key keeps the old one's name, every capability flag, the read-only setting, both allowlists and any custom daily limit, so it needs no re-hardening. Afterwards update wherever the key lives: the host's credential store, `BANKR_API_KEY`, or the CLI config (`bankr config set apiKey`, which asks for the key on 0.3.51+). A rotated or revoked key answers `401 Invalid API key`.

## Rate Limits

### Agent API prompts

`/agent/prompt` has a message quota per account, shared by all its keys, over a rolling 24 hours that starts at the first message:

| Account | Prompts per 24h |
|---------|-----------------|
| Bankr Club | 1,000 |
| No Club, with Max Mode and LLM credit | 100 |
| No Club, no Max Mode | None: `403 subscription_required`, with a `remediation` list |

Max Mode means `maxMode` on the request or a Max Mode model saved on the wallet, with a positive credit balance (see [llm-gateway.md](llm-gateway.md)). A custom daily limit that Bankr sets on a key replaces the 100 or 1,000. An exhausted quota answers `429`:

```json
{
  "error": "Daily limit exceeded",
  "message": "You have reached your daily API limit of 100 messages. Upgrade to Bankr Club for 1000 messages/day. Resets at 2025-01-15T12:00:00.000Z",
  "resetAt": 1736942400000,
  "limit": 100,
  "used": 100
}
```

`resetAt` is a Unix timestamp in milliseconds.

### Other limits

- Wallet API writes (`/wallet/swap`, `/wallet/transfer`, `/wallet/bridge/deposit` and `/withdraw`, `/wallet/sign`, `/wallet/submit`) share a limit of 10 requests per minute per IP.
- Minting keys (the dashboard, `bankr login email`, `bankr login siwe`) is limited to 20 attempts per hour per IP.
- Token launches have their own quotas; see [token-deployment.md](token-deployment.md).

Every limit answers `429`. Back off before retrying, and see [error-handling.md](error-handling.md).

## Credentials

The CLI keeps keys in `~/.bankr/config.json`, which it creates readable by your user only. `bankr logout` deletes the file but doesn't revoke the key. `BANKR_API_KEY` and `BANKR_LLM_KEY` override the file, so prefer them on servers and in CI. Never commit either, and never put a key in client-side code.

The controls above are enforced on the key server-side, so they apply the same way to the CLI and to direct REST calls (the IP allowlist on api.bankr.bot only).

### Host-Managed Credentials (no key on disk)

Sandboxed agents — cloud VMs, hosted assistants, CI runners — do not keep the key
in `~/.bankr/config.json`. The host holds it and supplies it either **in the
process**, as `BANKR_API_KEY`, or **at the network layer**, where an egress proxy
attaches it to outbound requests. Where the value is a stand-in it will not look
like a `bk_...` key; that is correct, not a misconfiguration.

**When `BANKR_API_KEY` is set** — the real key, or a surrogate the host swaps for
the real one at the network boundary — use the CLI as normal. It reads the
variable itself and needs no `bankr login`:

```bash
bankr whoami
bankr wallet portfolio
bankr agent "swap 10 USDC for ETH"
```

**When it is unset and a proxy attaches the credential**, the CLI cannot be used:
it requires a key in the environment or on disk and exits with "Not
authenticated" before any request leaves the process, so the proxy never sees
one. Call the API directly and let the proxy fill the header:

```bash
curl -s https://api.bankr.bot/wallet/portfolio
```

**An unset `BANKR_API_KEY` is not proof that nothing is configured.** Try the call
first: if it succeeds, the host is authenticating you. Never respond to an empty
variable by running `bankr login` or asking the user to paste a key — and do not
send `-H "X-API-Key: "`, since a proxy that only fills absent headers will leave
the empty value in place.

## Running an Agent

Run autonomous agents from a **separate Bankr account** (a different email), so a leaked key or a misbehaving agent can only reach that wallet. Give its key only the flags it needs, turn on read-only unless it must transact, set an IP allowlist for fixed egress, and set a recipient allowlist when it pays a known set of addresses. Keep wallet limits sized to the job. If the agent needs raw `/wallet/submit`, transaction or typed-data signing, or limits above $1,000, that account needs MFA turned on (see [Without MFA](#without-mfa)). Fund the wallet with only what it needs, including native gas, since raw submissions and contract calls pay their own.

## Incident Response

If you suspect a key is compromised:

1. **Pause** the wallet at [bankr.bot](https://bankr.bot) → Security. This blocks every outbound transaction, including ones from agent jobs and automations already running. Revoking the key alone doesn't stop work already past authentication.
2. **Sign out of all** sessions, from the Active sessions panel under Security, if you suspect the account rather than one key. It ends every live session, including the device you're on, but doesn't touch API keys.
3. **Revoke** the key at [bankr.bot/api-keys](https://bankr.bot/api-keys), or rotate it if a deployment still needs one.
4. **Audit** recent transactions, agent jobs and automations before unpausing. Automations are bound to the wallet, not the key, so revoking a key doesn't stop them.
