# Vault autonomy (Ink Sepolia 763373)

Source: `yuzu98-protocol` branch `feat/vault-autonomy-and-crt`, `src/`.

**Deployment status:** the Sepolia contracts were redeployed on 2026-12-27 from `feat/vault-autonomy-and-crt` (commit 0539138). Pre-flight still simulates every call, and nothing is sent if it reverts. The mock claim relay is queued behind the 48h timelock until 2026-12-30 02:11 UTC and needs a finalize transaction.

## Addresses

| Name | Address |
|---|---|
| YuzuRegistry | `0x09c370701837eE4ea4436e3f476D8EfCb4a4B515` |
| YuzuRelativeStrengthAdapter (RS-MOMENTUM) | `0x19153C7Df099Bed680f44e148EfBf163C5285766` |
| YuzuSocketBay | `0xD1e2A2253402531B0C91aa16774be54FA23F8F4b` |
| YuzuCartridge | `0x054E117F7741366f312054A8dE0Ba2b68bF6475B` |
| YuzuAccountCompanion | `0xEF69589BCD7721c1eCa7d97a4c8Cf9b2bfc01464` |
| SepoliaRewardDripper | `0x643D13e369f2cc52Db6163093300C8641Ff01226` |

## Signatures

```
YuzuAccount.slot4Adapter() returns (address)
YuzuAccount.seatSlot4Adapter(address adapter, bytes params)                 // owner only, 0x = default 20% rotation
YuzuAccount.executeSlot4Strategy(bytes[] pythUpdateData) payable            // owner or AI key
YuzuAccount.claimExternalNftReward(address target, bytes data, address[] guardedNfts)
IYuzuCustomStrategy.evaluate(address vault, bytes params) view returns (bool shouldExecute, address tokenIn, address tokenOut, uint256 amountIn)
YuzuCartridge.supplyToCashLeg(uint256 tokenId, address venue, address asset, uint256 amount) returns (uint256 sharesMinted)
YuzuCartridge.withdrawFromCashLeg(uint256 tokenId, address venue, address asset, uint256 sharesToRedeem) returns (uint256 netToVault, uint256 interestSkim)
YuzuCartridge.lendingPositions(uint256 tokenId, address venue, address asset) view returns (uint256 principalSupplied, uint256 receiptShares)
YuzuRegistry.isCartridgeExecutable(address) returns (bool ok, uint256 authorTokenId, uint256 runPriceYuzu)
YuzuRegistry.venues(address) view returns (bool isListed, bool isPaused, bool isLendingMarket, address receiptToken)
SepoliaRewardDripper.claimRewards()                                         // 0x372500ab, allowlisted on the Sepolia registry
```

## Behaviour that matters

- The default ROM is not listed as a cartridge (`isCartridgeExecutable` returns false). The vault skips that check for its default adapter, so the envelope reports it as executable.
- Stored ROM params have no getter. `hasSignal` and the quoted `amountIn` use default params; the pre-flight uses the stored ones.
- There is no unmount. `seatSlot4Adapter(address(0), ...)` reverts.
- **Shared Slot-2 cap, enforced on chain by `YuzuCartridge`.** Cash-leg receipts (all venues) plus open call collateral may not exceed 20% of (Liquid NAV + open call value) per RAM tier; `writeCoveredCall` and `supplyToCashLeg` revert with `ExposureCapExceeded`. Pricing fails closed: a held receipt worth $0 reverts `UnpricedExposure(asset)`, and a stale or paused receipt or call collateral reverts in the lens. The script's headroom check is a pre-flight only. This applies to the autonomy branch source, which the 2026-12-27 Sepolia cartridge was deployed from.
- No lending venue registration was found in the Sepolia registry logs, so the cash leg has mock tests only.
- Quotrons (`0x69b5...7Be1`) and WIRED (`0x7c70...FC6c`) have no code on Sepolia.
- The Companion claim guard reverts with `ClaimPricedAssetDecreased` or `GuardedNftMoved`.
