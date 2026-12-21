# Keel Indicators + Bankr

Keel is the research layer: indicator values and rankings for up to 200 Hyperliquid perps, each call quoted free and
paid from the Bankr wallet with x402. Bankr is the execution layer: it trades the same Hyperliquid perps (Bankr's
`bankr/references/hyperliquid.md`, with its own rules, including the regions where opening a position is refused).

1. Screen: "Which of the top 50 Hyperliquid perps have a 4h RSI under 30?" → quote, then one paid call
   (`https://usekeel.io/indicators/v1/rsi?universe=top:50&tf=4h`, $0.10), filtered on the latest values.
2. Check: "Show ETH's daily ATR over the last year" → one history call
   (`https://usekeel.io/indicators/v1/atr?universe=ETH&tf=1d&start=2025-12-20`, $0.03), to size a stop.
3. Act, only on the user's say-so: a Bankr perps order on the coin they pick, with the size and stop they choose.

Keel's calls read market data only: no orders, and no wallet action beyond the payment the user agreed to. Every price
is quoted free before paying (`/indicators/v1/quote`), and a call whose payment settled but failed is computed again
at no charge, or refunded.
