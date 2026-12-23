# Contracts, ABIs, selectors, verification

All on Base, chain id 8453. Nothing here needs a private key to read.

## Receipt, `0xdf6225086120de3Ae6a690Ec6d199bD22EF835A2`

ERC-721, MIT licence. Its own source is 15 238 bytes, md5 `fc9ff2d63cd723edd6304f882dc4e156`, sha256
`0x7c9e13695400f229f2a8a505e1cf79832c24b4e401dc12959e637b09464e6594`. Compare that hash before you trust
a local copy of the source.

Minimal ABI for the flows in this skill:

```solidity
function deposit(uint256 amount) external;                       // 0xb6b55f25
function claimFor(uint256 tokenId) external;                     // 0xbd2fb91d
function close(uint256 tokenId) external;                        // 0x0aebeb4e
function cardOf(uint256 tokenId) external view returns (Card memory);   // 0xc22b8d82
function positionView(uint256 tokenId) external view returns (PositionView memory); // 0x09bcafd9
function accountOf(uint256 tokenId) external view returns (address);    // 0x8f4e4321
function accountFor(uint256 tokenId) external view returns (address);   // 0x1568a237
function lastTokenId() external view returns (uint256);          // 0xf84ddf0b
function ownerOf(uint256 tokenId) external view returns (address);      // 0x6352211e
function tokenURI(uint256 tokenId) external view returns (string memory); // 0xc87b56dd
function descriptor() external view returns (address);           // 0x303e74df
function setDescriptor(address) external;                        // 0x01b9a397
function freezeDescriptor() external;                            // owner only, one way
function contractURI() external view returns (string memory);    // 0xe8a3d485, forwards to the renderer
```

`Card` is the flat record the renderer reads:

```solidity
struct Card {
  uint256 tokenId; address account; address token; uint256 stake; uint256 points;
  uint256 multiplierBps; uint256 shareBps; uint256 earned; uint256 startAt; uint256 capAt;
  bool capped; uint256 cooling; uint256 withdrawable;
}
```

`PositionView` carries the same fields plus a dynamic cooldown queue, so it is a tuple with a trailing
array and cannot be decoded as a fixed record.

## ERC-6551 account, one per receipt

| | |
| --- | --- |
| implementation | `0x41c8f39463A868d3A88af00cd0fe7102F30E44eC` |

The implementation is the third argument of the receipt's constructor, and it is one of the five inputs the
account address is derived from: implementation, salt, chain id, the receipt contract and the token id. It
is pinned here rather than treated as a setting, because a swap after the first mint would not move an
account that already exists, it would only send the next one somewhere else. That makes the choice final in
practice, and worth reading before the first deposit rather than after it.

```solidity
function execute(address to, uint256 value, bytes calldata data, uint8 operation) external; // 0x51945447
```

The account authorises by the receipt's current owner, so it never needs an approval and it cannot be
driven by anyone else. This is where every position call goes: on chain the exit calls land on the account,
never on the receipt.

## Renderer, `0xe71c3838b1439B5110886cDdfeD6c6D0151630FE`

One external function, nothing else:

```solidity
function tokenURI(address collection, uint256 tokenId) external view returns (string memory); // 0xe9dc6375
```

It returns a `data:application/json;base64,` document whose `image` is a `data:image/svg+xml;base64,` card,
700 by 700, with the 680 by 590 card inside a mount plate. No storage, no owner, no state: every figure is
read from the staking contract when the call is made. The card it draws is the console card: a cream shell, a slate body, a gold hairline, the project mascot, two readouts, a day row of eighteen slanted slabs and the token bound account, with two lamps in that account row that report what the position is ready for rather than what to press.

Built with solc `0.8.24+commit.e11b9ed9`, viaIR on, optimizer at 200 runs, evmVersion cancun, `bytecodeHash ipfs`. Runtime 15 627 bytes of the EIP-170 cap of 24 576, so 8 949 bytes of headroom; creation is 15 654 bytes. It carries no immutable and no constructor argument. Verified on BaseScan on 2026-12-20, exact match. The owner froze this renderer the same day, in transaction `0xbda97366ff19c5ac6bec6eba67116b79837f91b996cb345e655e5c39c946bf49`, block 72 695 874: `descriptorFrozen()` on the receipt answers true, so this is the last address the receipt will ever use.

## Official BNKR staking, `0x88470240FF0663Faefa68B1D7621b472DdD9584A`

Not ours. Calls to it are ordinary calls to a public contract, made from the receipt's account. Report
anything wrong with it upstream.

## How the selectors above were obtained

`tokenURI(address,uint256)` = `e9dc6375` is published in the renderer's own manifest. The rest are keccak
of the signature string, truncated to four bytes, computed and cross checked against the calls that the
project's own page builds, so they are not guesses: `deposit(uint256)`, `claimFor(uint256)`,
`close(uint256)`, `cardOf(uint256)` , `positionView(uint256)`, `accountOf(uint256)`, `accountFor(uint256)`,
`lastTokenId()`, `ownerOf(uint256)`, `tokenURI(uint256)`, `descriptor()`, `setDescriptor(address)`,
`contractURI()`, `execute(address,uint256,bytes,uint8)`.
