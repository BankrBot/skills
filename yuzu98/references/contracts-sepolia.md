# YUZU-98 on Ink Sepolia: addresses and session-key surface

Source: the Ink Sepolia deployment manifest (`deployments/ink-sepolia.json`, redeployed 2026-12-27) and the contract source in `src/`. Testnet only. Mock oracles and a mock router are used for prices and fills.

## Network

| | |
|---|---|
| Chain | Ink Sepolia |
| Chain ID | 763373 (`0xba5ed`) |
| RPC | https://rpc-gel-sepolia.inkonchain.com (fallback https://rpc-qnd-sepolia.inkonchain.com) |
| Explorer (Blockscout) | https://explorer-sepolia.inkonchain.com |
| Gas token | ETH (test) |

The CLI reads `eth_simulateV1` on the Gelato RPC for exact multi-step simulation, and falls back to `eth_estimateGas` if the RPC lacks it.

## Contracts the skill touches

| Name | Address |
|---|---|
| Yuzu98v2 (mainframe, ERC-721 units) | `0xe4cEDd89C251e2132C3c576500b7e33F27CC9b7E` |
| YuzuAccountCompanion | `0xEF69589BCD7721c1eCa7d97a4c8Cf9b2bfc01464` |
| YuzuNavLens | `0xe17bACb39249Ba277F42B242957242581E8e0DE1` |
| YuzuRegistry | `0x09c370701837eE4ea4436e3f476D8EfCb4a4B515` |
| YuzuDistributor | `0x059de3D1784B49da0dF586bE175ac5db8867f1dB` |
| SepoliaRewardNFT (mock) | `0xcbf1a8E9936241581dc4092d3B3CC5E4D082F263` |
| SepoliaRewardDripper (mock) | `0x643D13e369f2cc52Db6163093300C8641Ff01226` |

Each unit's vault is its own ERC-6551 `YuzuAccount`. Resolve it with `Yuzu98v2.getVaultAddress(unitId)`; never assume it.

## Vetted markets (all priced in the registry)

| Symbol | Address | Class |
|---|---|---|
| WETH | `0x4200000000000000000000000000000000000006` | crypto |
| USDG | `0xB85CEaaA7454fEbfF5a8976034b600b2a6Aa26d9` | crypto |
| kBTC | `0x203a15D232fE35833Db016c1415447454b705f18` | crypto |
| wSPYx | `0xB538ab4589BEd283884B5CD30f38C8924ac8B7f8` | xStock |
| wNVDAx | `0xB5A99890ABeC8cf1AcC4E89Ef6b7A0137292a3Ec` | xStock |
| wAAPLx | `0xc05c67b0E0452B427981Dc1991164e831905CEA0` | xStock |
| wTSLAx | `0xF80fE44C337239E6feF0936ae14Fddee0fE19D32` | xStock |
| wSPCXx | `0x89F4660CCFFC6703e904BA8136b9467d2c3EBeFB` | xStock |
| wPLTRx | `0xC540C41da196B0078A3Cc579808e95358Dc86741` | xStock |

Mock USDC (`0x3A7537349B11b304B66b480bDB067A4CaA733DBA`) is **not** priced and is not tradable. The desk fee is taken from the crypto leg of a trade only; an xStock-to-xStock swap pays none.

## Slot 3 session-key rules (from `YuzuAccount.sol`)

- The vault owner binds one key with `setAiSessionKey(address key, uint256 expiry)` (owner-only, vault must be live). `expiry` is a unix timestamp in seconds.
- The key is valid while `msg.sender == aiSessionKey && aiSessionKey != address(0) && block.timestamp <= aiSessionExpiry`.
- The owner or the Cold Guardian can revoke it at any time. A Guardian panic freeze and an NFT transfer of the unit both clear it.
- On this deployment (protocol commit 0539138) the key is accepted by `YuzuAccount.executeTier1Swap`, `executeSlot4Strategy` and `claimExternalNftReward`, and by `YuzuCartridge.supplyToCashLeg` / `withdrawFromCashLeg`. `yuzu.mjs` uses only the first; `autonomy.mjs` covers the others.
- An `eth_call` from an unrelated address to `claimExternalNftReward` on vault #0000 reverts with `OnlyOwnerOrAi`. A live bound session key has not been tested against it.
- Binding, revoking, withdrawing, Tier-3 actions, guardian actions and NFT moves are owner or guardian only and are not in this skill.

## Fences that apply to every session-key swap

| Fence | Rule |
|---|---|
| F2 | Only registry routes between priced assets (`hasActiveRoute`) |
| F3 | One swap's input value is at most 20% of Liquid NAV |
| F4 | Both assets must have fresh price feeds |
| F5 | Each trade must leave Liquid NAV at 99% or more; a rolling 24h loss budget of 300 bps (3%) drains linearly and reverts when exceeded |
| F6 | Seed reserve (`seedUnits`) can never be traded below; the router gets a transfer, never an approval |
| F8 | Output at least 99% of the oracle-fair quote; proceeds are paid to the vault only |
| Desk fee | 25 bps at RAM tier 1 down to 5 bps at tier 5 (`deskFeeBpsFor`), on the crypto leg |

## Exact functions the CLI calls

Writes (signed by the session key):

```
YuzuAccount (vault).executeTier1Swap(address tokenIn, address tokenOut, uint256 amountIn, bytes[] pythUpdateData) payable
YuzuDistributor.claim(uint256 epoch, uint256 tokenId, bytes[] pythUpdateData) payable      // permissionless
```

Reads:

```
Yuzu98v2:            ownerOf(uint256) getVaultAddress(uint256) grade(uint256) isGutted(uint256) boltState(uint256) commissionedCount()
YuzuAccount:         tokenId() aiSessionKey() aiSessionExpiry() guardianFrozen() lossBudgetBps() seedUnits(address) rewardPayoutAsset()
YuzuAccountCompanion: deskFeeBpsFor(address) accountTelemetry(address)
YuzuNavLens:         quote(address,address,uint256) valueOf(address,uint256) getLiquidNavUsd(address) tryGetNav(address)
YuzuRegistry:        hasActiveRoute(address,address) isPricedAsset(address)
YuzuDistributor:     currentEpoch() unitWeight(uint256,uint256) epochClaimed(uint256,uint256) epochPools(uint256)
ERC-20:              balanceOf(address) decimals()
SepoliaRewardNFT:    balanceOf(address)
SepoliaRewardDripper: lastClaim(address) perNft() COOLDOWN()
```

Enums: grade 0 SEALED, 1 PRODUCTION, 2 COMMERCIAL, 3 LABORATORY, 4 PROTOTYPE, 5 HQ_FOUNDER. Seed mode 0 US_BASKET, 1 NON_US_XSTOCK. Bolt 0 UNBOLTED, 1 BOLTED, 2 UNBOLTING (trades need UNBOLTED).

## Autocompound

When the vault's owner has set a reward payout asset (`rewardPayoutAsset`), `YuzuDistributor.claim` pays the epoch's WETH into the vault and the vault swaps it into that asset inside the same transaction (0% desk fee, 50 bps max slippage, only if the payout is at least 0.001 WETH). A session key cannot change that setting; `status` and `claim` only report it.
