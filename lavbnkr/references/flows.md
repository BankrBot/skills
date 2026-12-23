# Flows, with calldata

Read everything with a public RPC. Write nothing without the user's explicit confirmation, and remember that
the caller pays the gas.

The names in the headings are the names on the desk, so a user and an agent are talking about the same two
buttons. Each one names the call underneath it.

## 1. Read a position

```
cast call $RECEIPT 'cardOf(uint256)((uint256,address,address,uint256,uint256,uint256,uint256,uint256,uint256,uint256,bool,uint256,uint256))' $ID --rpc-url $RPC
cast call $RECEIPT 'ownerOf(uint256)(address)' $ID --rpc-url $RPC
cast call $RECEIPT 'lastTokenId()(uint256)' --rpc-url $RPC
```

Field by field, the twelve words of `cardOf` after `tokenId`: `account`, `token`, `stake`, `points`,
`multiplierBps`, `shareBps`, `earned`, `startAt`, `capAt`, `capped`, `cooling`, `withdrawable`.

Read the position as: is it staked (`stake` not zero), is it cooling (`cooling` not zero), is anything
withdrawable (`withdrawable` not zero), is anything owed in the stream (`earned` not zero).

## 2. Deposit

Two transactions, in this order, and the first one is a plain ERC-20 approval:

1. `approve(receipt, amount)` on BNKR `0x22aF33FE49fD1Fa80c7149773dDe5890D3c76F3b`.
2. `deposit(amount)` on the receipt.

`deposit` mints the next receipt to the caller, creates its ERC-6551 account, stakes from that account and
leaves the receipt with the caller. It is not permissionless on behalf of someone else: the caller gets the
receipt.

One thing about the cooldown that is easy to miss when reading a timeline: the deposit transaction is not a
single token move. It carries internal calls, and the account itself is created inside it, by the canonical
ERC-6551 registry `0x000000006551c19487814612e58FE06813775758`. Depending on how the position is
initialised, the exit cooldown for the body can be opened in that same transaction as well, so the 48 hour
timer starts at the mint rather than at a later call, and a holder who goes looking for the `requestUnstake`
that started it will not find one. The public walkthrough in `references/verification.md` is that case.

## 3. Claim to Vault, permissionless

```
cast send $RECEIPT 'claimFor(uint256)' $ID --rpc-url $RPC <signing flags>
```

Anyone may pay for this call; the tokens land in the receipt's own account, never with the caller. If the
user asks why the rewards are not in their wallet, this is the answer: they are in the account, one step
short of the wallet. The card reads zero from that moment, because it reads the staking contract and not the
account, which is the pitfall `references/pitfalls.md` opens with.

## 4. Withdraw to Wallet

The tokens sit in the account, so the holder moves them with the account's own call:

```
execute(to = BNKR, value = 0, data = transfer(holder, amount), operation = 0)
```

built as the four word head plus the dynamic bytes, which is what the project's own page does. Only the
current holder can call it, because the account authorises by the receipt's owner. The call moves the whole
balance of the account, so it is also the step that picks up a remainder left over from an earlier
withdrawal: on receipt #3 the withdrawal of 2.905286720939526143 BNKR was the claimed stream plus 181022 wei
of dust in a single transfer.

## 5. Start the exit cooldown

The exit is started on the staking contract, from the account, not on the receipt:

```
execute(to = staking, value = 0, data = requestUnstake(amount), operation = 0)
```

After this the position is cooling for 48 hours and the card reads `COOLING 48H`.

## 6. Close and burn

```
cast send $RECEIPT 'close(uint256)' $ID --rpc-url $RPC <signing flags>
```

Only when `stake` and `cooling` are both zero, otherwise `StillStaked`. `close` is the one call that does
the whole tail: it takes the receipt, withdraws whatever is withdrawable, harvests the stream, sweeps the
BNKR in the account to the holder and burns the receipt. After it, `tokenURI` reverts for that id and the
card is gone from every marketplace.

The holder pays. Nobody else can call it: the receipt checks the caller is the owner.

## 7. Read the card

```
cast call $RENDERER 'tokenURI(address,uint256)(string)' $RECEIPT $ID --rpc-url $RPC
```

Decode the base64 JSON, then the base64 SVG inside it. Useful for showing a card without a browser, and for
proving to a user that the picture comes from the chain rather than from a server.

## 8. Transfer or gift a receipt

The position follows the receipt, so moving it is a plain ERC-721 transfer sent by the current
owner:

```
cast send $RECEIPT 'safeTransferFrom(address,address,uint256)' $FROM $TO $ID --rpc-url $RPC <signing flags>
```

`transferFrom(address,address,uint256)` does the same without the receiver callback. Use the three
argument form for an ordinary wallet, and the four argument form, with a `bytes data` argument, when
the recipient is a contract that expects to be told something. Either way it is the holder's call,
and that matters here: the account answers `execute` for whoever owns the receipt, so the address
that signs the transfer is the address that controls the position afterwards.

What moves, and what does not:

* the position moves: the ERC-6551 account, the staked body, the points ramp and the stream that has
  not been claimed
* the ramp is not reset and the 48 hour cooldown does not start. That is the opposite of the exit,
  where `requestUnstake` burns the points proportionally, the cooldown runs, and `close` burns the
  receipt
* the account balance moves with the receipt as well, because the balance belongs to the account and
  the account follows the receipt owner. Sweep it first with the withdrawal in section 4 if it is
  not meant to be part of the gift
* the receipt cannot be transferred to the receipt contract itself: both transfer functions revert
  `ReceiptCannotReturn`

Gifting through X or another chat surface changes nothing mechanically: the sender needs the
recipient's address in full, the sender pays the gas, and nothing here can be undone afterwards.
