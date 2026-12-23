# Pitfalls

## The account is not the receipt

Every position call goes through the ERC-6551 account, and the account authorises by the receipt's current
owner. So `approve` on the receipt does not help anybody, and a tool that sends `withdraw` to the receipt
will simply fail. If a user says "I sent the call and nothing happened", check the `to` address first.

## Claim to Vault lands in the account, not in the wallet

The card is drawn from the staking contract, not from the ERC-20 balance of the account, and the two
steps the desk offers are named after where the tokens end up. `Claim to Vault` is one call on the
receipt, `claimFor(uint256)`: it moves what the staking contract owes into the receipt's own
account, and the staking contract's view drops to zero the moment it lands. So a holder who claims
and then reads the card sees nothing owed while the tokens are already sitting in their account. The
claim is finished, the withdrawal is not, and the answer to "where are my rewards" is not a second
claim: it is one call on the account, `execute(address,uint256,bytes,uint8)`, carrying a plain
`transfer(address,uint256)` to their wallet, which the desk calls `Withdraw to Wallet` and
`references/flows.md` calls the sweep. Claiming again for a stream that has already landed costs gas
and changes nothing.

## Dust blocks the burn

`close` reverts `StillStaked` while the staking view reports a non zero `stake` or `cooling`. A position can
be fully withdrawn in practice and still hold a few wei of stake, and then the receipt cannot be burned
until that remainder is taken out: start the cooldown for it, wait, withdraw it, and only then close. This
is the most common "why can't I burn this" question, and the answer is always in the numbers, not in the
interface.

Receipt #3 on Base is the worked example, and it is small enough to quote exactly. The deposit put in
9,130.098848925335339806 BNKR and the withdrawal of the body returned 9,130.098848925335158784, so what
stayed behind was 181022 wei, or 0.000000000000181022 BNKR. That dust needed its own cooldown cycle before
the receipt could die: `requestUnstake` for the remainder, 48 hours of waiting, the withdrawal of the dust,
the sweep of the account, and only then `close`. The whole sequence, with block numbers, is in
`references/verification.md`.

## The card is a snapshot

The renderer reads the staking state at the moment it is called. A marketplace caches, so the numbers a user
sees on a marketplace are the numbers from when that marketplace last read, and the stream keeps accruing
after that. The card says `SNAPSHOT` for a reason. When a user says the numbers are stale, read `cardOf`
again rather than assuming a bug.

## Two licences

The receipt is MIT. The renderer is a separate contract and it is not: its source is published on the
explorer for reading only, all rights reserved. Do not copy the renderer's code into anything that ships,
and do not describe it as open source.

## The descriptor can be re-pointed, until it is frozen

The receipt's owner may call `setDescriptor` at any time while `descriptorFrozen()` is false, and then the
card of every receipt, past and future, is drawn by a different contract. `freezeDescriptor()` is one way,
with no unfreeze. If a tool depends on a specific renderer, read `descriptor()` before relying on it. It has happened twice on the deployed receipt: the descriptor was redeployed and re-pointed on 2026-12-10, at blocks 68618552 and 68619150, and again on 2026-12-20, at blocks 72684782 and 72685450, while every receipt stayed where it was. The renderer in use is whatever `descriptor()` answers, which is how to check it rather than reading it off a page. That last switch is permanent: `freezeDescriptor()` ran on 2026-12-20 in transaction `0xbda97366ff19c5ac6bec6eba67116b79837f91b996cb345e655e5c39c946bf49`, block 72 695 874, and `descriptorFrozen()` answers true, so the renderer cannot be moved again.

## Nothing here pays for the user's gas

Reads are free. Writes are the caller's. There is no relay, no subsidised path, and no transaction this
project will pay for on a user's behalf.
