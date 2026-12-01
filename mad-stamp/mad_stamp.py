"""MAD STAMP v0 — Verdict-in-Calldata Standard, reference implementation.

Pure stdlib. Encodes, decodes, and verifies MAD STAMP v1 payloads
(see mad-stamp-standard-v1.md). Network reads ride curl: this machine's
urllib TLS is cut by the egress proxy.

Format (46-byte fixed prefix):
    bytes 0-3    magic "MAD1" (0x4d414431)
    byte  4      version 0x01
    byte  5      verdict (0x01 SIGN, 0x02 CAUTION, 0x03 DONT_SIGN)
    bytes 6-13   witness seq, unsigned 64-bit big-endian
    bytes 14-45  evidence hash, 32 bytes (sha256 of the graded evidence)
Trailing bytes after offset 46 are reserved and ignored by decoders.
"""

import json
import subprocess

MAGIC = b"MAD1"
VERSION = 0x01
PREFIX_LEN = 46

VERDICTS = {
    "SIGN": 0x01,
    "CAUTION": 0x02,
    "DONT_SIGN": 0x03,
}
_VERDICT_BY_BYTE = {v: k for k, v in VERDICTS.items()}

RPC_ENDPOINTS = [
    "https://base-rpc.publicnode.com",
    "https://mainnet.base.org",
]


def encode_stamp(verdict, seq, evidence_hash):
    """Encode a MAD STAMP v1 payload.

    verdict: "SIGN" | "CAUTION" | "DONT_SIGN"
    seq: witness ledger sequence number (int, 0 <= seq < 2**64)
    evidence_hash: 32 bytes, or a 64-char hex string (sha256 of the evidence)
    Returns the 46-byte stamp.
    """
    if verdict not in VERDICTS:
        raise ValueError("unknown verdict: %r" % (verdict,))
    if isinstance(evidence_hash, str):
        evidence_hash = bytes.fromhex(evidence_hash)
    if len(evidence_hash) != 32:
        raise ValueError("evidence_hash must be 32 bytes")
    if not (0 <= int(seq) < 2 ** 64):
        raise ValueError("seq out of uint64 range")
    return (
        MAGIC
        + bytes([VERSION, VERDICTS[verdict]])
        + int(seq).to_bytes(8, "big")
        + evidence_hash
    )


def decode_stamp(calldata):
    """Decode calldata (bytes, or hex string with/without 0x).

    Returns {"version": 1, "verdict": str, "seq": int, "evidence_hash": hex}
    or None if the payload is not a MAD STAMP v1. Trailing bytes after the
    46-byte prefix are ignored.
    """
    if isinstance(calldata, str):
        h = calldata[2:] if calldata.startswith(("0x", "0X")) else calldata
        if len(h) % 2:
            return None
        try:
            calldata = bytes.fromhex(h)
        except ValueError:
            return None
    if calldata is None or len(calldata) < PREFIX_LEN:
        return None
    if calldata[0:4] != MAGIC:
        return None
    if calldata[4] != VERSION:
        return None
    verdict = _VERDICT_BY_BYTE.get(calldata[5])
    if verdict is None:
        return None
    return {
        "version": calldata[4],
        "verdict": verdict,
        "seq": int.from_bytes(calldata[6:14], "big"),
        "evidence_hash": calldata[14:46].hex(),
    }


def _rpc(method, params, endpoints=None):
    """One JSON-RPC call over curl, trying each endpoint in order."""
    payload = json.dumps(
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    )
    last_err = None
    for url in endpoints or RPC_ENDPOINTS:
        try:
            out = subprocess.run(
                ["curl", "-s", "-m", "30", "-X", "POST", url,
                 "-H", "Content-Type: application/json", "-d", payload],
                capture_output=True, text=True, timeout=40,
            )
            resp = json.loads(out.stdout)
            if "result" in resp:
                return resp["result"]
            last_err = resp.get("error")
        except Exception as e:  # noqa: BLE001 — fall through to next endpoint
            last_err = e
    raise RuntimeError("RPC %s failed on all endpoints: %r" % (method, last_err))


def fetch_tx_input(tx_hash, endpoints=None):
    """Fetch a transaction's input data (hex string) from Base by hash."""
    tx = _rpc("eth_getTransactionByHash", [tx_hash], endpoints)
    if tx is None:
        raise RuntimeError("transaction not found: %s" % tx_hash)
    return tx["input"]


def read_tx_stamp(tx_hash, endpoints=None):
    """Fetch a Base transaction and decode its MAD STAMP, if any."""
    return decode_stamp(fetch_tx_input(tx_hash, endpoints))


def _receipt_of(entry):
    """Pull the receipt payload out of a witness ledger entry.

    Entries carry the payload at the top level, nested under "receipt",
    or — the canonical API's actual shape — nested under "receipt_payload".
    """
    if not isinstance(entry, dict):
        return {}
    for key in ("receipt", "receipt_payload"):
        nested = entry.get(key)
        if isinstance(nested, dict):
            return nested
    return entry


def verify_stamp(tx_hash, witness_lookup, endpoints=None):
    """Verify a transaction's stamp against the witness ledger.

    witness_lookup(seq) -> dict or None: injectable so this tests offline.
    The returned entry must carry the verdict and evidence hash recorded at
    issuance (keys "verdict" and "evidence_hash", at the entry's top level
    or nested under "receipt" / "receipt_payload"). A stamp is genuine only
    if it decodes, the seq exists, and both the hash and the verdict match
    the ledger entry.
    """
    stamp = read_tx_stamp(tx_hash, endpoints)
    if stamp is None:
        return {"genuine": False, "reason": "NO_STAMP", "stamp": None}
    entry = witness_lookup(stamp["seq"])
    if entry is None:
        return {"genuine": False, "reason": "SEQ_NOT_IN_LEDGER", "stamp": stamp}
    rec = _receipt_of(entry)
    if rec.get("evidence_hash") != stamp["evidence_hash"]:
        return {"genuine": False, "reason": "HASH_MISMATCH", "stamp": stamp}
    if rec.get("verdict") != stamp["verdict"]:
        return {"genuine": False, "reason": "VERDICT_MISMATCH", "stamp": stamp}
    return {"genuine": True, "reason": "GENUINE", "stamp": stamp}


def verify_stamp_zero(tx_hash, witness_lookup, endpoints=None):
    """Verify a v0 freehand stamp (the Stamp Zero format) against the ledger.

    Stamp Zero predates the v1 binary format: its input data is the ASCII
    text "MAD WITNESS <seq> <entry_hash> REPORT <report-sha256-prefix>".
    It is genuine if it parses, the named seq exists in the ledger, and
    that entry's entry_hash matches the hash named in the text. The report
    prefix is returned for the caller to check against the report file.
    """
    raw = fetch_tx_input(tx_hash, endpoints)
    data = bytes.fromhex(raw[2:] if raw.startswith(("0x", "0X")) else raw)
    try:
        parts = data.decode("ascii").split()
    except (UnicodeDecodeError, ValueError):
        return {"genuine": False, "reason": "NOT_V0_ASCII", "stamp": None}
    if (
        len(parts) != 6
        or parts[0] != "MAD"
        or parts[1] != "WITNESS"
        or parts[4] != "REPORT"
        or not parts[2].isdigit()
        or len(parts[3]) != 64
    ):
        return {"genuine": False, "reason": "NOT_V0_FORMAT", "stamp": None}
    stamp = {
        "version": 0,
        "seq": int(parts[2]),
        "entry_hash": parts[3],
        "report_hash_prefix": parts[5],
    }
    entry = witness_lookup(stamp["seq"])
    if entry is None:
        return {"genuine": False, "reason": "SEQ_NOT_IN_LEDGER", "stamp": stamp}
    if not isinstance(entry, dict) or entry.get("entry_hash") != stamp["entry_hash"]:
        return {"genuine": False, "reason": "ENTRY_HASH_MISMATCH", "stamp": stamp}
    return {"genuine": True, "reason": "GENUINE", "stamp": stamp}
