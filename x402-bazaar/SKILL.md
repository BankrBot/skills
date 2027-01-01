---
name: x402-bazaar
description: |
  Check a token before you buy it, and get a guarded swap your own wallet signs, via x402 Bazaar (402.com.tr),
  on Base, Ethereum, Arbitrum, Optimism, Solana and 10 more chains. token-verdict returns SAFE / CAUTION / AVOID for any token on those chains (honeypot and sell-tax simulation, owner powers,
  exit liquidity, deployer history) with the reasons and a max safe size. safe-swap runs the verdict, applies your
  rules (minVerdict, maxTradeUsd, allowlist) and returns a swap transaction that pays out only to your wallet.
  Triggers: "is this token safe", "check 0x... before I buy", "rug check", "honeypot check", "swap safely",
  "buy X but only if it's safe", any buy of a fresh token on Base, Ethereum, Arbitrum or Solana.
  Payments via x402: USDC on Base (or Solana), no API key or account needed.
---

# x402 Bazaar

Pre-trade safety for agents on Base, Ethereum, Arbitrum, Solana and 11 more chains: check the token, simulate the bundle (`eth_simulateV1`), then swap with guards.

**Base URL:** `https://402.com.tr`
**Docs:** `https://402.com.tr/llms.txt` · catalog: `https://402.com.tr/api/catalog`
**Payment:** x402 USDC on Base or Solana ($0.03 / $0.04 per call, no account), or zero-gas `x-credit-token` minted from Base x402 or a single Ethereum mainnet USDC/USDT transfer (`/credits/ethereum`, signature-free pre-orders & unused principal refunds supported).

## Endpoints

| Endpoint | Price | What it returns |
|---|---|---|
| `GET /api/x402/token-verdict?address=0x…&amountUsd=…` | $0.03 | `verdict` SAFE / CAUTION / AVOID, `confidence`, `headline`, the reasons, `recommendedMaxSizeUsd` |
| `GET /api/x402/safe-swap?sell=USDC&buy=0x…&amount=10&taker=0x…` | $0.04 | `decision` GO / STOP, every check, and on GO a ready-to-sign `transaction` on Base |
| `GET /api/x402/eth-token-verdict?address=0x…` | $0.03 | The same verdict for an Ethereum mainnet ERC-20 token |
| `GET /api/x402/eth-safe-swap?sell=USDC&buy=0x…&amount=50&taker=0x…` | $0.04 | Guarded Ethereum L1 swap (`0x` + `LCX Liberty DEX`, automatic L1 Tether `USDT approve(0)` reset calldata, MEV private-RPC hints & `maxGasPct` guard) |
| `GET /api/x402/arb-token-verdict?address=0x…` | $0.03 | The same verdict for an Arbitrum token |
| `GET /api/x402/arb-safe-swap?sell=USDC&buy=ARB&amount=10&taker=0x…` | $0.04 | The same guarded swap on Arbitrum |
| `GET /api/x402/sol-token-verdict?mint=<SPL mint>` | $0.03 | The same verdict for a Solana SPL token (mint/freeze authority, Token-2022 extensions, Jupiter sellability) |
| `GET /api/x402/sol-safe-swap?sell=USDC&buy=SOL&amount=10&taker=<solana wallet>` | $0.04 | The same guarded swap on Solana, routed through Jupiter |

safe-swap options: `minVerdict` (`SAFE`, `CAUTION` or `UNKNOWN`; default `CAUTION`), `maxTradeUsd`, `maxSlippageBps`, `maxGasPct` (refuse when network gas exceeds this % of trade USD), `allowTokens` (comma-separated allowlist), and `maxMarketLossPct` on EVM chains. On EVM chains supporting `eth_simulateV1`, `safe-swap` also simulates `[resetApprove(0)?, approve, swap, postBuyTransferProbe]` in one stateful block and returns EIP-5792 atomic `erc5792Batch` calls alongside `transaction`.

Free tier: add `&free=1` for one call per service per day without paying (a preview after that).

## From Bankr (fastest)

token-verdict is also hosted on Bankr x402 Cloud, so a Bankr wallet pays it natively with `bankr x402 call`. Same verdict, same $0.03, answered by 402.com.tr:

```bash
# Base (default), Arbitrum or Solana
bankr x402 call "https://x402.bankr.bot/0xa13ac0cedee89fd26b4b60f0371cae0ed48017bf/token-verdict?address=0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed" --max-payment 0.03
bankr x402 call "https://x402.bankr.bot/0xa13ac0cedee89fd26b4b60f0371cae0ed48017bf/token-verdict?chain=solana&mint=So11111111111111111111111111111111111111112" --max-payment 0.03
```

Or ask the agent: "Call the x402 Bazaar token-verdict endpoint on Bankr x402 for 0x4ed4… and tell me the verdict and max safe size." A check that cannot run returns an error and is not charged.

### Check, then buy with Bankr's own swap

On Bankr, keep Bankr's native swap and put the verdict in front of it. Nothing to sign from us, no contract-call permission needed:

```bash
# 1. Verdict ($0.03). Read verdict and recommendedMaxSizeUsd.
bankr x402 call "https://x402.bankr.bot/0xa13ac0cedee89fd26b4b60f0371cae0ed48017bf/token-verdict?address=<TOKEN>&amountUsd=<SIZE>" --max-payment 0.03
# 2. AVOID -> stop. CAUTION -> cap the size at recommendedMaxSizeUsd. SAFE -> go.
bankr wallet swap --from USDC --to <TOKEN> --amount <SIZE> --chain base --quote-only
bankr wallet swap --from USDC --to <TOKEN> --amount <SIZE> --chain base
```

Use `chain=arbitrum` (address) or `chain=solana` (`mint=`) on the verdict for those chains. A verdict that cannot be completed (for example a launch minutes old with no pool history yet) returns an error and is not charged: treat it as "not checked", not as safe.

### Coinbase tokenized stocks on Base (NVDAc, AAPLc, TSLAc...)

Not offered to US persons, nor in some countries. Ask the user to confirm that they may hold them before any buy.

| Endpoint | Price | What it returns |
|---|---|---|
| `GET /api/x402/stock-quote-check?symbol=NVDA&amountUsd=100` | $0.03 | OK / CAUTION / STOP: the price you would pay against the stock's reference price, and whether that reference is frozen |
| `GET /api/x402/stock-safe-swap?sell=USDC&buy=NVDA&amount=25&taker=0x…&notUsPerson=1` | $0.05 | `decision` GO / STOP with every check, and on GO a ready-to-sign transaction that pays out only to `taker` |

`quoteOut` on stock-quote-check takes the number of shares your own route quotes, so you can check a Bankr quote before you accept it:

1. Get a quote only, and send nothing.
2. Call stock-quote-check with `amountUsd` and `quoteOut` from that quote.
3. STOP: do not buy. CAUTION: show the user the reason and ask. OK: show the user the final quote and ask before sending.

Set `notUsPerson=1` only when the user has said so themselves. Never fill it in for them. An answer is a snapshot: check again if the quote changes.

If the agent uses its own key instead of a Bankr wallet, [402 Guard](https://402.com.tr/guard) can hold that key and enforce the owner's limits on these stocks. It cannot sit in front of a Bankr wallet, because Bankr holds that key. It has no security audit yet.

## How to call (x402)

The x402 client handles the 402: it signs the USDC payment and retries.

**TypeScript (@x402/fetch):**
```typescript
import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";

// account: a viem account for the agent wallet (USDC on Base)
const fetchWithPay = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{ network: "eip155:8453", client: new ExactEvmScheme(account) }],
});

const r = await fetchWithPay(
  "https://402.com.tr/api/x402/token-verdict?address=0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed&amountUsd=100",
);
const { data } = await r.json();
// data.verdict → "SAFE" | "CAUTION" | "AVOID"
```

With Bankr, use the Bankr-hosted URL above, or ask the agent to call the 402.com.tr endpoint through its x402 wallet (see the demo in catalog.json).

## Practical flow

1. Before any buy of a token you have not checked: call token-verdict. AVOID → do not buy. CAUTION → size at or below `recommendedMaxSizeUsd`.
2. To buy, call safe-swap with `taker` = the wallet that will sign. On `decision: "GO"`, check the returned `transaction` and send it from that wallet; on `STOP`, show the user the failed checks and stop.
3. The transaction goes only to a known router, sells exactly the amount asked and pays out to `taker`. If `needsApproval` is set, approve exactly that amount for that spender first, then call safe-swap again.

## Safety rules for the agent

- Never sign a transaction from any other source as if it came from safe-swap; send only the `transaction` object returned for your own `taker`.
- A verdict is a snapshot: re-run it before a large buy or a late exit.
- Not financial advice.

## Also available

MCP: hosted at `https://402.com.tr/mcp` (`/api/mcp`), or `npx x402-bazaar-mcp`. Official packages: `x402-bazaar-verdict`, `x402-bazaar-agentkit`, `plugin-x402-bazaar` (npm), `langchain-x402bazaar` and `crewai-x402bazaar` (PyPI).
