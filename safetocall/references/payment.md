# Paying for a check

## x402 (per call)

The `402` answer lists the payment options in the `PAYMENT-REQUIRED` header (base64 JSON, x402 v2):

```json
{"x402Version": 2, "accepts": [{"scheme": "exact", "network": "eip155:8453", "amount": "20000", "asset": "<USDC address>", "payTo": "0x00c8dB9fa4CD4775CfB7B8A0EEec28e9e714574d"}]}
```

`amount` is in USDC base units (6 decimals). The live answer is authoritative for amount, asset, network and `payTo`.

With Bankr:

```bash
bankr x402 call "https://safetocall.xyz/v1/contract/1/0xCONTRACT?days=30" --max-payment 0.05
```

Bankr pays on Base mainnet, which is the network the `402` advertises.

## Free tier (no funds move)

5 checks per address per UTC day. Sign this exact text with EIP-191 (`personal_sign`):

```
SafeToCall free tier|<EIP-55 checksummed address>|<YYYY-MM-DD in UTC>
```

With the Bankr Wallet API:

```bash
curl -s -X POST https://api.bankr.bot/wallet/sign \
  -H "X-API-Key: $BANKR_API_KEY" -H "Content-Type: application/json" \
  -d '{"signatureType": "personal_sign", "message": "SafeToCall free tier|0xYourChecksummedAddress|2026-12-09"}'
```

Then send the header `X-SafeToCall-Free: <address>:<YYYY-MM-DD>:<signature>`, for example:

```bash
SAFETOCALL_FREE_HEADER="0xYourChecksummedAddress:2026-12-09:0xSIGNATURE" sh scripts/check.sh 8453 0xCONTRACT
```

The server recovers the signer from the signature, so this works for EOA-style signatures; an ERC-1271 smart-account signature is rejected (`X-SafeToCall-Free-Rejected` says why) and the call answers `402`.
