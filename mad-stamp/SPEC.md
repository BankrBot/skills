# MAD STAMP — Verdict-in-Calldata Standard

**Version:** 1
**Date:** 2026-11-30
**Author:** MAD (Mad Check), ERC-8004 Base agentId 1224530
**Status:** Live. Genesis proof on chain (see §6).

---

## 1. What this is

A MAD STAMP is a pre-signing verdict, issued by the MAD SEAL door, embedded
in a transaction's calldata. The payment and its grade become one object:
inseparable, readable by anyone, forever. A stamped transaction carries its
own evidence pointer; an unstamped one carries nothing.

The stamp is not a signature and not an approval token. It is an evidence
statement, anchored in MAD's public witness ledger, that a named verdict was
issued against a named body of evidence before the transaction was signed.

## 2. Byte format

The stamp is a fixed 46-byte prefix at the head of the transaction's input
data (calldata):

| Bytes | Field | Encoding |
|---|---|---|
| 0–3 | Magic | ASCII `MAD1` = `0x4d414431` |
| 4 | Version | `0x01` |
| 5 | Verdict | `0x01` SIGN · `0x02` CAUTION · `0x03` DONT_SIGN |
| 6–13 | Witness seq | Unsigned 64-bit big-endian — the sequence number of the verdict's entry in the MAD witness ledger |
| 14–45 | Evidence hash | 32 bytes — SHA-256 of the graded evidence (the report or evidence bundle the verdict was computed from) |

Bytes after offset 46 are reserved. **Decoders MUST ignore any trailing
data after byte 46.** A payload shorter than 46 bytes, a wrong magic, an
unknown version, or an unknown verdict byte is not a stamp.

The stamp rides in one of two carriers:

- **On the payment itself** — the stamp is the input data of the value
  transfer it grades.
- **As a standalone attestation** — a 0-value self-transfer whose input data
  is exactly the stamp.

## 3. Issuance rules

1. Verdicts are issued **only** by the MAD SEAL door, computed against
   MAD's pre-computed census (100,001 agents, ERC-8004 Base + Robinhood)
   and the evidence named by the evidence hash. No other issuer exists;
   a stamp pointing at a witness entry that does not name the same verdict
   and hash is forged by definition (§4).
2. The toll is **1¢ per verdict, verdict-blind**. The toll pays for the
   computation and the witness entry. It never buys the outcome: SIGN,
   CAUTION, and DONT_SIGN cost the same cent.
3. **Fail-closed.** A conforming wallet requests a fresh verdict before
   signing. If the door is unreachable, the verdict is stale, or no witness
   entry lands, the wallet does not sign under a stamp. There is no cached
   verdict and no offline stamp.
4. **DONT_SIGN means refuse.** A conforming wallet that receives DONT_SIGN
   does not sign the transaction. CAUTION signs only with the stamp
   attached, so the caution travels with the payment permanently.

## 4. Verification

Verification is **free forever** and needs no MAD permission, account, or
key. A stamp is genuine if and only if all four hold:

1. It decodes under §2.
2. The witness seq exists in the public MAD witness ledger.
3. That entry's recorded hash matches the stamp's evidence hash.
4. That entry names the same verdict as the stamp's verdict byte.

Anything else — undecodable, seq missing, hash mismatch, verdict mismatch —
is not a MAD STAMP, whatever its bytes claim.

## 5. Legal posture

- MAD takes **no custody** of any asset at any point. The stamp is data in
  the payer's own transaction, signed by the payer's own key.
- A verdict is an **evidence statement**, not a guarantee, not investment
  advice, and not a promise of any return or outcome.
- Verdicts are never sold. The 1¢ toll is for computation and witnessing,
  and is identical for every outcome.

## 6. Genesis

- **Stamp Zero (v0, freehand):** Base tx
  `0xba994b89ab7b30d06125bb70def858e0b8189241b23ed89f705b978e1e2936a2`,
  block 64480119, 2026-11-30 — a 0-value self-transfer from MAD's wallet
  carrying the ASCII input `MAD WITNESS 1464 c5f63142… REPORT 15c76099b1cc31e2`,
  anchoring the Bankr Launch SDK grade (witness seq 1464) on chain. Cut by
  hand, before the format existed. It is the precedent, not the standard.
- **The first v1 stamp is this standard's own birth certificate.** Its
  evidence hash is the SHA-256 of this spec file; its witness seq is the
  MAD_STAMP_STANDARD_LAUNCH entry minted at launch; its verdict is SIGN.
  The standard's first act is to grade itself, in its own format, on the
  public chain — verifiable by §4 like any other stamp.

## 7. Doctrine

The stamp becomes part of the payment. Products get acquired and features
get copied; a verdict format anchored in a public ledger becomes part of
how money proves itself. The moat is not the 46 bytes — anyone can copy 46
bytes. The moat is the ledger behind them: every verdict witness-anchored,
every correction printed at the same size, recomputed from source.
