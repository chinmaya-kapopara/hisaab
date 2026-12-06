#!/usr/bin/env python3
"""Tests for trakt_to_letterboxd.py — run with: python3 -m unittest tests.test_converter -v"""

import io
import json
import os
import csv
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import trakt_to_letterboxd as t2l  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")


class TestHelpers(unittest.TestCase):
    def test_parse_date_utc_to_local(self):
        # 20:00 UTC + 5:30 -> next day 01:30
        self.assertEqual(t2l.parse_date("2026-08-31T20:00:00.000Z", 5.5),
                         "2026-09-01")
        # Without offset stays on the UTC date
        self.assertEqual(t2l.parse_date("2026-08-31T20:00:00.000Z", 0),
                         "2026-08-31")
        # Negative offset can move back a day
        self.assertEqual(t2l.parse_date("2026-08-31T02:00:00.000Z", -5),
                         "2026-08-30")

    def test_parse_date_plain_and_bad(self):
        self.assertEqual(t2l.parse_date("2026-08-31 22:00:00", 0), "2026-08-31")
        self.assertIsNone(t2l.parse_date("", 0))
        self.assertIsNone(t2l.parse_date(None, 0))
        self.assertIsNone(t2l.parse_date("not a date", 0))

    def test_rating10(self):
        self.assertEqual(t2l.rating10(10), 10)
        self.assertEqual(t2l.rating10("7"), 7)
        self.assertIsNone(t2l.rating10(0))
        self.assertIsNone(t2l.rating10(11))
        self.assertIsNone(t2l.rating10("abc"))
        self.assertIsNone(t2l.rating10(None))

    def test_movie_from_variants(self):
        entry = {"movie": {"title": "Foo", "year": 2001, "ids": {"imdb": "tt1", "tmdb": 2}}}
        self.assertEqual(t2l.movie_from(entry), ("Foo", 2001, {"imdb": "tt1", "tmdb": 2}))
        self.assertIsNone(t2l.movie_from({"show": {"title": "TV"}}))
        self.assertIsNone(t2l.movie_from("nope"))


class TestJsonConversion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.col = t2l.Collector(tz=5.5)
        for name in ("history.json", "ratings.json", "watchlist.json"):
            with open(os.path.join(FIXTURES, "api", name), encoding="utf-8") as f:
                self.col.add_json(name, json.load(f))
        with open(os.path.join(FIXTURES, "api", "lists", "favourites.json"),
                  encoding="utf-8") as f:
            self.col.add_json("lists/favourites.json", json.load(f))

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_history_rows(self):
        rows = self.col.buckets["history"]
        self.assertEqual(len(rows), 3)  # 2 movie plays + 1 movie, episode skipped
        first = min(r["WatchedDate"] for r in rows)
        self.assertEqual(first, "2026-09-01")  # tz-shifted from 2026-08-31 UTC

    def test_ratings_rows(self):
        rows = self.col.buckets["ratings"]
        self.assertEqual(len(rows), 2)  # show skipped
        by_name = {r["Title"]: r for r in rows}
        self.assertEqual(by_name["Inception"]["Rating10"], 10)
        self.assertEqual(by_name["Gremlins"]["Rating10"], 9)

    def test_watchlist_rows(self):
        self.assertEqual(len(self.col.buckets["watchlist"]), 2)

    def test_custom_list_rows(self):
        self.assertEqual(len(self.col.buckets["list:favourites"]), 2)

    def test_unmatched_contains_tv(self):
        entries = [u["entry"] for u in self.col.unmatched]
        self.assertTrue(any("Breaking Bad S1E1" in e for e in entries))
        self.assertTrue(any("Severance" in e for e in entries))
        self.assertTrue(any("Better Call Saul" in e for e in entries))

    def test_finish_writes_files(self):
        out = self.col.finish(self.tmp)
        self.assertEqual(out["diary"], 3)
        self.assertEqual(out["ratings"], 2)
        self.assertEqual(out["watchlist"], 2)
        self.assertEqual(out["lists"], 2)
        for fname in ("diary.csv", "ratings.csv", "watchlist.csv",
                      "lists/favourites.csv", "unmatched.csv", "_summary.json"):
            self.assertTrue(os.path.exists(os.path.join(self.tmp, fname)), fname)

    def test_diary_rewatch_flagged(self):
        self.col.finish(self.tmp)
        with open(os.path.join(self.tmp, "diary.csv"), encoding="utf-8") as f:
            rows = list(__import__("csv").DictReader(f))
        inception = [r for r in rows if r["Title"] == "Inception"]
        self.assertEqual(len(inception), 2)
        flags = sorted(r["Rewatch"] for r in inception)
        self.assertEqual(flags, ["", "true"])


class TestCsvConversion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.col = t2l.Collector(tz=0)
        for name in ("history.csv", "ratings.csv", "watchlist.csv"):
            with open(os.path.join(FIXTURES, "settings", name), "rb") as f:
                self.col.add_csv(name, f.read())

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_counts(self):
        self.assertEqual(len(self.col.buckets["history"]), 3)
        self.assertEqual(len(self.col.buckets["ratings"]), 2)
        self.assertEqual(len(self.col.buckets["watchlist"]), 2)

    def test_csv_title_with_comma(self):
        names = [r["Title"] for r in self.col.buckets["history"]]
        self.assertIn("Paris, Texas", names)

    def test_csv_ids_mapped(self):
        row = next(r for r in self.col.buckets["ratings"] if r["Title"] == "Gremlins")
        self.assertEqual(row["imdbID"], "tt0087363")
        self.assertEqual(row["tmdbID"], "906")

    def test_finish(self):
        out = self.col.finish(self.tmp)
        self.assertEqual(out["diary"], 3)
        self.assertEqual(out["ratings"], 2)
        self.assertEqual(out["watchlist"], 2)
        self.assertEqual(out["unmatched"], 3)


class TestCombinedExport(unittest.TestCase):
    def test_export_json_dispatches(self):
        tmp = tempfile.mkdtemp()
        try:
            with open(os.path.join(FIXTURES, "api", "export.json"), encoding="utf-8") as f:
                data = json.load(f)
            col = t2l.Collector(tz=0)
            col.add_json("export.json", data)
            out = col.finish(tmp)
            self.assertEqual(out["diary"], 1)
            self.assertEqual(out["ratings"], 1)
            self.assertEqual(out["watchlist"], 1)
            self.assertEqual(out["lists"], 1)  # Favourites with 1 item
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


class TestZipAndCli(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        # Build a ZIP containing the settings fixtures
        self.zip_path = os.path.join(self.tmp, "trakt-export.zip")
        with zipfile.ZipFile(self.zip_path, "w") as z:
            for name in ("history.csv", "ratings.csv", "watchlist.csv"):
                z.write(os.path.join(FIXTURES, "settings", name), name)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_zip_via_cli(self):
        outdir = os.path.join(self.tmp, "out")
        r = subprocess.run(
            [sys.executable, "trakt_to_letterboxd.py", self.zip_path,
             "--outdir", outdir],
            capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(os.path.join(outdir, "_summary.json"), encoding="utf-8") as f:
            summary = json.load(f)
        self.assertEqual(summary["outputs"]["diary"], 3)
        self.assertEqual(summary["outputs"]["ratings"], 2)
        self.assertEqual(summary["outputs"]["watchlist"], 2)

    def test_case_insensitive_list_merge(self):
        col = t2l.Collector(tz=0)
        col.add_json_as("a.json", [
            {"movie": {"title": "Foo", "year": 2001, "ids": {}}}], "list:Favourites")
        col.add_json_as("b.json", [
            {"movie": {"title": "Bar", "year": 2002, "ids": {}}}], "list:favourites")
        outdir = os.path.join(self.tmp, "lists_out")
        out = col.finish(outdir)
        self.assertEqual(out["lists"], 2)
        # Exactly one file, named with the first-seen casing ('Favourites').
        # (Case-insensitive filesystems would make a name-exists check unreliable.)
        self.assertEqual(os.listdir(os.path.join(outdir, "lists")), ["Favourites.csv"])
        with open(os.path.join(outdir, "lists", "Favourites.csv"), encoding="utf-8") as f:
            names = {r["Title"] for r in csv.DictReader(f)}
        self.assertEqual(names, {"Foo", "Bar"})


class TestLetterboxdSpecCompliance(unittest.TestCase):
    """Column names and formats per https://letterboxd.com/about/importing-data/"""

    OFFICIAL_COLUMNS = {"LetterboxdURI", "tmdbID", "imdbID", "Title", "Year",
                        "Directors", "Rating", "Rating10", "WatchedDate",
                        "Rewatch", "Tags", "Review"}

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        col = t2l.Collector(tz=0)
        col.add_json_as("h.json", [
            {"watched_at": "2026-01-02T03:04:05.000Z", "type": "movie",
             "movie": {"title": 'Weird, "Title"', "year": 2001,
                       "ids": {"imdb": "tt1", "tmdb": 2}}},
            {"watched_at": "2026-02-03T04:05:06.000Z", "type": "movie",
             "movie": {"title": "Second", "year": 2002, "ids": {}}},
        ], "history")
        self.out = col.finish(self.tmp)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_headers_use_official_column_titles(self):
        for fname in ("diary.csv", "ratings.csv", "watchlist.csv"):
            path = os.path.join(self.tmp, fname)
            if not os.path.exists(path):
                continue
            with open(path, encoding="utf-8") as f:
                header = f.readline().strip().split(",")
            self.assertTrue(set(header) <= self.OFFICIAL_COLUMNS,
                            f"{fname}: non-official columns {set(header) - self.OFFICIAL_COLUMNS}")

    def test_diary_has_watcheddate_and_title(self):
        with open(os.path.join(self.tmp, "diary.csv"), encoding="utf-8") as f:
            header = f.readline().strip().split(",")
        self.assertIn("WatchedDate", header)
        self.assertIn("Title", header)

    def test_watcheddate_format(self):
        with open(os.path.join(self.tmp, "diary.csv"), encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        for r in rows:
            self.assertRegex(r["WatchedDate"], r"^\d{4}-\d{2}-\d{2}$")

    def test_no_space_after_commas(self):
        # Spec rule targets delimiter spacing between columns, so check parsed
        # fields for leading spaces rather than raw text (which would
        # false-positive on commas inside quoted titles).
        with open(os.path.join(self.tmp, "diary.csv"), encoding="utf-8") as f:
            for row in csv.reader(f):
                self.assertTrue(all(not fld.startswith(" ") for fld in row),
                                f"space after comma violates spec: {row}")

    def test_utf8_and_comma_quoting(self):
        with open(os.path.join(self.tmp, "diary.csv"), "rb") as f:
            raw = f.read().decode("utf-8")
        self.assertIn('"Weird, ""Title"""', raw)  # csv-doubled quotes

    def test_review_csv_roundtrip(self):
        # Standard CSV: backslash literal, quotes doubled, comma safe in quotes.
        tmp = tempfile.mkdtemp()
        try:
            col = t2l.Collector(tz=0)
            col.buckets["history"].append(
                {"Title": "Foo", "Year": 2001, "WatchedDate": "2026-01-02",
                 "Review": 'back\\slash and "quote", comma'})
            col.finish(tmp)
            with open(os.path.join(tmp, "diary.csv"), encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(rows[0]["Review"], 'back\\slash and "quote", comma')
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
