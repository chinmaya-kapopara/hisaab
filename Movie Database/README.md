# Trakt → Letterboxd Migration Kit

Move your whole Trakt movie history to Letterboxd: **watch history (diary)**,
**ratings**, **watchlist**, and **custom lists**.

The converter (`trakt_to_letterboxd.py`) reads Trakt exports in several shapes
(settings CSVs, API JSON, a ZIP of either) and writes CSVs in the exact format
Letterboxd's importer accepts (https://letterboxd.com/about/importing-data/).

---

## Step 1 — Get your data out of Trakt

Pick whichever is easiest:

**Option A — Full account export (ZIP)**
1. Go to **trakt.tv → Settings → Data** and click **Export now**.
2. Trakt emails you a download link (can take minutes to hours). Unzip it.
3. Point the converter at the unzipped folder (or the ZIP itself).

   The current export format names files like `watched-history-1.json`,
   `watched-movies-1.json`, `ratings-movies.json`, `lists-watchlist.json`,
   `lists-<listname>.json`, and `collection-movies.json` — all recognized,
   including multi-part (`-1`, `-2`, ...) files. Your account timezone is read
   from `user-settings.json` automatically.

**Option B — Per-data-type CSVs**
1. On Trakt, open each data view — **History**, **Ratings**, **Watchlist**,
   and each custom list — and use the **CSV download icon** on that page.
2. Keep the downloaded files (optionally inside one folder); the filename
   (`history`, `ratings`, `watchlist`, list name) tells the converter what it is.

**Option C — API JSON (no waiting for the email)**
- Create an API app at https://trakt.tv/oauth/applications and pull your data
  with any Trakt API client (e.g. `pip install traktexport`, then
  `traktexport auth <user>` and `traktexport export <user> > export.json`),
  or save the JSON of each endpoint. The converter auto-detects combined
  exports and per-dataset files (`history.json`, `ratings.json`, ...).

> TV shows and episodes **cannot** be migrated — Letterboxd is films only.
> They are collected in `unmatched.csv` so nothing is silently dropped.

## Step 2 — Convert

```bash
python3 trakt_to_letterboxd.py <path-to-export.zip-or-folder> [--tz-offset H]
```

Examples:

```bash
python3 trakt_to_letterboxd.py trakt-export.zip
python3 trakt_to_letterboxd.py ~/Downloads/trakt-csv --tz-offset 5.5   # UTC+5:30
python3 trakt_to_letterboxd.py history.json ratings.json watchlist.json
```

Output goes to `./letterboxd_import/` (override with `--outdir`):

| File             | Contents                              | Import target                    |
|------------------|---------------------------------------|----------------------------------|
| `diary.csv`      | every movie watch event, dated        | letterboxd.com/import            |
| `ratings.csv`    | your ratings                          | letterboxd.com/import            |
| `watchlist.csv`  | unwatched films you saved             | letterboxd.com/watchlist → Import|
| `lists/*.csv`    | each custom Trakt list                | each list's edit page → Import   |
| `unmatched.csv`  | TV/unknown rows that were skipped     | (informational)                  |
| `_summary.json`  | per-file row counts                   | (verify before importing)        |

**Timezones:** Trakt stores UTC timestamps; Letterboxd wants calendar dates.
The converter picks a timezone in this order: `--tz` (IANA name, DST-aware,
e.g. `Europe/London`) > `--tz-offset` (fixed hours, e.g. `5.5` for UTC+5:30) >
the timezone saved in your Trakt `user-settings.json` > UTC. A watch at 1:30 AM
UTC then lands on the calendar date you actually watched it.

**Rewatches:** every play in your Trakt history becomes a diary entry; 2nd+
watches get `Rewatch=true`. Letterboxd merges same-film/same-date rows
automatically.

## Step 3 — Import into Letterboxd

Do these **in order** — ratings import second so they attach to diary entries:

1. **Diary** — go to https://letterboxd.com/import, drop in `diary.csv`,
   review the match summary (fix or remove any wrong matches), confirm.
2. **Ratings** — same page, drop in `ratings.csv`.
3. **Watchlist** — open your watchlist → **Import**, drop in `watchlist.csv`.
4. **Custom lists** — for each `lists/*.csv`: create a list on Letterboxd
   (or open the existing one) → **Edit** → **Import**.

### Critical warnings

- **There is no undo after the confirmation step.** Check the pre-import
  summary and your `_summary.json` counts carefully.
- Match quality is best with IDs (`tmdbID`/`imdbID` are included when your
  export has them); title+year is the fallback.
- Letterboxd has a **1 MB per-file limit** — if your diary is huge, split it
  (keep the header row in each part). The importer works best in Chrome.
- Diary rows without a watch date can't become dated entries; rows in your
  Trakt history always have dates, so this only matters for hand-made files.

### What doesn't migrate

- TV shows/episodes (see `unmatched.csv`) — keep them on Trakt or export
  separately for your records.
- Likes, comments, and reviews written on Trakt (the exports don't carry
  them in a form the importer accepts; paste reviews manually if needed).
- Episode-level ratings (Letterboxd has no concept of episodes).

## Troubleshooting

- **"No usable rows found"** — the input wasn't recognized. Check filenames
  (`history`, `ratings`, `watchlist`, list name) or that JSON files are Trakt
  API responses; run with one file at a time to isolate it.
- **Films not matching on import** — open the CSV and make sure `Year` is
  filled; prefer files that include `tmdbID`/`imdbID`.
- **Wrong watch dates by a day** — re-run with your `--tz-offset`.
- **Duplicate entries** — the converter dedupes overlapping sources; if you
  still see dupes in Letterboxd's summary, you likely converted overlapping
  exports into one run. Convert each source set separately.

## Alternatives

Letterboxd's official tools list includes a hosted
**Trakt→Letterboxd converter by Anoop Sankar**, and there are API-based
exporters like [Export_Trakt_4_Letterboxd](https://github.com/JohanDevl/Export_Trakt_4_Letterboxd).
This kit exists so everything stays local and handles all four data types.

## Development

```bash
python3 -m unittest tests.test_converter -v
```

Sample Trakt exports for testing live in `tests/fixtures/` (API JSON,
settings CSVs, combined export, and a ZIP is built by the tests).
