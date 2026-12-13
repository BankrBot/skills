---
name: lavbnkr
description: Read and manage lavBNKR staking receipts on Base. Use when the user asks about a staked BNKR position, a lavBNKR receipt, claiming the stream into the receipt's vault, withdrawing that balance to a wallet, starting the exit cooldown, or closing and burning a receipt. Covers deposit, Claim to Vault, Withdraw to Wallet, the exit cooldown, close, and reading the on-chain card.
---

# lavBNKR receipts

lavBNKR is a staking receipt for BNKR on Base. A deposit stakes BNKR from the receipt's own ERC-6551
account, the receipt is an ERC-721 that carries the position, and the card is drawn on chain by a separate
renderer contract. Selling the receipt moves the position with it, so liquidity comes from the market
instead of from a queue.

A browser desk for the same steps is at https://lavfactory.xyz/lavbnkr. It reads the same chain and
makes the same calls.

## Addresses on Base, chain id 8453

| what | address |
| --- | --- |
| receipt, ERC-721 | `0xdf6225086120de3Ae6a690Ec6d199bD22EF835A2` |
| renderer, one view function | `0x1Fa4f2320C463bfAFB3f698C504FA41F36BbC874` |
| BNKR token | `0x22aF33FE49fD1Fa80c7149773dDe5890D3c76F3b` |
| official BNKR staking | `0x88470240FF0663Faefa68B1D7621b472DdD9584A` |
| ERC-6551 account implementation | `0x41c8f39463A868d3A88af00cd0fe7102F30E44eC` |

The receipt's constructor took exactly those four: `(bnkr, staking, accountImplementation, descriptor)`.

## The one rule that matters

**The position lives in the receipt's own ERC-6551 account, not in the receipt contract.** The account
answers `execute` for whoever owns the receipt, so every call that touches the position (withdraw,
getReward, transfer out) is made *through the account*, while the receipt contract only mints, tracks and
burns. On chain this is visible: exit calls go to the account, not to the receipt. Reading the receipt is
always safe and free; moving funds is not.

## Which call each step makes

The desk names the steps by where the tokens end up, and the two names a holder sees side by side are not
two calls on one contract: they are calls on two different contracts. Nothing here is guesswork, it is the
`to` address in the transaction.

| step | call | on which contract |
| --- | --- | --- |
| Deposit | `deposit(uint256)` | the receipt, after `approve(address,uint256)` on BNKR |
| Claim to Vault | `claimFor(uint256)` | the receipt, and it is permissionless |
| Withdraw to Wallet | `execute(address,uint256,bytes,uint8)` carrying `transfer(address,uint256)` | the receipt's ERC-6551 account |
| Start 48 h Cooldown | `execute(address,uint256,bytes,uint8)` carrying `requestUnstake(uint256)` | the account, aimed at the staking contract |
| Close and Burn | `close(uint256)` | the receipt |

Read it as: `Claim to Vault` is one call on the receipt, `Withdraw to Wallet` is one call on the account
with a token transfer inside it, and the same is true of the cooldown, which is an `execute` on the account
aimed at the staking contract. A `transfer` sent to the receipt, or a `claimFor` sent to the account, is
going to the wrong address and will either revert or do nothing.

## Read first, always

Before proposing anything, read the position:

```
cast call <receipt> 'cardOf(uint256)((uint256,address,address,uint256,uint256,uint256,uint256,uint256,uint256,uint256,bool,uint256,uint256))' <tokenId>
cast call <receipt> 'ownerOf(uint256)(address)' <tokenId>
cast call <receipt> 'positionView(uint256)((uint256,uint256,uint256,uint256,uint256,uint256,uint256,bool,uint256,uint256,uint256,uint256,uint256,uint256,(uint256,uint256,uint256)[]))' <tokenId>
```

`cardOf` is the flat record the renderer reads, `positionView` carries the same fields plus the cooldown
queue. If `ownerOf` reverts, the receipt is burned and there is nothing to manage.

## Flows

`references/flows.md` has the exact calldata for deposit, Claim to Vault, Withdraw to Wallet, the exit
cooldown and Close and Burn, each under the name the desk uses.
`references/contracts.md` has the ABIs, the selectors and the verification data.
`references/pitfalls.md` lists what breaks in practice: a claim landing in the account rather than the
wallet, the dust that blocks a burn, the account versus the receipt, the card being a snapshot, and the two
licences.
`references/verification.md` is a walkthrough of one receipt on Base, from deposit to burn, with block
numbers and the arithmetic, so every claim above can be checked against the chain.

## Hard rules

* **Never sign without an explicit confirmation from the user.** Read-only calls are free; every write
costs the caller gas.
* The user pays the gas. The protocol does not pay for anyone's transactions.
* Do not call `close` unless the position is clear: `stake` and `cooling` must both be zero, otherwise the
contract reverts `StillStaked`.
* Do not send a position call to the receipt. `claimFor` and `close` go to the receipt, everything that
moves the position goes to the account as `execute`.
* Do not describe the card as live: it is drawn from the staking state at the moment it is asked for, and a
marketplace that shows it is showing a snapshot.
* The renderer is a separate contract under a different licence from the receipt. See
`references/pitfalls.md` before reusing any of its code.
