#!/usr/bin/env python3
"""
Analyze a converted diary.csv (Letterboxd import format).

Produces in --outdir (default: alongside the diary, in analysis/):
  day_wise.csv          every day with >=1 watch + count (chronological)
  bulk_added_movies.csv movies logged on bulk-import days (count >= threshold)
  summary.json          headline numbers

Bulk detection: days with >= --threshold watches (default 10) are treated as
mass-backfill days - a genuine day almost never logs 10+ films, while a
Trakt/Letterboxd import logs hundreds at once.
"""

import argparse
import csv
import json
import os
from collections import Counter

BULK_THRESHOLD_DEFAULT = 10


def main():
    ap = argparse.ArgumentParser(description="Day-wise analytics + bulk-import detection")
    ap.add_argument("diary", help="path to diary.csv")
    ap.add_argument("--outdir", default=None, help="output dir (default: <diary dir>/analysis)")
    ap.add_argument("--threshold", type=int, default=BULK_THRESHOLD_DEFAULT,
                    help="watches-per-day that counts as a bulk-import day (default 10)")
    args = ap.parse_args()

    with open(args.diary, encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    per_day = Counter(r["WatchedDate"] for r in rows)
    days = sorted(per_day)

    outdir = args.outdir or os.path.join(os.path.dirname(os.path.abspath(args.diary)),
                                         "analysis")
    os.makedirs(outdir, exist_ok=True)

    # day_wise.csv
    with open(os.path.join(outdir, "day_wise.csv"), "w", newline="",
              encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Date", "MoviesWatched"])
        for d in days:
            w.writerow([d, per_day[d]])

    # bulk days + their movies
    bulk_days = [d for d in days if per_day[d] >= args.threshold]
    bulk_rows = [r for r in rows if r["WatchedDate"] in set(bulk_days)]
    genuine_rows = [r for r in rows if r["WatchedDate"] not in set(bulk_days)]

    def write_movies(path, movie_rows):
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=["WatchedDate", "Title", "Year",
                                              "tmdbID", "imdbID", "Rating10"])
            w.writeheader()
            for r in sorted(movie_rows, key=lambda r: (r["WatchedDate"],
                                                       r["Title"])):
                w.writerow({k: r.get(k, "") for k in w.fieldnames})

    write_movies(os.path.join(outdir, "bulk_added_movies.csv"), bulk_rows)

    decade = Counter(
        f"{int(str(r['Year'])[:4])//10*10}s"
        for r in bulk_rows
        if str(r["Year"]).isdigit() and len(str(r["Year"])) == 4)

    bulk_years = sorted({str(r["Year"])[:4] for r in bulk_rows
                         if str(r["Year"]).isdigit() and len(str(r["Year"])) >= 4})
    summary = {
        "total_movies": len(rows),
        "distinct_days": len(days),
        "date_range": [days[0], days[-1]] if days else None,
        "bulk_threshold": args.threshold,
        "bulk_days": {d: per_day[d] for d in bulk_days},
        "bulk_total": len(bulk_rows),
        "bulk_share_pct": round(100 * len(bulk_rows) / len(rows), 1) if rows else 0,
        "bulk_release_year_span": bulk_years,
        "bulk_release_decades": dict(sorted(decade.items())),
        "genuine_total": len(genuine_rows),
        "genuine_days": len(days) - len(bulk_days),
    }
    with open(os.path.join(outdir, "summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print(f"Diary: {len(rows)} movies across {len(days)} days "
          f"({days[0]} -> {days[-1]})")
    print(f"\nDay-wise written to {outdir}/day_wise.csv")
    print("\nTop days:")
    for d, c in per_day.most_common(10):
        tag = "  <-- bulk import" if c >= args.threshold else ""
        print(f"  {d}: {c}{tag}")
    print(f"\nBulk-import days (>= {args.threshold} watches): {len(bulk_days)}")
    for d in bulk_days:
        print(f"  {d}: {per_day[d]} movies")
    print(f"Bulk total: {len(bulk_rows)} of {len(rows)} "
          f"({summary['bulk_share_pct']}% of diary)")
    if decade:
        span = summary["bulk_release_year_span"]
        print(f"Those films were RELEASED between {span[0]} and {span[-1]} "
              f"-> watched over the years, logged in one go.")
        print("Released per decade:")
        for dec, n in summary["bulk_release_decades"].items():
            print(f"  {dec}: {n} films")
    print(f"\nGenuine (non-bulk) watches: {len(genuine_rows)} across "
          f"{len(days) - len(bulk_days)} days")
    print(f"Movies list: {outdir}/bulk_added_movies.csv")


if __name__ == "__main__":
    main()
