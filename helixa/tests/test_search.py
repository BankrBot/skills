"""Offline regression tests: python3 -m unittest discover -s helixa/tests -v."""

import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from urllib.parse import parse_qs, urlsplit


SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


class SearchTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="helixa-search-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.scripts = self.root / "scripts"
        self.scripts.mkdir()
        for name in ("helixa-search.sh", "helixa-get.sh"):
            shutil.copy2(SCRIPTS / name, self.scripts / name)
        self.bin = self.root / "bin"
        self.bin.mkdir()
        # Restrict PATH so the test can never fall through to a real curl.
        for name in ("bash", "python3", "dirname", "mktemp", "cat", "rm"):
            executable = shutil.which(name)
            if executable is None:
                self.fail("Required executable not found: " + name)
            (self.bin / name).symlink_to(executable)
        self.capture = self.root / "curl-args"
        curl = self.bin / "curl"
        curl.write_text(
            '#!/bin/sh\n'
            'printf "%s\\0" "$@" > "$CAPTURE"\n'
            'while [ "$#" -gt 0 ]; do\n'
            '  if [ "$1" = "-o" ]; then\n'
            '    shift\n'
            '    printf "{}" > "$1"\n'
            '  fi\n'
            '  shift\n'
            'done\n'
            'printf "200"\n'
        )
        curl.chmod(0o755)
        self.env = dict(os.environ, PATH=str(self.bin), CAPTURE=str(self.capture),
                        HELIXA_BASE_URL="https://helixa.invalid")

    def run_search(self, *args):
        if self.capture.exists():
            self.capture.unlink()
        return subprocess.run(
            [str(self.bin / "bash"), str(self.scripts / "helixa-search.sh"), *args],
            env=self.env, capture_output=True, text=True, timeout=10,
        )

    def test_queries_reach_http_as_one_literal_search_value(self):
        cases = [
            ("clawdbot", "clawdbot"),
            ("O'Brien", "O%27Brien"),
            ("O'Brien & agents=all", "O%27Brien%20%26%20agents%3Dall"),
            ("two words", "two%20words"),
            ("a&b=c#d?e+f%", "a%26b%3Dc%23d%3Fe%2Bf%25"),
            ("café / agents", "caf%C3%A9%20%2F%20agents"),
            ("line\nnext\tend", "line%0Anext%09end"),
            ("\\n", "%5Cn"),
            ("", ""),
            # Harmless arithmetic must remain text, never become Python code.
            ("x' + str(7 * 7) + '", "x%27%20%2B%20str%287%20%2A%207%29%20%2B%20%27"),
        ]
        for query, encoded in cases:
            with self.subTest(query=query):
                result = self.run_search(query)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stdout, "{}")
                self.assertEqual(result.stderr, "")
                arguments = self.capture.read_bytes().split(b"\0")[:-1]
                url = arguments[-1].decode()
                self.assertEqual(url, "https://helixa.invalid/api/v2/agents?search=" + encoded)
                self.assertEqual(parse_qs(urlsplit(url).query, keep_blank_values=True),
                                 {"search": [query]})

    def test_encoder_failure_stops_before_http(self):
        python = self.bin / "python3"
        python.unlink()
        python.write_text('#!/bin/sh\necho "encoder failed" >&2\nexit 23\n')
        python.chmod(0o755)
        result = self.run_search("O'Brien & agents=all")
        self.assertEqual(result.returncode, 23)
        self.assertIn("encoder failed", result.stderr)
        self.assertEqual(result.stdout, "")
        self.assertFalse(self.capture.exists())

    def test_missing_python_stops_before_http(self):
        (self.bin / "python3").unlink()
        result = self.run_search("clawdbot")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("python3", result.stderr)
        self.assertEqual(result.stdout, "")
        self.assertFalse(self.capture.exists())

    def test_wrong_argument_count_stops_before_http(self):
        for args in ((), ("one", "two")):
            with self.subTest(args=args):
                result = self.run_search(*args)
                self.assertEqual(result.returncode, 1)
                self.assertIn("Usage:", result.stderr)
                self.assertEqual(result.stdout, "")
                self.assertFalse(self.capture.exists())


if __name__ == "__main__":
    unittest.main()
