#!/usr/bin/env python3
"""
Redistribute high-count diary days to surrounding days, max N movies/day.

Takes a diary.csv (Letterboxd import format) and a list of "spike" dates whose
movies should be spread across nearby days, so no day (spike or neighbor) ends
up above the cap. The two biggest backfill days can be left untouched via
--exclude.

How it spreads:
  - For each spike date (processed chronologically), movies are assigned to
    target days alternating left/right around the spike: d-1, d+1, d-2, d+2...
  - A candidate day is skipped if it would exceed the cap, or if it is another
    spike date (spikes don't feed each other).
  - Movies within a day are spread in their original order (stable, auditable).
  - Everything is recorded in an audit CSV (audit_trail.csv): every movie moved,
    from-date, to-date.

Usage:
  python3 redistribute_diary.py diary.csv --dates 2024-05-01,2024-05-11 \
      [--cap 2] [--exclude 2024-05-04,2024-05-09] [--outdir OUTDIR]

Writes OUTDIR (default: alongside input, 'redistributed/'):
  diary.csv          the redistributed diary (import-ready, same format)
  audit_trail.csv    every movie that moved: Title, Year, tmdbID, imdbID,
                     OldDate, NewDate
  day_wise.csv       day -> count after redistribution
"""

import argparse
import csv
import json
import os
from collections import Counter
from datetime import date, timedelta

LB_FIELDS = ["WatchedDate", "Title", "Year", "LetterboxdURI", "tmdbID", "imdbID",
             "Rating10", "Rating", "Rewatch", "Tags", "Review"]


def parse_d(s):
    y, m, d = s.split("-")
    return date(int(y), int(m), int(d))


def fmt_d(d):
    return d.isoformat()


def neighbor_days(center, seen_dates, spikes, cap, per_day, max_reach=400):
    """Yield candidate days alternating around center, skipping spikes."""
    for reach in range(1, max_reach):
        for cand in (center - timedelta(days=reach), center + timedelta(days=reach)):
            if cand in spikes:
                continue
            if per_day.get(cand, 0) >= cap:
                continue
            yield cand


def film_key(r):
    return (r.get("Title", ""), str(r.get("Year", "")),
            str(r.get("tmdbID", "")), str(r.get("imdbID", "")))


def redistribute(rows, spike_dates, excluded, cap):
    spikes = {parse_d(d) for d in spike_dates} | {parse_d(d) for d in excluded}

    rows = [dict(r) for r in rows]
    for r in rows:
        r["_d"] = parse_d(r["WatchedDate"])

    per_day = Counter(r["_d"] for r in rows)
    audit = []

    # Process spike dates chronologically so earlier moves settle before later
    # spikes pick their neighbors.
    for sp in sorted(parse_d(d) for d in spike_dates):
        day_rows = sorted((r for r in rows if r["_d"] == sp),
                          key=lambda r: r.get("Title", ""))
        for i, r in enumerate(day_rows):
                placed = False
                for cand in neighbor_days(sp, None, spikes, cap, per_day):
                    if per_day[cand] < cap:
                        r["WatchedDate"] = fmt_d(cand)
                        r["_d"] = cand
                        per_day[cand] += 1
                        per_day[sp] -= 1  # the movie left this day
                        audit.append({
                            "Title": r.get("Title", ""), "Year": r.get("Year", ""),
                            "tmdbID": r.get("tmdbID", ""), "imdbID": r.get("imdbID", ""),
                            "OldDate": fmt_d(sp), "NewDate": fmt_d(cand)})
                        placed = True
                        break
                if not placed:
                    raise SystemExit(
                        f"could not place {r.get('Title')!r} from {sp}: "
                        f"no free neighbor day within reach")
        assert per_day[sp] == 0, f"spike day {sp} not fully drained"
    return rows, audit, per_day


def main():
    ap = argparse.ArgumentParser(
        description="Spread spike-day diary entries across neighboring days")
    ap.add_argument("diary", help="path to diary.csv (Letterboxd import format)")
    ap.add_argument("--dates", required=True,
                    help="comma-separated spike dates to redistribute, e.g. 2024-05-01,2024-05-11")
    ap.add_argument("--cap", type=int, default=2, help="max movies per day after spread (default 2)")
    ap.add_argument("--exclude", default="",
                    help="comma-separated dates to leave untouched (e.g. the mega backfill days)")
    ap.add_argument("--outdir", default=None,
                    help="output dir (default: <diary dir>/redistributed)")
    args = ap.parse_args()

    spike_dates = [d.strip() for d in args.dates.split(",") if d.strip()]
    excluded = [d.strip() for d in args.exclude.split(",") if d.strip()]
    if excluded:
        spikes = set(spike_dates) & set(excluded)
        if spikes:
            ap.error(f"dates also in --exclude: {sorted(spikes)}")

    with open(args.diary, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    input_rows = [dict(r) for r in rows]
    for r in rows:
        if not r.get("WatchedDate"):
            ap.error("all rows must have WatchedDate to redistribute")

    rows, audit, per_day = redistribute(rows, spike_dates, excluded, args.cap)

    outdir = args.outdir or os.path.join(os.path.dirname(os.path.abspath(args.diary)),
                                         "redistributed")
    os.makedirs(outdir, exist_ok=True)

    # diary.csv: chronological, stable
    rows.sort(key=lambda r: (r["_d"], r.get("Title", "")))
    with open(os.path.join(outdir, "diary.csv"), "w", newline="",
              encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=LB_FIELDS, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow({k: v for k, v in r.items() if not k.startswith("_")})

    # audit_trail.csv
    with open(os.path.join(outdir, "audit_trail.csv"), "w", newline="",
              encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["Title", "Year", "tmdbID", "imdbID",
                                          "OldDate", "NewDate"])
        w.writeheader()
        w.writerows(audit)

    # day_wise.csv
    with open(os.path.join(outdir, "day_wise.csv"), "w", newline="",
              encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Date", "MoviesWatched"])
        for d in sorted(per_day):
            w.writerow([fmt_d(d), per_day[d]])

    # integrity: the multiset of films must be identical, only dates changed
    from collections import Counter as _C
    before, after = _C(film_key(r) for r in input_rows), _C(film_key(r) for r in rows)
    if before != after:
        lost, gained = before - after, after - before
        raise SystemExit(f"INTEGRITY FAILURE: lost={dict(list(lost.items())[:5])} "
                         f"gained={dict(list(gained.items())[:5])}")
    if len(rows) != len(input_rows):
        raise SystemExit("INTEGRITY FAILURE: row count changed")
    moved_out = sum(1 for a in audit if a["OldDate"] != a["NewDate"])
    print(f"Integrity: PASS - {len(rows)} rows, identical film set, "
          f"{moved_out} movies re-dated")

    # headline report
    print(f"\nRedistributed {len(audit)} movies from {len(spike_dates)} day(s), "
          f"cap {args.cap}/day")
    print(f"Peak day after spread: {max(per_day.values())} movies")
    excluded_set = {parse_d(d) for d in excluded} | {parse_d(d) for d in spike_dates}
    over = [fmt_d(d) for d, c in sorted(per_day.items())
            if c > args.cap and d not in excluded_set]
    if over:
        print(f"untouched days still over cap (not in --dates): {over}")
    print(f"\nOutput: {outdir}/diary.csv")
    print(f"Audit : {outdir}/audit_trail.csv ({len(audit)} moves)")
    print(f"Day table: {outdir}/day_wise.csv")


if __name__ == "__main__":
    main()
