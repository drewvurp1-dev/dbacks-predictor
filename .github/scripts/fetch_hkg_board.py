#!/usr/bin/env python3
"""Mirror Hong Kong Airport departure data into the trip site.

The airport's flight-information feed refuses browser requests from any
origin other than hongkongairport.com (403, no CORS headers), so the Day 11
board on GitHub Pages cannot read it directly. This script runs server-side
(GitHub Actions, see .github/workflows/hkg-board-data.yml), where the feed
works, and writes a trimmed copy -- North America departures only, in the
feed's own format -- as a same-origin JSON file the board can read:

    docs/hongkong-chongqing/assets/hkg-data/<YYYY-MM-DD>.json

Dates mirrored: today in Hong Kong, and the trip date 2027-01-04. The
airport only publishes D-91..D+14, so the trip date simply has no file
until about 2026-12-21; that is expected and not an error.
"""
import json
import sys
import urllib.request
import urllib.error
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

FEED = ("https://www.hongkongairport.com/flightinfo-rest/rest/flights"
        "?cargo=false&arrival=false&lang=en&date=")
TRIP_DATE = "2027-01-04"

# Same North America set as assets/hkgboard.js.
NA = {
    "ANC", "ATL", "BOS", "DFW", "DEN", "DTW", "EWR", "HNL", "IAD", "IAH",
    "JFK", "LAS", "LAX", "MIA", "MSP", "ORD", "PDX", "PHX", "SAN", "SEA",
    "SFO", "SJC", "SLC", "YVR", "YYZ", "YUL", "YYC", "MEX",
}


def fetch_day(date_str):
    """Return the feed's day object for date_str, NA-filtered, or None."""
    req = urllib.request.Request(
        FEED + date_str,
        headers={"User-Agent": "hkg-board-mirror/1.0 (+github-actions)"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.load(resp)
    for day in data if isinstance(data, list) else [data]:
        if not isinstance(day, dict) or day.get("date") != date_str:
            continue
        rows = []
        for f in day.get("list", []):
            dests = [str(d).upper().strip() for d in (f.get("destination") or [])]
            if any(d in NA for d in dests):
                rows.append(f)
        rows.sort(key=lambda f: str(f.get("time", "")))
        out = {"date": day["date"], "arrival": False, "cargo": False,
               "list": rows}
        if day.get("lastUpdatedTime"):
            out["lastUpdatedTime"] = day["lastUpdatedTime"]
        return out
    return None


def main():
    repo_root = Path(__file__).resolve().parents[2]
    out_dir = repo_root / "docs/hongkong-chongqing/assets/hkg-data"
    out_dir.mkdir(parents=True, exist_ok=True)

    hk_today = datetime.now(ZoneInfo("Asia/Hong_Kong")).strftime("%Y-%m-%d")
    targets = [hk_today, TRIP_DATE]

    wrote = []
    for date_str in targets:
        try:
            day = fetch_day(date_str)
        except (urllib.error.URLError, urllib.error.HTTPError,
                ValueError, TimeoutError) as e:
            print(f"{date_str}: feed unavailable ({e})")
            day = None
        if day is None:
            if date_str == hk_today:
                print(f"ERROR: could not mirror today ({date_str})")
                return 1
            print(f"{date_str}: not published yet, skipping")
            continue
        path = out_dir / f"{date_str}.json"
        text = json.dumps([day], ensure_ascii=False, separators=(",", ":"))
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            path.write_text(text, encoding="utf-8")
        wrote.append(path.name)
        print(f"{date_str}: {len(day['list'])} North America departures")

    # Prune stale date files; always keep today's and the trip date's file.
    keep = {f"{d}.json" for d in targets}
    for old in out_dir.glob("*.json"):
        if old.name not in keep:
            old.unlink()
            print(f"pruned {old.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
