#!/usr/bin/env python3
"""
Assign synthetic watch dates to the mass-backfill 'mega-days'.

Rules (per user's request, offline approximation - Trakt stores only the
release YEAR, not the exact release day):
  - Films released AFTER 2005  -> a random day inside their release year
    (stands in for "on its release day").
  - Films released 2005 or EARLIER (or with no year, e.g. unannounced films)
    -> a random day between 2015-01-01 and 2025-12-31.
  - Per-day cap (default 2) is enforced against the WHOLE diary, so new dates
    never collide with genuine or previously-redistributed entries.
  - Seeded RNG: same --seed reproduces the same output.

Inputs : redistributed/diary.csv (or pass another diary)
Writes : back into the same directory:
           diary.csv        updated diary (mega-days drained, 477 films re-dated)
           audit_trail.csv  previous audit entries + these moves appended
           day_wise.csv     refreshed day table
"""

import argparse
import csv
import os
import random
from collections import Counter
from datetime import date, timedelta

LB_FIELDS = ["WatchedDate", "Title", "Year", "LetterboxdURI", "tmdbID", "imdbID",
             "Rating10", "Rating", "Rewatch", "Tags", "Review"]
AUDIT_FIELDS = ["Title", "Year", "tmdbID", "imdbID", "OldDate", "NewDate"]


def parse_d(s):
    y, m, d = s.split("-")
    return date(int(y), int(m), int(d))


def year_days(year):
    d0, d1 = date(year, 1, 1), date(year, 12, 31)
    out, d = [], d0
    while d <= d1:
        out.append(d)
        d += timedelta(days=1)
    return out


def window_days(y0, y1):
    out = []
    for y in range(y0, y1 + 1):
        out.extend(year_days(y))
    return out


def film_key(r):
    return (r.get("Title", ""), str(r.get("Year", "")),
            str(r.get("tmdbID", "")), str(r.get("imdbID", "")))


def main():
    ap = argparse.ArgumentParser(description="Re-date mega-backfill days by release year")
    ap.add_argument("diary", help="path to diary.csv (e.g. letterboxd_import/redistributed/diary.csv)")
    ap.add_argument("--dates", default="2024-05-04,2024-05-09",
                    help="comma-separated mega-days to drain")
    ap.add_argument("--cap", type=int, default=2, help="max movies per day (default 2)")
    ap.add_argument("--pre-window", default="2015,2025",
                    help="inclusive year range for pre-2005 films (default 2015,2025)")
    ap.add_argument("--year-boundary", type=int, default=2005,
                    help="films released after this year use release-year dates (default 2005)")
    ap.add_argument("--seed", type=int, default=42, help="RNG seed for reproducibility")
    args = ap.parse_args()

    outdir = os.path.dirname(os.path.abspath(args.diary))
    mega = sorted(parse_d(d) for d in args.dates.split(",") if d.strip())
    pre_y0, pre_y1 = (int(x) for x in args.pre_window.split(","))

    with open(args.diary, encoding="utf-8") as f:
        rows = [dict(r) for r in csv.DictReader(f)]
    input_rows = [dict(r) for r in rows]

    targets = [r for r in rows if parse_d(r["WatchedDate"]) in set(mega)]
    others = [r for r in rows if parse_d(r["WatchedDate"]) not in set(mega)]
    for r in targets:
        r["_old"] = r["WatchedDate"]  # remember original date for the audit trail
    print(f"Draining {len(mega)} mega-days: {len(targets)} films "
          f"({', '.join(str(m) for m in mega)})")

    # Day capacity from the surviving diary (genuine + previously redistributed)
    per_day = Counter(parse_d(r["WatchedDate"]) for r in others)

    rng = random.Random(args.seed)
    pre_window = window_days(pre_y0, pre_y1)
    audit, unplaced = [], []

    # Deterministic order: shuffle targets, then place each
    order = list(targets)
    rng.shuffle(order)
    year_cache = {}

    for r in order:
        ystr = str(r.get("Year", "")).strip()
        year = int(ystr[:4]) if ystr[:4].isdigit() and len(ystr) >= 4 else None

        if year and year > args.year_boundary:
            window = year_cache.setdefault(year, year_days(year))
        else:
            window = pre_window

        placed = False
        # up to 200 random probes, then linear scan as fallback
        for _ in range(200):
            cand = rng.choice(window)
            if per_day[cand] < args.cap:
                placed = True
                break
        if not placed:
            for cand in window:
                if per_day[cand] < args.cap:
                    placed = True
                    break
        if not placed:
            unplaced.append(film_key(r))
            continue

        r["WatchedDate"] = cand.isoformat()
        per_day[cand] += 1
        audit.append({"Title": r.get("Title", ""), "Year": r.get("Year", ""),
                      "tmdbID": r.get("tmdbID", ""), "imdbID": r.get("imdbID", ""),
                      "OldDate": r["_old"], "NewDate": r["WatchedDate"]})

    if unplaced:
        raise SystemExit(f"could not place {len(unplaced)} films: {unplaced[:5]}")

    # integrity: film multiset identical
    before = Counter(film_key(r) for r in input_rows)
    after = Counter(film_key(r) for r in rows)
    if before != after or len(rows) != len(input_rows):
        raise SystemExit("INTEGRITY FAILURE: film set changed")

    # extend existing audit trail
    audit_path = os.path.join(outdir, "audit_trail.csv")
    existing_audit = []
    if os.path.exists(audit_path):
        with open(audit_path, encoding="utf-8") as f:
            existing_audit = list(csv.DictReader(f))

    # diary.csv chronological
    rows.sort(key=lambda r: (r["WatchedDate"], r.get("Title", "")))
    with open(args.diary, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=LB_FIELDS, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow({k: v for k, v in r.items() if not k.startswith("_")})

    with open(audit_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=AUDIT_FIELDS)
        w.writeheader()
        w.writerows(existing_audit + audit)

    with open(os.path.join(outdir, "day_wise.csv"), "w", newline="",
              encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Date", "MoviesWatched"])
        for d in sorted(per_day):
            if per_day[d]:
                w.writerow([d.isoformat(), per_day[d]])

    over = [(d.isoformat(), c) for d, c in sorted(per_day.items())
            if c > args.cap and d not in set(mega)]
    peak = max(per_day.values())
    print(f"Integrity: PASS - {len(rows)} rows, identical film set, "
          f"{len(audit)} films re-dated (seed {args.seed})")
    print(f"Peak day after drain: {peak} (mega-days now: "
          f"{[per_day.get(m, 0) for m in mega]})")
    if over:
        print(f"days over cap (not in this run's scope): {over}")
    print(f"Updated: {args.diary}")
    print(f"Audit  : {audit_path} ({len(existing_audit)} prior + {len(audit)} new moves)")


if __name__ == "__main__":
    main()
