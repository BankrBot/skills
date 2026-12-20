# Trading a Necrolock coin through the Universal Router

Bankr v4 pools are ordinary Uniswap v4 pools with Bankr's hook. Trade them with Uniswap's Universal Router on Base (`0x6fF5693b99212Da76ad316178A184AB56D299b43`). The addresses below are Base's; on BNB Chain use its Universal Router and v4 Quoter from [constants.md](constants.md), with WBNB where this page says WETH (and BNB for ETH).

## Pool key

```ts
const info = await client.launchInfo(token);
const [currency0, currency1] = BigInt(token) < BigInt(info.quote) ? [token, info.quote] : [info.quote, token];
const key = { currency0, currency1, fee: 0x800000, tickSpacing: 200, hooks: info.hook };
// Verify: keccak256(abi.encode(key)) === info.poolId. Try other tick spacings if it does not match.
```

`fee: 0x800000` is the dynamic-fee flag; the hook charges the coin's own fee.

## Quote

V4 Quoter `0x0d5e0f971ed27fbff6c2837bf31316121532048d`, `quoteExactInputSingle({ poolKey, zeroForOne, exactAmount, hookData: "0x" })` via `simulateContract`. `zeroForOne` is true when the input is `currency0`. Set `amountOutMinimum = quoted × (1 − slippage)`.

## Encodings

Universal Router commands: `WRAP_ETH = 0x0b`, `UNWRAP_WETH = 0x0c`, `V4_SWAP = 0x10`.
v4 actions: `SWAP_EXACT_IN_SINGLE = 0x06`, `SETTLE = 0x0b`, `SETTLE_ALL = 0x0c`, `TAKE = 0x0e`, `TAKE_ALL = 0x0f`.
Recipients: `MSG_SENDER = address(1)`, `ADDRESS_THIS = address(2)`. Amount `0` in `TAKE` means the whole open delta.

| Trade | Commands | v4 actions and params |
| --- | --- | --- |
| Buy with ETH (WETH pair) | `WRAP_ETH(ADDRESS_THIS, amountIn)`, `V4_SWAP` | `SWAP_EXACT_IN_SINGLE`, `SETTLE(WETH, amountIn, payerIsUser=false)`, `TAKE_ALL(coin, minOut)`; send `value = amountIn` |
| Sell for ETH (WETH pair) | `V4_SWAP`, `UNWRAP_WETH(MSG_SENDER, minOut)` | `SWAP_EXACT_IN_SINGLE`, `SETTLE_ALL(coin, amountIn)`, `TAKE(WETH, ADDRESS_THIS, 0)` |
| Buy or sell on a USDC / AAPLc pair | `V4_SWAP` | `SWAP_EXACT_IN_SINGLE`, `SETTLE_ALL(tokenIn, amountIn)`, `TAKE_ALL(tokenOut, minOut)` |

`V4_SWAP` input: `abi.encode(bytes actions, bytes[] params)`. `SWAP_EXACT_IN_SINGLE` param: `abi.encode((PoolKey poolKey, bool zeroForOne, uint128 amountIn, uint128 amountOutMinimum, bytes hookData))`.

## Gas limit (required)

Bankr's docs require self-built swaps to raise the gas limit for each Bankr pool on the route, because a liquidity compound can come due inside the swap:

```ts
import { readExtSwapGasHeadroom, SWAP_GAS_HEADROOM } from "@bankr/launch-sdk";
const gas = estimate + SWAP_GAS_HEADROOM /* 960,000 */ + (await readExtSwapGasHeadroom(publicClient, { hook: info.hook, poolId: info.poolId }));
```

Without it a swap can revert with `ExtensionGas` or `CompoundGas`. Gas actually used is unchanged.

## Approvals for ERC-20 inputs (Permit2)

Selling a coin, or paying with USDC / AAPLc:

1. `IERC20(tokenIn).approve(PERMIT2, amountIn)` if the allowance is short.
2. `Permit2.approve(tokenIn, UNIVERSAL_ROUTER, amountIn, expiration)` with a short expiration (e.g. 30 minutes).

Permit2: `0x000000000022D473030F116dDEE9F6B43aC78BA3`.

## When a sell has no quote

Bankr pools open holding only the coin; the pair currency in the pool comes from buyers. If earlier buys were sold back, a sell of any size can fail to quote with `UnexpectedRevertBytes(bytes)` (`0x6190b2b0`) wrapping `NotEnoughLiquidity(bytes32 poolId)` (`0x7a5ed734`). That is a real lack of liquidity, not a quoting bug: tell the user the pool can't buy the coin back right now. Never send a sell with `amountOutMinimum = 0` to get around it.

## Wallet cap and snipe fee

For 24 h after launch no wallet may hold more than 2% of supply; a buy that crosses it reverts. In the first 20 s the fee starts at 50%: quote again right before sending.
