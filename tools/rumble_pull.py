"""Pull Royal Rumble results from Wikipedia and save them as JSON.

Usage: python tools/rumble_pull.py "Royal_Rumble_(2027)" data/rr-2027/results.json
A table that is not complete and clean is never saved.
"""
from __future__ import annotations

import json
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Callable

import httpx
from pydantic import BaseModel, ValidationError, model_validator
from tenacity import retry, retry_if_exception_type, stop_after_attempt, wait_exponential

SIZE = 30
RAW_URL = "https://en.wikipedia.org/w/index.php"
AGENT = "wwe-ple-guide-results/1.0 (personal fan pool; GitHub Pages)"
PAGE_RE = re.compile(r"^Royal_Rumble_\(\d{4}\)$")


class PullError(ValueError):
    """The page or table could not be read."""


class Entrant(BaseModel):
    draw: int
    name: str
    order: int | None
    eliminated_by: list[str]
    seconds: int | None
    eliminations: int
    winner: bool


class MatchResult(BaseModel):
    entrants: list[Entrant]

    @model_validator(mode="after")
    def _complete(self) -> "MatchResult":
        e = self.entrants
        if len(e) != SIZE:
            raise ValueError(f"need {SIZE} entrants, got {len(e)}")
        if sorted(x.draw for x in e) != list(range(1, SIZE + 1)):
            raise ValueError("draw numbers must be 1 to 30, each used once")
        if len({x.name.lower() for x in e}) != SIZE:
            raise ValueError("a name appears twice")
        if sum(x.winner for x in e) != 1:
            raise ValueError("need exactly one winner")
        out = sorted(x.order for x in e if not x.winner and x.order is not None)
        if out != list(range(1, SIZE)):
            raise ValueError("elimination order must be 1 to 29, each used once")
        if any(x.seconds is None for x in e):
            raise ValueError("a time is missing")
        return self


class RumbleResults(BaseModel):
    page: str
    mens: MatchResult
    womens: MatchResult


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, max=8),
    retry=retry_if_exception_type(httpx.TransportError),
    reraise=True,
)
def http_get(page: str) -> str:
    r = httpx.get(
        RAW_URL,
        params={"title": page, "action": "raw"},
        headers={"User-Agent": AGENT},
        timeout=20,
        follow_redirects=True,
    )
    if r.status_code != 200:
        raise PullError(f"{page}: HTTP {r.status_code}")
    return r.text


def _clean(cell: str) -> str:
    s = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", cell, flags=re.S)
    s = re.sub(r"\{\{sort\|[^|{}]*\|([^{}]*)\}\}", r"\1", s, flags=re.I)
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", s)
    s = re.sub(r"<br\s*/?>", ", ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s).replace("'''", "").replace("''", "")
    if "|" in s:  # cell style, e.g. style="..." | text
        s = s.rsplit("|", 1)[1]
    return re.sub(r"\s+", " ", s).strip()


def _seconds(text: str) -> int | None:
    parts = text.split(":")
    if not 2 <= len(parts) <= 3 or not all(p.isdigit() for p in parts):
        return None
    total = 0
    for p in parts:
        total = total * 60 + int(p)
    return total


def _number(text: str, what: str) -> int:
    if not text.isdigit():
        raise PullError(f"{what} is not a number: {text!r}")
    return int(text)


def parse_match(wikitext: str, label: str) -> MatchResult:
    head = re.search(
        rf"^=+\s*{label} Royal Rumble match entrances and eliminations\s*=+\s*$",
        wikitext,
        flags=re.M,
    )
    if not head:
        raise PullError(f"{label} table heading not found")
    body = wikitext[head.end():]
    nxt = re.search(r"^=+[^=\n].*=+\s*$", body, flags=re.M)
    if nxt:
        body = body[: nxt.start()]
    start, end = body.find("{|"), body.find("\n|}")
    if start < 0 or end < 0:
        raise PullError(f"{label} table not found")
    entrants = []
    for row in re.split(r"^\|-.*$", body[start:end], flags=re.M)[1:]:
        lines = [ln for ln in row.strip().splitlines() if ln.strip()]
        if not lines or lines[0].lstrip().startswith("!"):
            continue
        joined = "||".join(re.sub(r"^[\s|]+", "", ln) for ln in lines)
        cells = [_clean(c) for c in joined.split("||")]
        if len(cells) < 7:
            raise PullError(f"{label} row has {len(cells)} cells: {cells}")
        draw, name, _brand, order, by, time, elims = cells[:7]
        winner = by.lower() == "winner"
        entrants.append(
            Entrant(
                draw=_number(draw, "draw"),
                name=name,
                order=None if winner else _number(order, "order"),
                eliminated_by=[] if winner else [
                    n.strip() for n in re.split(r",|&| and ", by) if n.strip()
                ],
                seconds=_seconds(time),
                eliminations=_number(elims, "eliminations"),
                winner=winner,
            )
        )
    return MatchResult(entrants=entrants)


def pull_rumble(page: str, *, fetch: Callable[[str], str] = http_get) -> RumbleResults:
    if not PAGE_RE.match(page):
        raise PullError(f"not a Royal Rumble page: {page!r}")
    text = fetch(page)
    return RumbleResults(
        page=page,
        mens=parse_match(text, "Men's"),
        womens=parse_match(text, "Women's"),
    )


def save(results: RumbleResults, path: Path) -> bool:
    """Write the file. Returns False when nothing changed."""
    new = json.dumps(results.model_dump(), indent=1, ensure_ascii=False) + "\n"
    if path.exists() and path.read_text(encoding="utf-8") == new:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(new)
    os.replace(tmp, path)
    return True


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(__doc__)
        return 2
    try:
        results = pull_rumble(argv[1])
    except (PullError, ValidationError, httpx.HTTPError) as err:
        print(f"skipped, nothing saved: {err}")
        return 0
    print("saved" if save(results, Path(argv[2])) else "no change")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
