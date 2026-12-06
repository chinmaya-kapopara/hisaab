#!/usr/bin/env python3
"""
Trakt -> Letterboxd migration tool.

Reads Trakt data in any of these shapes and writes Letterboxd import CSVs:

  1. Trakt API JSON exports (history.json, ratings.json, watchlist.json,
     lists.json, lists/<slug>.json, or one combined export.json)
  2. Trakt settings CSV exports (history.csv, ratings.csv, watchlist.csv, ...)
  3. A ZIP archive containing any of the above (Trakt's export ZIP works too)

Output (written to --outdir, default ./letterboxd_import):

  diary.csv        watch history as diary entries (WatchedDate, Title, Year, ...)
  ratings.csv      ratings-only import file
  watchlist.csv    watchlist import file
  lists/<name>.csv one CSV per custom Trakt list
  unmatched.csv    every non-movie row (shows/episodes) that was skipped
  _summary.json    counts for each output file

Import order on Letterboxd (see README.md):
  1. diary.csv     -> letterboxd.com/import           (creates diary + ratings)
  2. ratings.csv   -> letterboxd.com/import
  3. watchlist.csv -> letterboxd.com/watchlist/import
  4. lists/*.csv   -> each list's edit page -> Import

Notes:
  - Trakt ratings are 1-10, Letterboxd uses 0.5-5; we export Rating10 (1-10)
    so Letterboxd converts exactly.
  - Timestamps are truncated to calendar dates. Timezone resolution order:
    --tz (IANA name, DST-aware) > --tz-offset (fixed hours) > the timezone in
    user-settings.json (Trakt's own export) > UTC.
  - Rewatches: Trakt history keeps one row per play; all plays are kept and
    2nd+ watches are flagged Rewatch=true. Letterboxd merges multiple entries
    of the same film on the same date into one diary entry.
  - TV shows/episodes cannot live on Letterboxd; they are listed in unmatched.csv.

Usage:
  python3 trakt_to_letterboxd.py <file-or-zip-or-dir> [more...] [--outdir DIR] [--tz ZONE]
"""

import argparse
import csv
import io
import json
import os
import re
import sys
import zipfile
from collections import defaultdict
from datetime import datetime, timedelta

try:
    from zoneinfo import ZoneInfo  # Python 3.9+
except ImportError:  # pragma: no cover
    ZoneInfo = None

LB_HEADER = ["WatchedDate", "Title", "Year", "LetterboxdURI", "tmdbID", "imdbID",
             "Rating10", "Rating", "Rewatch", "Tags", "Review"]
# NB: these are the official Letterboxd *import* column titles
# (https://letterboxd.com/about/importing-data/). Letterboxd's own *export*
# files use different names (Date/Name) - don't mix them up.

KINDS = ("history", "ratings", "watchlist")


# ---------------------------------------------------------------- helpers

def parse_date(value, tz):
    """Trakt timestamp -> local calendar date 'YYYY-MM-DD' (None if absent).

    tz is either a float UTC offset in hours or a zoneinfo.ZoneInfo object.
    """
    if not value:
        return None
    s = str(value).strip()
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        try:
            dt = datetime.strptime(s[:10], "%Y-%m-%d")
        except ValueError:
            return None
    if dt.tzinfo is not None:
        if isinstance(tz, (int, float)):
            dt = dt + timedelta(hours=tz)
        elif tz is not None:
            try:
                dt = dt.astimezone(tz)
            except (TypeError, ValueError):
                pass
    return dt.strftime("%Y-%m-%d")


def rating10(value):
    """Trakt rating (1-10) -> int for the Rating10 column, or None."""
    try:
        v = int(round(float(value)))
    except (TypeError, ValueError):
        return None
    return v if 1 <= v <= 10 else None


def id_fields(ids):
    """Extract tmdb/imdb IDs from a Trakt ids dict (best effort)."""
    out = {}
    if isinstance(ids, dict):
        if ids.get("tmdb"):
            out["tmdbID"] = ids["tmdb"]
        if ids.get("imdb"):
            out["imdbID"] = ids["imdb"]
    return out


def movie_from(item):
    """(title, year, ids) from a Trakt entry of unknown shape; None if not a movie."""
    if not isinstance(item, dict):
        return None
    m = item.get("movie")
    if not isinstance(m, dict):
        return None
    title = m.get("title")
    if not title:
        return None
    return title, m.get("year") or "", m.get("ids", {})


# ---------------------------------------------------------------- row builders
# Each parsed row: dict with keys Name, Year, tmdbID?, imdbID?, Date?, Rating10?

def rows_history(entry, tz):
    m = movie_from(entry)
    if not m:
        return None
    title, year, ids = m
    row = {"Title": title, "Year": year, **id_fields(ids)}
    row["WatchedDate"] = parse_date(entry.get("watched_at"), tz)
    return row


def rows_ratings(entry, tz):
    m = movie_from(entry)
    if not m:
        return None
    title, year, ids = m
    row = {"Title": title, "Year": year, **id_fields(ids)}
    row["Rating10"] = rating10(entry.get("rating"))
    row["_rated_at"] = parse_date(entry.get("rated_at"), tz)  # reference only
    return row


def rows_watchlist(entry, tz):
    m = movie_from(entry)
    if not m:
        return None
    title, year, ids = m
    row = {"Title": title, "Year": year, **id_fields(ids)}
    row["_listed_at"] = parse_date(entry.get("listed_at"), tz)  # reference only
    return row


def rows_watched(entry, tz):
    """watched-movies-N entries: one per film, dated at its last watch.

    Used as a fallback so films that are missing from the history pages
    still end up in the diary.
    """
    m = movie_from(entry)
    if not m:
        return None
    title, year, ids = m
    row = {"Title": title, "Year": year, **id_fields(ids)}
    row["WatchedDate"] = parse_date(entry.get("last_watched_at"), tz)
    row["_fallback"] = True
    return row


def rows_list_item(entry, _tz):
    m = movie_from(entry)
    if not m:
        return None
    title, year, ids = m
    return {"Title": title, "Year": year, **id_fields(ids)}


JSON_HANDLERS = {"history": rows_history, "ratings": rows_ratings,
                 "watchlist": rows_watchlist, "watched": rows_watched}


# ---------------------------------------------------------------- CSV parsing

def csv_row(row, kind, tz):
    """Map one Trakt settings-CSV row to a Letterboxd row dict, or None if not a movie."""
    low = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
    rtype = (low.get("type") or low.get("item type") or "").lower()
    if rtype in ("show", "episode", "season"):
        return None
    title = (low.get("movie title") or low.get("title") or low.get("name") or
             low.get("movie") or "").strip()
    if not title:
        return None
    year = low.get("year") or low.get("release year") or ""
    year = re.sub(r"\D", "", year)[:4]
    row_out = {"Title": title, "Year": year}
    if low.get("tmdb id") or low.get("tmdbid"):
        row_out["tmdbID"] = low.get("tmdb id") or low.get("tmdbid")
    if low.get("imdb id") or low.get("imdbid"):
        row_out["imdbID"] = low.get("imdb id") or low.get("imdbid")
    if kind == "history":
        row_out["WatchedDate"] = parse_date(
            low.get("date watched") or low.get("watched date") or
            low.get("watched at") or low.get("date"), tz)
        r = rating10(low.get("rating"))
        if r:
            row_out["Rating10"] = r
    elif kind == "ratings":
        row_out["Rating10"] = rating10(low.get("rating"))
    # watchlist/list: no date needed
    return row_out


def parse_csv_bytes(raw, kind, tz):
    """-> (rows, skipped_count)."""
    text = raw.decode("utf-8-sig", errors="replace")
    rows, skipped = [], 0
    for row in csv.DictReader(io.StringIO(text)):
        parsed = csv_row(row, kind, tz)
        if parsed is None:
            skipped += 1
        else:
            rows.append(parsed)
    return rows, skipped


# ---------------------------------------------------------------- detection

def detect_kind(name, parsed):
    """Guess which Trakt dataset a file holds. Returns kind or None.

    Kinds: history | ratings | watchlist | lists | custom list ('list:<name>')
    """
    norm = name.replace("\\", "/")
    base = os.path.splitext(os.path.basename(norm))[0].lower()
    parts = [p.lower() for p in norm.split("/") if p]

    # Trakt's current account-export naming (watched-history-1, ratings-movies,
    # lists-favorites, collection-movies, ...)
    if re.match(r"^watched-history(-\d+)?$", base):
        return "history"
    if re.match(r"^watched-(movies|shows)(-\d+)?$", base):
        return "watched"  # shows are skipped per-entry into unmatched
    if re.match(r"^ratings-(movies|shows|seasons|episodes)(-\d+)?$", base):
        return "ratings"  # non-movie entries are skipped per-entry
    if base == "lists-watchlist":
        return "watchlist"
    if base.startswith("lists-"):
        suffix = base[len("lists-"):]
        if suffix in ("list", "lists", "collaborations"):
            return "lists"  # list definitions/metadata, not items
        return f"list:{suffix.replace('-', ' ').title()}"
    if re.match(r"^collection-(movies|shows|episodes)(-\d+)?$", base):
        return "list:Collection"  # Letterboxd has no collection; keep as a list

    if "lists" in parts and base not in ("lists",):
        return f"list:{base}"
    if base in JSON_HANDLERS or base in KINDS:
        return base
    for k in KINDS:
        if base.startswith(k):
            return k
    if base == "lists" or base.startswith("lists"):
        return "lists"

    # Content sniffing for JSON
    if isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
        first = parsed[0]
        if "watched_at" in first or "action" in first:
            return "history"
        if "rating" in first:
            return "ratings"
        if "listed_at" in first or "rank" in first:
            return f"list:{base}"
    return None


# ---------------------------------------------------------------- collection

class Collector:
    def __init__(self, tz):
        self.tz = tz  # float UTC offset in hours, or a zoneinfo.ZoneInfo object
        self.buckets = defaultdict(list)          # kind -> [row dicts]
        self.unmatched = []                       # [{file, entry}]
        self.file_notes = []

    def add_json(self, name, data):
        kind = detect_kind(name, data)
        if kind is None:
            # Maybe a combined export dict ({history: [...], ratings: [...], ...});
            # traktexport's full export also carries dict values (stats/settings).
            dispatched = False
            if isinstance(data, dict):
                for key in ("history", "ratings", "watchlist", "lists",
                            "collection", "watched"):
                    items = data.get(key)
                    if isinstance(items, list):
                        sub = ("list:Collection" if key == "collection" else
                               "watched" if key == "watched" else key)
                        self.add_json_as(f"{name}#{key}", items, sub)
                        dispatched = True
            if dispatched:
                return
            self.file_notes.append({"file": name, "status": "ignored (unknown format)"})
            return
        self.add_json_as(name, data, kind)

    def add_json_as(self, name, data, kind):
        if isinstance(data, dict):
            for key in ("history", "ratings", "watchlist", "lists",
                        "collection", "watched"):
                items = data.get(key)
                if isinstance(items, list):
                    sub = ("list:Collection" if key == "collection" else
                           "watched" if key == "watched" else key)
                    self.add_json_as(f"{name}#{key}", items, sub)
            return

        if kind == "lists":
            # A collection of list objects: extract items from each
            if isinstance(data, dict):
                data = [data]
            n = 0
            for lst in data if isinstance(data, list) else []:
                if not isinstance(lst, dict):
                    continue
                lname = lst.get("name") or (lst.get("ids") or {}).get("slug") or "list"
                items = lst.get("items") or lst.get("movies") or []
                self.add_json_as(f"{name}#{lname}", items, f"list:{lname}")
                n += len(items)
            self.file_notes.append({"file": name, "status": f"lists collection: {n} items"})
            return

        if kind.startswith("list:"):
            handler = rows_list_item
        else:
            handler = JSON_HANDLERS[kind]

        if isinstance(data, dict):
            data = [data]
        n, skipped = 0, 0
        for entry in data if isinstance(data, list) else []:
            row = handler(entry, self.tz)
            if row is None:
                skipped += 1
                self.unmatched.append({"file": name, "entry": _brief(entry)})
            else:
                self.buckets[kind].append(row)
                n += 1
        label = kind if not kind.startswith("list:") else kind
        self.file_notes.append({"file": name, "status": f"{label}: {n} rows, {skipped} skipped"})

    def add_csv(self, name, raw):
        kind = detect_kind(name, None)
        if kind is None:
            head = raw[:600].decode("utf-8-sig", errors="replace").lower()
            if "date watched" in head or "watched at" in head:
                kind = "history"
            elif "rated" in head:
                kind = "ratings"
            elif "listed" in head or "title" in head:
                kind = "watchlist"
        if kind == "lists":
            # lists.csv is list metadata (names/descriptions), not items
            self.file_notes.append({"file": name, "status": "skipped (list metadata)"})
            return
        if kind is None:
            head = raw[:600].decode("utf-8-sig", errors="replace").lower()
            if "date watched" in head or "watched at" in head:
                kind = "history"
            elif "rated" in head:
                kind = "ratings"
            elif "title" in head:
                kind = "watchlist"
        if kind is None:
            self.file_notes.append({"file": name, "status": "ignored (unknown format)"})
            return
        if kind.startswith("list:"):
            lkind, lname = "list", kind.split(":", 1)[1]
        else:
            lkind, lname = kind, None

        rows, skipped = parse_csv_bytes(raw, lkind, self.tz)
        if lname:
            self.buckets[f"list:{lname}"].extend(rows)
        else:
            self.buckets[lkind].extend(rows)
        for _ in range(skipped):
            self.unmatched.append({"file": name, "entry": "(non-movie row)"})
        self.file_notes.append({"file": name, "status": f"{lkind}: {len(rows)} rows, {skipped} skipped"})

    @staticmethod
    def _dedupe(rows, keys):
        """Drop rows that repeat all of `keys` (case-insensitive title matching)."""
        seen, out = set(), []
        for r in rows:
            k = tuple(str(r.get(key, "")).strip().lower() for key in keys)
            if k in seen:
                continue
            seen.add(k)
            out.append(r)
        return out

    def finish(self, outdir):
        os.makedirs(outdir, exist_ok=True)
        summary = {"outdir": outdir, "files": self.file_notes, "outputs": {}}

        # Diary: merge history rows with 'watched' fallback rows, then sort by
        # date and flag rewatches (2nd+ watch). Exact same-film/same-date
        # duplicates are dropped (overlapping sources); Letterboxd would merge
        # them anyway. Fallback rows (from watched-movies-N, dated at last
        # watch) are only used for films with no history entry at all.
        history_rows = self.buckets.get("history", [])
        watched_rows = self.buckets.get("watched", [])
        history_keys = {(r["Title"].strip().lower(), str(r.get("Year", "")).strip())
                        for r in history_rows}
        fallback = [r for r in watched_rows
                    if (r["Title"].strip().lower(), str(r.get("Year", "")).strip())
                    not in history_keys]
        if fallback:
            self.file_notes.append({
                "file": "watched-movies-*",
                "status": f"{len(fallback)} film(s) recovered from watched archive "
                          f"(missing from history)"})
        diary = history_rows + fallback
        dated = self._dedupe([r for r in diary if r.get("WatchedDate")],
                             ("Title", "Year", "WatchedDate"))
        undated = self._dedupe([r for r in diary if not r.get("WatchedDate")],
                               ("Title", "Year"))
        dated.sort(key=lambda r: r["WatchedDate"])
        seen = set()
        for r in dated:
            key = (r["Title"].strip().lower(), str(r.get("Year", "")).strip())
            if key in seen:
                r["Rewatch"] = "true"
            seen.add(key)
        diary_rows = dated + undated
        n_diary = self._write(os.path.join(outdir, "diary.csv"), diary_rows)

        ratings = self._dedupe(
            [r for r in self.buckets.get("ratings", []) if r.get("Rating10")],
            ("Title", "Year"))
        for r in ratings:
            r.pop("WatchedDate", None)
        n_ratings = self._write(os.path.join(outdir, "ratings.csv"), ratings)

        watch = self._dedupe(
            [{k: v for k, v in r.items() if not k.startswith("_")}
             for r in self.buckets.get("watchlist", [])],
            ("Title", "Year"))
        n_watch = self._write(os.path.join(outdir, "watchlist.csv"), watch)

        lists_dir = os.path.join(outdir, "lists")
        n_lists = 0
        # Merge list names case-insensitively so 'Favourites' and 'favourites'
        # produce one file (matters on case-insensitive filesystems).
        merged = defaultdict(list)
        pretty = {}
        for kind, rows in self.buckets.items():
            if kind.startswith("list:"):
                low = kind.split(":", 1)[1].lower() or "list"
                merged[low].extend(rows)
                pretty.setdefault(low, kind.split(":", 1)[1] or "list")
        for low, rows in merged.items():
            lname = pretty.get(low, low)
            safe = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", lname).strip() or "list"
            os.makedirs(lists_dir, exist_ok=True)
            n = self._write(os.path.join(lists_dir, f"{safe}.csv"),
                            self._dedupe(rows, ("Title", "Year")))
            n_lists += n

        n_unmatched = 0
        if self.unmatched:
            n_unmatched = self._write(os.path.join(outdir, "unmatched.csv"),
                                      [{"File": u["file"], "Entry": u["entry"]}
                                       for u in self.unmatched],
                                      fieldnames=["File", "Entry"])

        summary["outputs"] = {"diary": n_diary, "ratings": n_ratings,
                              "watchlist": n_watch, "lists": n_lists,
                              "unmatched": n_unmatched}
        with open(os.path.join(outdir, "_summary.json"), "w", encoding="utf-8") as f:
            json.dump(summary, f, indent=2)
        return summary["outputs"]

    @staticmethod
    def _write(path, rows, fieldnames=None):
        if not rows:
            return 0
        # Standard CSV quoting (RFC 4180): quotes inside quoted fields are
        # doubled by the csv module. This matches what Letterboxd's own diary
        # exports produce, so the importer round-trips it reliably. Commas and
        # quotes in titles/reviews are handled automatically.
        fieldnames = fieldnames or LB_HEADER
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore",
                               quoting=csv.QUOTE_MINIMAL)
            w.writeheader()
            for r in rows:
                w.writerow({k: v for k, v in r.items() if not k.startswith("_")})
        return len(rows)


def _brief(entry):
    """Short human-readable description of a skipped Trakt entry."""
    if not isinstance(entry, dict):
        return str(entry)[:120]
    if "episode" in entry and "show" in entry:
        ep, show = entry["episode"], entry["show"]
        if isinstance(ep, dict) and isinstance(show, dict):
            return f"{show.get('title')} S{ep.get('season')}E{ep.get('number')} (TV)"
    if "show" in entry:
        s = entry.get("show") or {}
        if isinstance(s, dict):
            return f"{s.get('title')} (TV show)"
    t = entry.get("title") or (entry.get("movie") or {}).get("title")
    return t or json.dumps(entry)[:120]


# ---------------------------------------------------------------- input loading

def load_sources(inputs):
    """Yield (name, raw_bytes) for every json/csv file found (recursing into ZIPs).

    Name keeps relative folder structure (e.g. 'lists/favourites.json') so that
    list files inside a lists/ directory are detected as custom lists.
    """
    stack = [(p, None) for p in inputs]
    while stack:
        path, arcname = stack.pop(0)
        if os.path.isdir(path):
            for root, _dirs, files in os.walk(path):
                for fn in sorted(files):
                    if fn.lower().endswith((".zip", ".json", ".csv")):
                        full = os.path.join(root, fn)
                        rel = os.path.relpath(full, path)
                        stack.append((full, rel))
            continue
        if not os.path.isfile(path):
            raise FileNotFoundError(path)
        with open(path, "rb") as f:
            raw = f.read()
        yield from _load_bytes(raw, arcname or os.path.basename(path))


def _load_bytes(raw, name):
    lower = name.lower()
    if lower.endswith(".zip"):
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            for info in z.infolist():
                if info.is_dir() or info.filename.startswith("__MACOSX"):
                    continue
                yield from _load_bytes(z.read(info), info.filename)
        return
    if lower.endswith(".json") or lower.endswith(".csv"):
        yield name, raw
        return
    head = raw[:64].lstrip()
    if head[:1] in (b"[", b"{"):
        yield name, raw


# ---------------------------------------------------------------- main

def make_tz(value):
    """'Europe/London' -> zoneinfo object; '5.5'/'-5' -> float UTC offset."""
    if not value:
        return 0.0
    s = str(value).strip()
    try:
        return float(s)
    except ValueError:
        pass
    if ZoneInfo is None:
        raise SystemExit("IANA timezones need Python 3.9+; pass a numeric --tz-offset instead")
    try:
        return ZoneInfo(s)
    except Exception:
        raise SystemExit(f"unknown timezone: {s!r} (use e.g. 'Europe/London' or '5.5')")


def auto_timezone(sources):
    """Read account timezone from Trakt's user-settings.json, if present."""
    for name, raw in sources:
        base = os.path.splitext(os.path.basename(name))[0].lower()
        if base not in ("user-settings", "settings"):
            continue
        try:
            data = json.loads(raw.decode("utf-8-sig"))
        except (ValueError, UnicodeDecodeError):
            continue
        tzname = ((data.get("account") or {}).get("timezone")
                  or (data.get("user") or {}).get("timezone"))
        if tzname and isinstance(tzname, str):
            return tzname
    return None


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="Convert Trakt exports into Letterboxd import CSVs")
    ap.add_argument("inputs", nargs="+",
                    help="Trakt export files: .json / .csv / .zip, or a directory")
    ap.add_argument("--outdir", default="letterboxd_import",
                    help="output directory (default: ./letterboxd_import)")
    ap.add_argument("--tz-offset", type=float, default=None, metavar="HOURS",
                    help="hours to add to UTC timestamps, e.g. 5.5 for UTC+5:30")
    ap.add_argument("--tz", default=None, metavar="IANA_ZONE",
                    help="IANA timezone name, e.g. Europe/London (DST-aware)")
    ap.add_argument("--no-auto-tz", action="store_true",
                    help="don't auto-detect the timezone from user-settings.json")
    args = ap.parse_args(argv)

    col = None  # created after timezone resolution
    try:
        sources = list(load_sources(args.inputs))
    except FileNotFoundError as e:
        print(f"error: input not found: {e.filename}", file=sys.stderr)
        return 2
    if not sources:
        print("No .json/.csv/.zip inputs found.", file=sys.stderr)
        return 2

    tz, tz_source = 0.0, "UTC (default)"
    if args.tz is not None:
        tz, tz_source = make_tz(args.tz), f"--tz {args.tz}"
    elif args.tz_offset is not None:
        tz, tz_source = args.tz_offset, f"--tz-offset {args.tz_offset}"
    elif not args.no_auto_tz:
        auto = auto_timezone(sources)
        if auto:
            tz, tz_source = make_tz(auto), f"auto-detected from user-settings.json ({auto})"
    print(f"Timezone: {tz_source}")
    col = Collector(tz)

    for name, raw in sources:
        lower = name.lower()
        if lower.endswith(".csv"):
            col.add_csv(name, raw)
            continue
        try:
            data = json.loads(raw.decode("utf-8-sig"))
        except (ValueError, UnicodeDecodeError):
            col.file_notes.append({"file": name, "status": "ignored (not valid JSON/CSV)"})
            continue
        col.add_json(name, data)

    out = col.finish(args.outdir)

    print(f"Converted {len(sources)} file(s) -> {args.outdir}/")
    print(f"  diary.csv        {out['diary']} watch events")
    print(f"  ratings.csv      {out['ratings']} ratings")
    print(f"  watchlist.csv    {out['watchlist']} titles")
    print(f"  lists/*.csv      {out['lists']} titles across custom lists")
    if out["unmatched"]:
        print(f"  unmatched.csv    {out['unmatched']} TV/unknown rows (cannot import to Letterboxd)")
    if not any((out["diary"], out["ratings"], out["watchlist"], out["lists"])):
        print("No usable rows found - check that these are Trakt exports.", file=sys.stderr)
        return 1
    print("\nNext steps (README.md has full instructions):")
    print("  1. diary.csv      -> letterboxd.com/import")
    print("  2. ratings.csv    -> letterboxd.com/import")
    print("  3. watchlist.csv  -> letterboxd.com/watchlist/import")
    print("  4. lists/*.csv    -> each list's edit page -> Import")
    return 0


if __name__ == "__main__":
    sys.exit(main())
