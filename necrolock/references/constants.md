# Necrolock constants, pairs and launch rules

| Item | Base | BNB Chain | Robinhood Chain | Arbitrum | Arc |
| --- | --- | --- | --- | --- | --- |
| chainId | 8453 | 56 | 4663 | 42161 | 5042 |
| Launchpad id | `4n` | `1n` | `4n` | `1n` | `1n` |
| Vanity suffix | `dead` | `dead` | `dead` | `dead` | `dead` |
| Wrapped native | WETH `0x4200000000000000000000000000000000000006` | WBNB `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c` | WETH `0x0bd7d308f8e1639fab988df18a8011f41eacad73` | WETH `0x82aF49447D8a07e3bd95BD0d56f35241523fBab1` | none: USDC `0x3600000000000000000000000000000000000000` is the gas coin and the only pair (an ERC-20, 6 decimals) |
| Uniswap Universal Router | `0x6fF5693b99212Da76ad316178A184AB56D299b43` | `0x1906c1d672b88cd1b9ac7593301ca990f94eae07` | `0x8876789976decbfcbbbe364623c63652db8c0904` | `0xa51afafe0263b40edaef0df8781ea9aa03e381a3` | `0x8876789976decbfcbbbe364623c63652db8c0904` |
| Uniswap v4 Quoter | `0x0d5e0f971ed27fbff6c2837bf31316121532048d` | `0x9f75dd27d6664c475b90e105573e550ff69437b0` | `0x8dc178efb8111bb0973dd9d722ebeff267c98f94` | `0x3972c00f7ed4885e145823eb7c655375d275a1c5` | `0x8dc178efb8111bb0973dd9d722ebeff267c98f94` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | same | same | same | same |
| Explorer | basescan.org | bscscan.com | robinhoodchain.blockscout.com | arbiscan.io | arc.etherscan.io |
| Bankr hook (pool `hooks`) | `client.launchInfo(token).hook` | same | same | same | same |

## Pairs

**Pairs on Base:** **ETH (WETH, default)**, **USDC** `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, **AAPLc** (tokenized Apple) `0xb200000000000000000000C2e324d24d7eEcd1fb`, plus the curated pairs below.

**Pairs on BNB Chain:** **BNB (WBNB, default)**, **USDT** `0x55d398326f99059fF775485246999027B3197955` (18 decimals), **USDC** `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d` (18 decimals). No curated pairs.

**Pairs on Robinhood Chain:** **ETH (WETH, default)**, **USDG** `0x5fc5360d0400a0fd4f2af552add042d716f1d168` (6 decimals), and the curated **ANT** (Anthropic, Robinhood's stock token) `0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373` (18 decimals; same ~$10k start and liquidity floors as Base's curated pairs).

**Pairs on Arbitrum:** **ETH (WETH, default)**, **USDC** `0xaf88d065e77c8cC2239327C5EDb3A432268e5831` (6 decimals). No curated pairs.

**Pairs on Arc:** **USDC** `0x3600000000000000000000000000000000000000` only (6 decimals as an ERC-20; the same balance is the 18-decimal gas coin). No first buy: buy after launch through Permit2. No curated pairs.

## Elysium (chain 99901, gas HYPE)

Necrolock's own copy of the Bankr Launch v4 contracts (not Bankr's; not on bankr.bot or in `@bankr/launch-sdk`). Use the HTTP builder with `chain=elysium`; the SDK and scripts don't cover it.

| Item | Address |
| --- | --- |
| Launchpad id | `1` (vanity `dead`) |
| Factory | `0xDBD23296d2ACc7E74cf0e607986E4cb5435306d4` |
| Pool hook | `0x0cBcEaa2ED2dad7aD23a05C65E1127190647f8cc` |
| Universal Router | `0xa13f7611115752deb2b13813bdde16a5073e4b45` (its swap params add `minHopPriceX36` before `hookData`) |
| v4 Quoter | `0x379f556c5a748bd7cc9baf0f7a344094ac1814f5` |
| Permit2 | `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| Pairs | **HYPE** (WHYPE `0xbA876237B0F021A6c6D852d6c26E107997cC5E81`, default), **USDC** `0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65` (6 decimals) |
| Explorer | elysium.kinetiq.xyz/explorer |

Coin list with prices: `GET https://necrolock.fun/api/elysium/coins` (`?token=0x…` for one coin and its trades). Launch prices are signed, so a launch is valid 15 minutes.

Bankr's live list: `GET https://api.bankr.bot/bankr-v4/quotes?chain=base` (BNB / Robinhood Chain / Arbitrum / Arc: `client.contracts().settings.quotes()`). Skip a pair whose `disabled` is true.

**Only these pairs are allowed on Necrolock.** Refuse any other token as a pair, even if the user insists: arbitrary pair tokens are a scam and tax-token risk. For a curated pair pass `quote: <address>`, `startFdv` worth ~$10,000 at the token's live price (in its base units) and `autoLpBps: 0`; Bankr won't price the coin in USD and holder rewards are paid in that token.

Curated pairs on Base (deep, live liquidity). The builder and `scripts/launch.ts` re-check liquidity before launching and refuses any under $100k total liquidity or $50k 24h volume (`PAIR_ILLIQUID`). The list is every Coinbase tokenized stock or ETF that had at least $100k of liquidity on 2026-12-17; one under the floors at launch time is refused until it trades again.

| Pair | Address | Decimals |
| --- | --- | --- |
| BNKR | `0x22aF33FE49fD1Fa80c7149773dDe5890D3c76F3b` | 18 (Bankr's own half of its cut is waived on BNKR pairs here) |
| NVDAc | `0xb20000000000000000000078ee7ce2fE4908108C` | 8 |
| GOOGLc | `0xb2000000000000000000002D0BA3164cc74f58B7` | 8 |
| AMZNc | `0xb200000000000000000000d9192b6B456483C2E8` | 8 |
| METAc | `0xb2000000000000000000008bC8786B856E61707C` | 8 |
| SNDKc | `0xb200000000000000000000397293Cb8cda9a10c5` | 8 |
| SPCXc | `0xb2000000000000000000007b9fcbd005511aCBd5` | 8 |
| ANTc | `0xb20000000000000000000016e38FD364d271Ba28` | 8 |
| MUc | `0xb200000000000000000000Fd2f87532B90095211` | 8 |
| TSLAc | `0xb2000000000000000000001e800a7f5189430cD0` | 8 |
| AMDc | `0xB2000000000000000000000d8Ce462E99ee7A47B` | 8 |
| ORCLc | `0xb200000000000000000000347AFbA223D7B6b63C` | 8 |
| MSTRc | `0xb2000000000000000000004884b426556b92883d` | 8 |
| HOODc | `0xb2000000000000000000006F944897540579D3f2` | 8 |
| CRCLc | `0xB20000000000000000000019f6E7C675b73C2e4D` | 8 |
| BEc | `0xb20000000000000000000016f9dfe862feBA122b` | 8 |
| NFLXc | `0xb20000000000000000000058B8c947e44011dFE6` | 8 |
| TTWOc | `0xB200000000000000000000f720C26062Bc3067Da` | 8 |
| AVGOc | `0xB200000000000000000000Fc737aeA6196aB5a4c` | 8 |
| HIMSc | `0xB20000000000000000000043a599976181Bcf336` | 8 |
| MCDc | `0xb200000000000000000000d2f4cf2f7DEBB244BB` | 8 |
| MRVLc | `0xB200000000000000000000eC3c4c7395Cc609813` | 8 |
| LLYc | `0xB200000000000000000000f1a0F91e34892E4718` | 8 |
| MRNAc | `0xB200000000000000000000e215e9B76ecBA02468` | 8 |
| NOWc | `0xB20000000000000000000082Cd2C7801305808Df` | 8 |
| UBERc | `0xb200000000000000000000cAE20cb1446462e24c` | 8 |
| IQQc | `0xB20000000000000000000054E32549296d805CB2` | 8 |
| SOXXc | `0xb200000000000000000000eFd976D1442314Ec82` | 8 |
| BRK.Bc | `0xb20000000000000000000024170488e788CBbCb4` | 8 |
| IVVc | `0xb200000000000000000000EdD89A22DAA6Fc7810` | 8 |
| MSFTc | `0xB200000000000000000000Ab99cFa739E253872B` | 8 |
| LITEc | `0xB200000000000000000000eDA6C2c6F11E0F838f` | 8 |
| GMEc | `0xb2000000000000000000007790ed6E48e06eD935` | 8 |
| CRWVc | `0xB200000000000000000000F111184A74720787E6` | 8 |
| WDCc | `0xb2000000000000000000008fde21a1F5c69FeC0b` | 8 |
| INTCc | `0xB2000000000000000000004AFF16039bA04bdFBc` | 8 |

## Launch rules

**The start market cap is fixed at ~$10k on Necrolock.** Both launchpads only accept $9,500–$10,500 on Bankr's listed pairs (the contracts refuse anything else), and the builder and scripts set curated pairs to ~$10k at the live price. Never offer or accept another start.

**Tickers** can use any visible characters (Latin, Chinese, Japanese, emoji…), up to 20, no spaces.

## Fees

Per trade the pool charges the coin's fee (1% on Necrolock coins). Bankr takes 10% of it (never less than 0.025% of the trade), half of which goes to holders. The remaining 90% (the creator bucket) splits:

| Share of the creator bucket | Who |
| --- | --- |
| 20% | Launchpad payee (Necrolock) |
| 46.664% | The coin's creator (fee recipient) |
| 9.336% | Holders (streamed) |
| 24% | Auto-LP (added to the locked pool) |

During the snipe window, the fee above 1% goes to a separate decay bucket: 50% launchpad, 50% creator. Read a coin's exact split with `client.launchInfo(token)` (`creatorShares`, `decayShares`, `fees`). Claims: `client.fees.getOwed(wallet)` and `client.fees.buildClaimAll(wallet)` (unsigned transactions, sent in order).
