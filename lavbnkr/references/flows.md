# Flows, with calldata

Read everything with a public RPC. Write nothing without the user's explicit confirmation, and remember that
the caller pays the gas.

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

## 3. Claim the stream, permissionless

```
cast send $RECEIPT 'claimFor(uint256)' $ID --rpc-url $RPC <signing flags>
```

Anyone may pay for this call; the tokens land in the receipt's account, never with the caller. If the user
asks why the rewards are not in their wallet, this is the answer: they are in the account, one step short.

## 4. Collect to a wallet

The tokens sit in the account, so the holder moves them with the account's own call:

```
execute(to = BNKR, value = 0, data = transfer(holder, amount), operation = 0)
```

built as the four word head plus the dynamic bytes, which is what the project's own page does.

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
