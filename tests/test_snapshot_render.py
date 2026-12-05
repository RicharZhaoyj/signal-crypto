"""Offline check of the scheduled generator's actual HTML injection."""
import json
from pathlib import Path
import os
import tempfile
import unittest

import generate_data

ROOT = Path(__file__).resolve().parents[1]


class SnapshotRender(unittest.TestCase):
    def test_generated_home_rebuilds_machine_timestamp_and_keeps_static_notice(self):
        source = ROOT.joinpath("index.html").read_text(encoding="utf-8")
        data = json.loads(ROOT.joinpath("data.json").read_text(encoding="utf-8"))
        self.assertIn("并非实时行情；请核对上方快照时间", source)
        self.assertIn('/assets/snapshot-freshness.js', source)
        with tempfile.TemporaryDirectory() as dest:
            old = Path.cwd()
            try:
                os.chdir(dest)
                target = Path("index.html")
                target.write_text(source, encoding="utf-8")
                for value, output in (
                    ("2026-12-05T10:00:00Z", "2026-12-05T10:00:00+00:00"),
                    ("2026-12-05T10:30:00+08:00", "2026-12-05T10:30:00+08:00"),
                    ("2026-12-05T10:00:00", ""),
                    ('"><script>malformed</script>', ""),
                    (None, ""),
                ):
                    with self.subTest(value=value):
                        generate_data.inject_data_into_html({**data, "timestamp": value})
                        rendered = target.read_text(encoding="utf-8")
                        self.assertEqual(rendered.count('id="snapshotNotice"'), 1)
                        self.assertIn(f'data-snapshot-timestamp="{output}"', rendered)
                        self.assertIn('并非实时行情；请核对上方快照时间', rendered)
                        self.assertNotIn("<script>malformed</script>", rendered)
            finally:
                os.chdir(old)
