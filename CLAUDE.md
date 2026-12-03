# WWE PLE Guide

## Stack
- Static site on GitHub Pages (repo ple-guide, branch master): plain HTML, CSS, JS.
- Pages are generated: edit `tools/build_site.py`, then run `python tools/build_site.py`. Do not hand-edit the built `index.html` files.
- Shows live in `data/events/*.json` (name, theme, status, sections). Add a file and rebuild to add a show; do not copy game code.
- `assets/engine.js` is the one game engine: ordered slots, match picks and bonus questions, with one card shape for every show (`ple:card:<key>` in the browser).
- Shared files live in `assets/`. Old site files live in `_archive/` (kept in GitHub, not published).
- Results: `tools/rumble_pull.py` (Python 3.12, httpx, pydantic v2, tenacity) runs on GitHub Actions and commits `data/<event>/results.json`.
- Event details (date, announced names, lock time): `data/<event>/event.json`.
- Picks: kept on the player's device for now, with share codes to move a card. The shared backend (Supabase free tier) plugs into `assets/engine.js`. No Google Forms, Sheets or Apps Script.

## Tests
- Puller: `pytest tests/rumble -q`
- Scoring: `node tests/rumble/run.js`
- Pages: `python tools/check_site.py` (set AXE=path/to/axe.min.js for the accessibility pass)
- Rumble play-through: `python tools/play_rumble.py`

## Rules
- Zero spend. Free tiers only, no paid or metered services.
- Small, targeted edits only. Never rewrite a whole file.
- No filler in replies. Plain words.
- If tests fail twice, stop and report the exact error.
- A results table that is not complete (30 entrants, one winner) is never saved.
- No em or en dashes in site copy. No invented facts in site copy.
- Design tokens are in `assets/site.css`. Each show sets its colors with `data-ple`. Text on dark must pass WCAG AA; use `--ple-text` for colored text, never `--ple-accent`.
