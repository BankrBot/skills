"""Tests for mad_stamp v0. Stdlib unittest only.

The genesis test fetches Stamp Zero (the freehand v0 Bankr proof tx) live
from Base. If the network read fails, the test HARD-FAILS — a silent skip
would let a broken reader pass as a working standard.
"""

import hashlib
import unittest

import mad_stamp as ms

GENESIS_TX = "0xba994b89ab7b30d06125bb70def858e0b8189241b23ed89f705b978e1e2936a2"
GENESIS_ASCII = (
    "MAD WITNESS 1464 "
    "c5f63142cf49a3df0fd92c308123ddfb9d0e5d6cb28077a9e517699ca3e6db19 "
    "REPORT 15c76099b1cc31e2"
)

HASH_A = hashlib.sha256(b"evidence bundle A").digest()


class RoundTrip(unittest.TestCase):
    def test_all_verdicts_round_trip(self):
        for verdict in ("SIGN", "CAUTION", "DONT_SIGN"):
            stamp = ms.encode_stamp(verdict, 1464, HASH_A)
            self.assertEqual(len(stamp), 46)
            self.assertEqual(stamp[0:4], b"MAD1")
            out = ms.decode_stamp(stamp)
            self.assertEqual(
                out,
                {
                    "version": 1,
                    "verdict": verdict,
                    "seq": 1464,
                    "evidence_hash": HASH_A.hex(),
                },
            )

    def test_hex_hash_and_hex_calldata(self):
        stamp = ms.encode_stamp("SIGN", 7, HASH_A.hex())
        self.assertEqual(ms.decode_stamp("0x" + stamp.hex())["seq"], 7)
        self.assertEqual(ms.decode_stamp(stamp.hex())["verdict"], "SIGN")

    def test_seq_bounds(self):
        self.assertEqual(
            ms.decode_stamp(ms.encode_stamp("SIGN", 2 ** 64 - 1, HASH_A))["seq"],
            2 ** 64 - 1,
        )
        with self.assertRaises(ValueError):
            ms.encode_stamp("SIGN", 2 ** 64, HASH_A)
        with self.assertRaises(ValueError):
            ms.encode_stamp("MAYBE", 1, HASH_A)
        with self.assertRaises(ValueError):
            ms.encode_stamp("SIGN", 1, b"short")


class Rejection(unittest.TestCase):
    def test_bad_magic(self):
        stamp = bytearray(ms.encode_stamp("SIGN", 1, HASH_A))
        stamp[0:4] = b"XXXX"
        self.assertIsNone(ms.decode_stamp(bytes(stamp)))

    def test_truncated(self):
        stamp = ms.encode_stamp("SIGN", 1, HASH_A)
        for cut in (0, 4, 13, 45):
            self.assertIsNone(ms.decode_stamp(stamp[:cut]))

    def test_bad_version_and_verdict(self):
        stamp = bytearray(ms.encode_stamp("SIGN", 1, HASH_A))
        stamp[4] = 0x02
        self.assertIsNone(ms.decode_stamp(bytes(stamp)))
        stamp = bytearray(ms.encode_stamp("SIGN", 1, HASH_A))
        stamp[5] = 0x09
        self.assertIsNone(ms.decode_stamp(bytes(stamp)))

    def test_trailing_bytes_tolerated(self):
        stamp = ms.encode_stamp("CAUTION", 99, HASH_A) + b"\xde\xad\xbe\xef" * 8
        out = ms.decode_stamp(stamp)
        self.assertEqual(out["verdict"], "CAUTION")
        self.assertEqual(out["seq"], 99)

    def test_garbage(self):
        self.assertIsNone(ms.decode_stamp(b""))
        self.assertIsNone(ms.decode_stamp("0x"))
        self.assertIsNone(ms.decode_stamp("not hex at all"))
        self.assertIsNone(ms.decode_stamp(None))


class VerifyOffline(unittest.TestCase):
    def test_verify_with_injected_lookup(self):
        stamp = ms.encode_stamp("SIGN", 1464, HASH_A)
        fake_input = "0x" + stamp.hex()
        orig = ms.fetch_tx_input
        ms.fetch_tx_input = lambda tx_hash, endpoints=None: fake_input
        try:
            good = {1464: {"verdict": "SIGN", "evidence_hash": HASH_A.hex()}}
            self.assertTrue(
                ms.verify_stamp("0xabc", lambda s: good.get(s))["genuine"]
            )
            wrong_hash = {
                1464: {"verdict": "SIGN", "evidence_hash": "00" * 32}
            }
            r = ms.verify_stamp("0xabc", lambda s: wrong_hash.get(s))
            self.assertEqual(r["reason"], "HASH_MISMATCH")
            r = ms.verify_stamp("0xabc", lambda s: None)
            self.assertEqual(r["reason"], "SEQ_NOT_IN_LEDGER")
        finally:
            ms.fetch_tx_input = orig


class VerifyCanonicalShape(unittest.TestCase):
    """The canonical API nests the receipt under "receipt_payload".

    Regression test: a lookup returning that real shape must still verify
    (before the fix this returned HASH_MISMATCH on a genuine stamp).
    """

    def test_verify_with_receipt_payload_shape(self):
        stamp = ms.encode_stamp("SIGN", 1469, HASH_A)
        fake_input = "0x" + stamp.hex()
        orig = ms.fetch_tx_input
        ms.fetch_tx_input = lambda tx_hash, endpoints=None: fake_input
        try:
            entry = {
                "seq": 1469,
                "entry_hash": "ab" * 32,
                "receipt_payload": {
                    "verdict": "SIGN",
                    "evidence_hash": HASH_A.hex(),
                },
            }
            r = ms.verify_stamp("0xabc", lambda s: entry if s == 1469 else None)
            self.assertTrue(r["genuine"], r)
        finally:
            ms.fetch_tx_input = orig

    def test_verify_stamp_zero_offline(self):
        entry_hash = "c5" + "00" * 31
        text = "MAD WITNESS 1464 %s REPORT 15c76099b1cc31e2" % entry_hash
        fake_input = "0x" + text.encode("ascii").hex()
        orig = ms.fetch_tx_input
        ms.fetch_tx_input = lambda tx_hash, endpoints=None: fake_input
        try:
            entry = {"seq": 1464, "entry_hash": entry_hash}
            r = ms.verify_stamp_zero(
                "0xabc", lambda s: entry if s == 1464 else None
            )
            self.assertTrue(r["genuine"], r)
            self.assertEqual(r["stamp"]["report_hash_prefix"], "15c76099b1cc31e2")
            bad = {"seq": 1464, "entry_hash": "ff" * 32}
            r = ms.verify_stamp_zero("0xabc", lambda s: bad)
            self.assertEqual(r["reason"], "ENTRY_HASH_MISMATCH")
            r = ms.verify_stamp_zero("0xabc", lambda s: None)
            self.assertEqual(r["reason"], "SEQ_NOT_IN_LEDGER")
        finally:
            ms.fetch_tx_input = orig


class GenesisLive(unittest.TestCase):
    def test_genesis_tx_input_is_stamp_zero(self):
        # Live read. Failure here must be loud: no skip.
        raw = ms.fetch_tx_input(GENESIS_TX)
        data = bytes.fromhex(raw[2:] if raw.startswith("0x") else raw)
        self.assertEqual(data.decode("ascii"), GENESIS_ASCII)
        # Stamp Zero is freehand v0: it must NOT decode as a v1 stamp.
        self.assertIsNone(ms.decode_stamp(data))


if __name__ == "__main__":
    unittest.main(verbosity=2)
