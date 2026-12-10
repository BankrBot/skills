---
name: lavbnkr
description: Read and manage lavBNKR staking receipts on Base. Use when the user asks about a staked BNKR position, a lavBNKR receipt, claiming stream rewards, collecting BNKR out of a receipt, starting the exit cooldown, or closing and burning a receipt. Covers deposit, claim, collect, cooldown, close, and reading the on-chain card.
---

# lavBNKR receipts

lavBNKR is a staking receipt for BNKR on Base. A deposit stakes BNKR from the receipt's own ERC-6551
account, the receipt is an ERC-721 that carries the position, and the card is drawn on chain by a separate
renderer contract. Selling the receipt moves the position with it, so liquidity comes from the market
instead of from a queue.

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

`references/flows.md` has the exact calldata for deposit, claim, collect, cooldown and close.
`references/contracts.md` has the ABIs, the selectors and the verification data.
`references/pitfalls.md` lists what breaks in practice: the dust that blocks a burn, the account versus the
receipt, the card being a snapshot, and the two licences.

## Hard rules

* **Never sign without an explicit confirmation from the user.** Read-only calls are free; every write
  costs the caller gas.
* The user pays the gas. The protocol does not pay for anyone's transactions.
* Do not call `close` unless the position is clear: `stake` and `cooling` must both be zero, otherwise the
  contract reverts `StillStaked`.
* Do not describe the card as live: it is drawn from the staking state at the moment it is asked for, and a
  marketplace that shows it is showing a snapshot.
* The renderer is a separate contract under a different licence from the receipt. See
  `references/pitfalls.md` before reusing any of its code.
