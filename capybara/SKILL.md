---
name: capybara
description: Borrow USDC against the Coinbase tokenized stocks in the Bankr wallet on Base (NVDA, AAPL, AMZN, GOOGL, META, MSFT, TSLA, SPCX) without selling them, through Aave V4's Equities Hub. Also checks the loan and pays it back. Use when the user wants money, cash or USDC from stocks they hold without selling, asks to borrow against or take a loan on their shares, asks how their loan is doing or how safe it is, or wants to repay and get their shares back. NOT for buying or selling stocks, leverage loops, perps, or users in the US.
version: 0.2.0
tags: [base, aave, lending, tokenized-stocks, usdc]
visibility: public
metadata:
  clawdbot:
    homepage: https://capybara-peach.vercel.app
    requires:
      bins: [node]
---

# Capybara: get money without selling your shares

Selling ends the stake. Borrowing keeps it. Capybara lends USDC against the
Coinbase tokenized stocks in this Bankr wallet, using Aave V4's Equities Hub
on Base (chain 8453). The shares stay the user's, locked on Aave; paying the
loan back unlocks them.

**Division of labour.** `scripts/capybara.mjs` (node 18+, no dependencies)
asks Capybara, which reads Base fresh, picks the fewest shares to lock,
applies its lending limits and dry-runs the whole sequence on mainnet as this
wallet. The script then checks every transaction it gets back (see "What the
script checks") and prints them only if they all pass. You own talking to
the user and sending what the script prints. Never build calldata, never pick
share amounts, never re-derive the numbers. If the script exits non-zero,
relay its `say` in one line and stop.

**Funds stay in the Bankr wallet.** Capybara holds no keys and no funds. It
returns unsigned transactions; this wallet signs and sends them.

## Commands

Run from the skill directory. `<wallet>` is this Bankr wallet's own EVM
address on Base.

| Command | Does |
| --- | --- |
| `node scripts/capybara.mjs position <wallet>` | The loan in a sentence: owed, locked, the safe line, weekly cost, what more is on offer. Read-only. |
| `node scripts/capybara.mjs borrow <wallet> <TICKER> <dollars>` | Plans a loan: which shares to lock, the checks, the dry run. Prints the confirmation line and the transactions. |
| `node scripts/capybara.mjs repay <wallet> <dollars\|all>` | Plans a repayment. `all` clears the loan and unlocks every locked share in the same run. |
| `node scripts/selftest.mjs [--live]` | Offline checks of the transaction checks; `--live` adds read-only calls to Capybara. |

Every answer is one JSON object with `ok`, `say` (the line for the user) and,
for borrow and repay, `transactions`: `{to, data, value, chainId,
description}` in the exact order to send.

## Talking to the user

Short, plain, lead with the outcome. Dollars and prices, never health
factors, LTV, reserve ids or selectors unless asked. Nvidia, not NVDAc.

## Borrowing

1. "I need $250 but I don't want to sell my NVDA", "borrow 250 against my
   Apple". If no stock is named, run `position` and use the one held; ask
   only if several are held and the choice matters.
2. Check the wallet has a little ETH on Base for gas (a borrow is up to four
   transactions, about 0.5M gas in total). If it has none, say so before
   anything else.
3. Run `borrow <wallet> NVDA 250`.
4. Ask ONE confirmation, built from `say`, and always keep the safe line in it:
   "Borrow $250 against 3.51 of your NVDA? Safe unless NVDA falls below $101,
   30% under today. About 18¢ a week. yes/no"
5. On yes, send every transaction (see Sending). Then: "Done. $250 USDC is
   in your wallet and your NVDA is still yours." with the last transaction
   link.

The safe line is the point: if the stock falls below it, Aave can sell
locked shares to cover the loan. Never drop it from the confirmation. Never
offer more than the script allows, and never retry a refused borrow with a
bigger amount.

## Checking the loan

"How's my loan?", "am I safe?", "how much can I borrow?": run `position` and
relay `say` nearly as it is. No tables.

## Paying back

- "Pay back $100": `repay <wallet> 100`. The shares stay locked.
- "Pay it all back", "give me my shares back": `repay <wallet> all`.

One confirmation from `say`, then send. If `say` reports too little USDC,
relay it. Offer to swap into USDC only if the user asks.

## Sending

Submit each transaction with Bankr's arbitrary-transaction tool
(`submit_raw_transaction`), ONE AT A TIME, in the order printed: submit, wait
until it is mined, check the receipt succeeded, then the next. One yes covers
the whole run; don't ask again between steps.

- Copy `to`, `data`, `value` and `chainId` exactly as printed. `data` already
  starts with `0x`: never add another, never trim, re-encode or checksum it.
- If a transaction fails, stop. Say which step failed (its `description`),
  then run `position` and work from what the chain says now, never from what
  was meant to happen. Running `borrow` again plans only what is still
  missing.
- If more than a few minutes pass between the plan and the user's yes, run
  the command again first. Prices move, and the check is only good for the
  moment it ran.

## What the script checks

Before printing anything, the script refuses the whole run if any transaction:

- calls anything except Aave V4's MAG7 spoke
  (`0x17905Db0e4A3514467539956c084180616AE7B8D`) or approves anything except
  one of the eight Coinbase stock tokens (for a borrow) or USDC (for a repay);
- approves any spender other than the spoke, or more shares than it locks;
- acts for a wallet other than this one, sends ETH, or targets a chain other
  than Base;
- borrows or repays a different amount from the one asked for, borrows more
  than once, or turns collateral off;
- takes shares back on a part payment.

So a fault or a compromise on Capybara's side can't get this wallet to sign
anything beyond the loan the user agreed to. `selftest.mjs` runs a real
borrow and repay through these checks, plus fifteen tampered copies that must
all be refused.

## Setup the user needs

- **Arbitrary contract calls on.** bankr.bot → Security → Enable arbitrary
  contract calls. It needs MFA, and can be turned on for a set time (10, 30,
  60 or 1440 minutes). Without it, sending is refused with "Arbitrary
  contract calls disabled": tell the user where the switch is.
- A little ETH on Base for gas. Bankr does not sponsor gas for these calls.
- The stock in the Bankr wallet. Coinbase tokenized stocks aren't offered in
  the US, and neither is Capybara.

## Limits, stated plainly

- Capybara offers 70% of Aave's own limit while the US market is open, and
  55% while it is closed or a price feed has gone quiet, so a weekend gap
  doesn't leave the loan at the edge.
- The rate is Aave's variable USDC rate. It moves.
- A big enough fall still costs locked shares. Capybara makes that line
  visible; it can't remove it.

Source, tests and mainnet proofs: https://github.com/Nnadijoshuac/capybara
