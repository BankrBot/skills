# On-chain walkthrough: receipt #3 on Base

This is the receipt the project's own testing used, read back from the chain. It is here because the two
things that are hardest to believe about this contract are both visible in it: a claim that lands in the
account instead of the wallet, and a burn that waits on a remainder too small to see.

Method: Basescan CSV exports of the wallet, the account, the receipt collection and the BNKR token, plus the
calldata and logs of the exit calls read directly from the chain. Balances, blocks, timestamps and parent
methods come from the exports. Selectors and log topics are the decoded calldata.

## Addresses

| Role | Address |
| --- | --- |
| BNKR token (BankrCoin) | `0x22aF33FE49fD1Fa80c7149773dDe5890D3c76F3b` |
| Receipt NFT, collection `lavBNKR Receipt`, ERC-721 | `0xdf6225086120de3Ae6a690Ec6d199bD22EF835A2` |
| Official BNKR staking | `0x88470240FF0663Faefa68B1D7621b472DdD9584A` |
| Canonical ERC-6551 registry | `0x000000006551c19487814612e58FE06813775758` |
| Token bound account of receipt #3 | `0x9ac393395c26785F1ee0b80004392a72f0E54D6F` |
| Wallet that deposited, and holds every receipt | `0x5eA99D1d3CecA20AFeE46ca892Fbbd983cE47977` |

Three addresses, three jobs, and they are easy to conflate: the receipt mints, tracks and burns, the staking
contract holds the BNKR, and the account is the ERC-6551 account derived from the receipt, the only one that
can call the staking contract on the position's behalf.

## The eight steps

The first column is the step as the desk names it where the desk has a button for it, so the labels in a
conversation and the labels in an explorer line up.

| Block | Time (UTC) | Parent method | Step | What happens | BNKR |
| --- | --- | --- | --- | --- | --- |
| 67304901 | 2026-12-07 13:49:15 | Deposit | Deposit | receipt #1 minted | 100 |
| 67352246 | 2026-12-07 16:27:04 | Deposit | Deposit | receipt #2 minted | 1,000 |
| 67444985 | 2026-12-07 21:36:12 | Deposit | Deposit | receipt #3 minted, account created, staked, cooldown opened | 9,130.098848925335339806 |
| 67710543 | 2026-12-08 12:21:24 | Deposit | Deposit | receipt #4 minted | 40,000 |
| 68627186 | 2026-12-10 15:16:52 | Execute | (no button, the cooldown is already open) | `withdraw()`, body back to the account | 9,130.098848925335158784 |
| 68627239 | 2026-12-10 15:17:03 | Execute | Withdraw to Wallet | transfer of the body to the wallet | 9,130.098848925335158784 |
| 68627448 | 2026-12-10 15:17:45 | Claim For | Claim to Vault | called by the wallet, rewards land on the account | 2.905286720939345121 |
| 68630277 | 2026-12-10 15:27:11 | Execute | Start 48 h Cooldown | `requestUnstake(181022)`, a cooldown for the remainder | 0 |
| 69504786 | 2026-12-12 16:02:12 | Execute | (no button, the cooldown is already open) | `withdraw()` of the remainder, back to the account | 0.000000000000181022 |
| 69504842 | 2026-12-12 16:02:24 | Execute | Withdraw to Wallet | sweep of the whole account balance to the wallet | 2.905286720939526143 |
| 69504961 | 2026-12-12 16:02:47 | Close | Close and burn | receipt #3 burned to `0x000...000` | n/a |

Every parent transaction is a zero value call, and the four `Execute` rows are indistinguishable from one
another in a transfer list: what separates them is the inner call and the address it goes to, which is why
the table names the effect rather than the method.

Which call sits under each name, so a reader can go straight to the transaction and check:

| step | call | sent to |
| --- | --- | --- |
| Deposit | `deposit(uint256)`, after `approve(address,uint256)` on BNKR | the receipt |
| Claim to Vault | `claimFor(uint256)` | the receipt |
| Withdraw to Wallet | `execute(address,uint256,bytes,uint8)` carrying `transfer(address,uint256)` | the account |
| Start 48 h Cooldown | `execute(address,uint256,bytes,uint8)` carrying `requestUnstake(uint256)` | the account |
| Close and Burn | `close(uint256)` | the receipt |

## The exit, as it actually ran

The cooldown for the body was not opened by its own transaction. The deposit at block 67444985 carries
internal calls, and the staking contract's logs in it show both its deposit event and its cooldown event, so
the timer started at the mint. That is why no `requestUnstake` exists between 2026-12-07 21:36 and
2026-12-10 15:16, and why a timeline assembled from call data alone looks as if the withdrawal came first.
By the time `withdraw()` ran at block 68627186, 65 hours and 41 minutes had passed, so the 48 hour window
was long closed and it paid out on the spot.

The remainder is the exact difference between what went in and what came out:

`9,130.098848925335339806 - 9,130.098848925335158784 = 0.000000000000181022`

which is 181022 wei, and that is the argument in the `requestUnstake` at block 68630277, eleven minutes
after the body left. It came back 48 hours and 35 minutes later, at block 69504786, and only then could the
receipt be closed.

## Claim to Vault, and why the card reads zero

`Claim to Vault` is the `Claim For` at block 68627448, sent from the wallet straight to the receipt
contract, and the tokens move from the staking contract to the account: 2.905286720939345121 BNKR. From that
moment the rewards are a plain ERC-20 balance on the account, and the staking contract owes nothing, so a
card drawn from the staking contract reads zero while the account holds tokens. Nothing is lost and nothing
needs claiming again: the remaining step is the withdrawal, and `Withdraw to Wallet` at block 69504842 is
the proof that it moves everything, because the amount it moved is the two balances added together:

`2.905286720939345121 (rewards) + 0.000000000000181022 (remainder) = 2.905286720939526143`

Note that the same call sent straight from the wallet also exists at block 67387427 (2026-12-07 18:24:21),
before receipt #3 was minted, for an earlier receipt. A timeline built from an export filtered by the
account address loses both, because neither one passes through the account.

## Invariants worth checking against the numbers

1. All four deposits sum to the swap output:
   `100 + 1,000 + 9,130.098848925335339806 + 40,000 = 50,230.098848925335339806`, exactly what the swap
   through the 1inch router at block 67304070 delivered for 0.0063 ETH. Everything bought went into
   receipts, with no idle balance left behind.
2. The two withdrawals are the deposited body plus the reward:
   `9,130.098848925335158784 + 2.905286720939526143 = 9,133.004135646274684927`, so the net result for
   receipt #3 is `+2.905286720939345121 BNKR` over 2.74 days, about 4.2% APR annualised. The APR is
   arithmetic, not a figure read from the chain.
3. Block gaps and timestamps agree at roughly 4.7 to 5.2 blocks per second across the whole window, which
   is what makes `Close` 23 seconds after the withdrawal.
4. Gas was paid by the wallet on every step, in ETH, about 0.00000985 ETH in total. Nothing was sponsored.

## Only one of the four receipts was closed

Four receipts were minted (blocks 67304901, 67352246, 67444985 and 67710543) and exactly one was burned
(block 69504961). The other three hold 41,100 BNKR of principal between them, and no withdrawal for them
appears in the wallet export. Anything written about "the position" should say which receipt it means.

## What the exports do not show

- The calldata of the exit calls, and the logs inside the deposit. The selectors, and the cooldown event
  that starts the timer, come from reading the transactions directly rather than from the CSV exports.
- The `earned()` figure at any moment, and the account balance over time: the exports carry only movements.
  The card's own reading is the place to get those.
- Anything about receipts #1, #2 and #4 beyond their mint and their deposit amounts.

## Noise, so it does not end up in a timeline

Four spam airdrops of 9 tokens each landed on the wallet (`Phew`, `IPO...nie`, `Bul...oin`, `X PAY`), and
two `Redeem Delegations` calls went through the MetaMask Delegation Manager. None of it has anything to do
with the receipts, and the airdrops follow the deposits rather than causing them.

One more address is worth knowing about: the wallet also called `Execute` on
`0xbeE005ccfC22660f59a98F1B959d512327851Fc0` at block 67353766, five minutes after the second deposit and
before receipt #3 existed. It is a second account, driven the same way, and it is the reason `Execute` in a
row cannot be taken as proof that the call belongs to the receipt you are looking at. Read the `to` field.
