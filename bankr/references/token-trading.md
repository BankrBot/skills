# Token Trading Reference

Buy, sell, swap and bridge through the agent, or swap directly with the CLI or Wallet API. Limit, stop, DCA and TWAP orders are in [automation.md](automation.md); tokenized equities in [tokenized-stocks.md](tokenized-stocks.md).

Swaps run on Base, Ethereum, Polygon, Unichain, World Chain, Arbitrum, BNB Chain, Robinhood Chain, Ink and Solana, and across them (bridging is a cross-chain swap), plus Elysium on its own pools only.

- **Fees:** Bankr charges a 0.5% swap fee, 0.15% with Bankr Club. Some swaps carry none; a Wallet API quote's `feeBps` shows what applies.
- **Unscanned chains:** no token scanner covers World Chain or Elysium, so Bankr checks a token can be sold back before buying it. A buy with nobody in the turn (an order, automation, webhook, Agent API prompt or Wallet API swap) needs the wallet to have accepted the token's risk, which Bankr asks for when an order for it is placed in chat or on the Trade page; otherwise it's refused (`403` on the Wallet API).

## Agent

```
"Swap 0.1 ETH for USDC on Base"
"Buy $50 of BNKR on Base"
"Sell 50% of my PEPE"
"Bridge 0.5 ETH from Ethereum to Base"
"Move 100 USDC from Polygon to Solana"
"Convert 0.1 ETH to WETH" / "Unwrap 0.5 WETH"
"Buy $20 of BNKR and send it to @alice"
```

- **Amounts:** exact (`0.1 ETH`), USD (`$50`) or a percentage of the balance (`50%`).
- **Swap and send:** the output can go to another address, ENS name or X / Farcaster / Telegram handle instead of your wallet — EVM outputs only, not Solana.
- **Chains:** name the chain for anything but the majors. A ticker that exists on several chains gets a question back rather than a guess. A pasted contract address is checked against the chain that actually hosts it, so a token on a less common chain is found even if the chain is guessed wrong.
- **Slippage:** set automatically; ask for a specific tolerance with "with 1% slippage".
- **Your own fee token:** on Base, Bankr may refuse to sell a token you earn creator fees on through its swap and order tools; builders exit through a Glidepath — see [token-deployment.md](token-deployment.md#after-launch).

## Direct swaps (CLI / Wallet API)

```bash
bankr wallet swap --from ETH --to USDC --amount 0.1 --chain base --quote-only   # quote only
bankr wallet swap --from ETH --to USDC --amount 0.1 --chain base                # quote, then execute
```

- **CLI:** same-chain swaps only, no cross-chain; from 0.3.49 `--chain solana` swaps on Solana. `--from` / `--to` take symbols or contract addresses (from 0.3.48 a symbol resolves to the token the agent would pick, and a tie lists the candidates and asks for the address), `--chain` defaults to `base`, and execution uses the quote's `minBuyAmount` as its floor. The CLI sends no idempotency key, so if a swap errors or times out after submitting, check your balances before running it again.
- **Wallet API:** `POST /wallet/swap-quote`, then `POST /wallet/swap`, with token contract addresses (a base58 mint on Solana legs); cross-chain and Solana swaps work here. Set tolerance with `slippageBps` (10–2000, default 500); same-chain fills through the DEX aggregator clamp execution to 200 bps whatever you send, while cross-chain, Solana and most Robinhood Chain legs keep your full tolerance. Routing, the clamp's exact scope, `quoteId`, access rules and the error table are in the [swap docs](https://docs.bankr.bot/wallet-api/swap), schemas in the [OpenAPI spec](https://docs.bankr.bot/openapi/api.yaml). Code against the three rules that move money: send an `idempotencyKey` on every execution, treat `200` with `success: false` as a mined-and-reverted swap, and never blind-retry a `504` or a LaunchLab `502` — the swap may already be on-chain.
