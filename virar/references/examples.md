# Examples

All numbers in a real answer come from the endpoints, fetched in that conversation. The values below show the shape of a reply only.

## "What's Virar doing today?"

Call: `GET https://virar.greyy.cc/api/state`

Reply shape:

> Virar Flagship (Steady), data through `<engineDate>`. Trading window: `<open or closed>`, so deposits are `<instant or queued>` right now.
> Slots, majority first: `<pair>` `<score>` (`<stockPct>`% stock), …
> Rival scores: ETH `<score>`, BTC `<score>`; USDC is fixed at 0, so `<rival>` is the active rival for `<k>` of 8 slots.
> About to change: `<slot>` (`<pendingDays>` confirmation days left).
> Idle USDC earns `<aaveUsdcApy>` on Aave (USDC only).

## "Explain the NVDA slot"

From `/api/state` → the Flagship's slot with `stock: "NVDA"`:

> NVDA is paired with `<rival>` (held `<rivalDaysHeld>` sessions). Over about 1, 3 and 12 months NVDA moved `<d21>`, `<d63>`, `<d252>` against `<rival>`, so the votes are `<votes>` and the score is `<score>`: the slot holds `<stockPct>`% NVDA. It is `<weight>` of the index and `<riskShare>` of its risk. One vote flips if the NVDA/`<rival>` ratio moves `<distToFlip.pct>`.

## "Put $50 in the Flagship"

1. `GET https://virar.greyy.cc/api/tx?action=deposit&index=0&amount=50&address=0xUSER`
2. Show:

> `<summary>` (for example: instant or queued, fee in bps and $, shares at NAV, cap left)
> `<notice>`
> Steps: 1. Approve 50 USDC for the Virar vault · 2. Deposit 50 USDC into Virar Flagship (Steady)
> Confirm?

3. On "yes": submit step 1, wait for confirmation, then step 2:

```bash
bankr wallet submit --to 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 --data <steps[0].data> --chain base
bankr wallet submit --to 0x7573D193B34189F002fa85D41e0Fdf6e191e7764 --data <steps[1].data> --chain base
```

4. Report both transaction hashes.

## "Redeem my Defensive"

1. `GET https://virar.greyy.cc/api/portfolio?address=0xUSER` → position in index 3.
2. `GET https://virar.greyy.cc/api/tx?action=redeem&index=3&amount=max&address=0xUSER`
   - Success: show `summary` (fee, USDC out), confirm, submit.
   - `OUTSIDE_WINDOW` or `INSUFFICIENT_INSTANT_LIQUIDITY`: say so, then offer
     `GET https://virar.greyy.cc/api/tx?action=requestRedeem&index=3&amount=max&address=0xUSER` (free, queued), confirm, submit, and remind the user to claim after it settles.

## "Claim my USDC"

`GET https://virar.greyy.cc/api/tx?action=claim&address=0xUSER` → one step; confirm and submit. `NOTHING_TO_CLAIM` means nothing has settled yet.

## "My Virar portfolio"

`GET https://virar.greyy.cc/api/portfolio?address=0xUSER` → report `summary` (value, deposited, P/L, yield earned, pending, claimable), `positions`, `pending`, `lookThrough`.
