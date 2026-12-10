# Pitfalls

## The account is not the receipt

Every position call goes through the ERC-6551 account, and the account authorises by the receipt's current
owner. So `approve` on the receipt does not help anybody, and a tool that sends `withdraw` to the receipt
will simply fail. If a user says "I sent the call and nothing happened", check the `to` address first.

## Dust blocks the burn

`close` reverts `StillStaked` while the staking view reports a non zero `stake` or `cooling`. A position can
be fully withdrawn in practice and still hold a few wei of stake, and then the receipt cannot be burned
until that remainder is taken out: start the cooldown for it, wait, withdraw it, and only then close. This
is the most common "why can't I burn this" question, and the answer is always in the numbers, not in the
interface.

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
with no unfreeze. If a tool depends on a specific renderer, read `descriptor()` before relying on it.

## Nothing here pays for the user's gas

Reads are free. Writes are the caller's. There is no relay, no subsidised path, and no transaction this
project will pay for on a user's behalf.
