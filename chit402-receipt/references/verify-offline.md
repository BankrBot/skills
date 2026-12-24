# Checking a Chit402 receipt

Anyone can check a public Chit402 receipt with the published verifier. Pin the version.

```bash
npx -y chit402-verify@0.5.2 --version
# chit402-verify 0.5.2
```

## Exit codes

| Exit | Result | Meaning |
|---|---|---|
| 0 | `VERIFIED_PUBLIC` | The public checks passed |
| 1 | `INVALID` | Tamper, bad signature, revoked key, mismatch, or `NOT_IN_LOG` |
| 2 | `COULD_NOT_CHECK` | A check did not run. Not a pass and not a failure. |

## Online

```bash
npx -y chit402-verify@0.5.2 https://api.chit402.com/receipt/<id>
npx -y chit402-verify@0.5.2 <id>
```

The verifier reads the public receipt, checks the issuer signature on the public attestation and the signed log head, checks inclusion, checks the on-chain anchor, and reads the settlement transaction.

## Offline

Save the public receipt first, then check the file:

```bash
curl -sS "https://api.chit402.com/receipt/<id>?format=json" -o receipt.json
npx -y chit402-verify@0.5.2 receipt.json --offline
```

Offline, the embedded inclusion proof and signed head are checked from the file. The on-chain transfer, the live log head and the on-chain anchor are not checked, and the output says so. Passing a URL with `--offline` exits 2 (`offline_url_input`).

Add `--json` to either form for the verdict as JSON.

## What the public check covers

- Settled amount, payee, transaction and log position.
- The payer is not claimed on the public receipt (`payer: not_claimed`).

## Older receipts

Receipts issued before the public log began on Oct 2, 2026 carry a `log_note` saying no public log entry covers them. The public check reports `NOT_IN_LOG` (exit 1). That means the receipt is outside the public log, not that the payment failed. The payment transaction can still be looked up on Base.

## Issuer key

The CLI trusts the pinned issuer key and issuer history bundled in the package. It does not take a JWKS file.
