# WWE PLE Guide

## Stack
- Static site on GitHub Pages: plain HTML, CSS, JS. No build step.
- Results: `tools/rumble_pull.py` (Python 3.12, httpx, pydantic v2, tenacity).
  Runs on GitHub Actions and commits `data/<event>/results.json`.
- Picks: Supabase free tier (planned). No Google Forms, Sheets or Apps Script.

## Tests
- Python: `pytest tests/rumble -q`
- Scoring (JS): `node tests/rumble/run.js`

## Rules
- Zero spend. Free tiers only, no paid or metered services.
- Small, targeted edits only. Never rewrite a whole file.
- No filler in replies. Plain words.
- If tests fail twice, stop and report the exact error.
- A results table that is not complete (30 entrants, one winner) is never saved.
- No em or en dashes in site copy.
