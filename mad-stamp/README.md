# MAD STAMP — spec + reference SDK (private review copy)

MAD STAMP v1 is a pre-signing verdict, issued only by the MAD SEAL door,
embedded as a 46-byte prefix in a Base transaction's calldata and anchored
in MAD's signed witness ledger. The stamp becomes part of the payment.

- `SPEC.md` — the standard: byte format, issuance rules, verification,
  legal posture. SHA-256 of this file is the standard's own birth
  certificate: `e5cf00ff18a685e42e9e8516a18f13c035fa4289873fe7bf6ac63f65ce0fd8a5`
  — it is the evidence hash carried by the first v1 stamp (below).
- `mad_stamp.py` — reference SDK (pure stdlib): encode, decode, verify.
- `test_mad_stamp.py` — the test suite, including a live-from-chain
  genesis test. Run: `python3 test_mad_stamp.py` (12 tests).
- `TERMS.md` — issuer terms: 1¢ toll per verdict, verdict-blind;
  verification free forever; no custody.

## Verify a stamp in under a minute

```python
import json, subprocess
from mad_stamp import verify_stamp, verify_stamp_zero

def lookup(seq):  # any door that serves the witness ledger works
    out = subprocess.run(
        ["curl", "-s", f"https://api.madcheck.xyz/v1/witness/{seq}"],
        capture_output=True, text=True)
    e = json.loads(out.stdout)
    return None if "error" in e else e

# The first v1 stamp — the standard grading itself (witness 1469):
print(verify_stamp(
    "0xc1f07db582c12ec32de5d5d911bcbba069338c3b379e4fd87256d2a31d58d6d9", lookup))
# -> {'genuine': True, 'reason': 'GENUINE', 'stamp': {'version': 1,
#     'verdict': 'SIGN', 'seq': 1469, 'evidence_hash': 'e5cf00ff…fd8a5'}}

# Stamp Zero (v0 freehand, cut for Bankr, witness 1464):
print(verify_stamp_zero(
    "0xba994b89ab7b30d06125bb70def858e0b8189241b23ed89f705b978e1e2936a2", lookup))
# -> {'genuine': True, 'reason': 'GENUINE', 'stamp': {'version': 0,
#     'seq': 1464, 'entry_hash': 'c5f63142…e6db19',
#     'report_hash_prefix': '15c76099b1cc31e2'}}
```

A stamp is genuine only if it decodes, its witness seq exists in the
ledger, and the entry's verdict and evidence hash match the stamp
(SPEC.md §4). Anything else is not a MAD STAMP, whatever its bytes claim.

**Public-door status (2026-12-01):** the public mirror at
api.madcheck.xyz currently serves the ledger through seq 1464, so Stamp
Zero verifies against the public door today. Entry 1469 lands on the
public mirror with its next snapshot refresh; until then the snippet
above returns SEQ_NOT_IN_LEDGER for the v1 stamp on the public door —
point `lookup` at any current copy of the ledger and it returns GENUINE.
