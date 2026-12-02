import json
import re
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parents[1] / "tools"))

from rumble_pull import PullError, pull_rumble, save  # noqa: E402

PAGE = "Royal_Rumble_(2026)"
OLD = (HERE / "wiki-fixture.txt").read_text(encoding="utf-8")
MEN = OLD[OLD.index("===Men's Royal Rumble"):]
WOMEN = (HERE / "women-2026.txt").read_text(encoding="utf-8")
GOOD = "==Results==\n" + WOMEN + "\n" + MEN


def pull(text):
    return pull_rumble(PAGE, fetch=lambda _page: text)


def test_real_2026_tables():
    r = pull(GOOD)
    men = {e.draw: e for e in r.mens.entrants}
    women = {e.draw: e for e in r.womens.entrants}
    assert [e.name for e in r.mens.entrants if e.winner] == ["Roman Reigns"]
    assert [e.name for e in r.womens.entrants if e.winner] == ["Liv Morgan"]
    assert men[2].name == "Bron Breakker" and men[2].order == 1 and men[2].seconds == 10
    assert men[30].name == "Gunther" and men[30].order == 29
    assert men[30].eliminated_by == ["Roman Reigns"]
    assert women[13].name == "Nattie" and women[1].seconds == 59 * 60 + 49
    assert women[15].eliminations == 5 and women[14].order is None
    for m in (r.mens, r.womens):
        assert sum(e.eliminations for e in m.entrants) >= 29


def drop_row(text, draw):
    return re.sub(rf"\|-[^\n]*\n\|[^\n]*\{{\{{sort\|{draw:02d}\|{draw}\}}\}}[^\n]*\n", "", text, count=1)


BAD = {
    "under 30 rows": drop_row(GOOD, 5),
    "same draw twice": GOOD.replace("{{sort|03|3}}||[[Kiana James]]", "{{sort|02|2}}||[[Kiana James]]"),
    "no winner": GOOD.replace("'''Winner'''||43:50", "Rhea Ripley||43:50").replace("'''{{sort|30|—}}'''", "30"),
    "two winners": GOOD.replace("||29||Liv Morgan||12:48", "||{{sort|30|—}}||Winner||12:48"),
    "same name twice": GOOD.replace("[[Alexa Bliss]]", "[[Charlotte Flair]]"),
    "time missing": GOOD.replace("||13:29||0", "||TBD||0"),
    "order not a number": GOOD.replace("SmackDown||5||Charlotte Flair", "SmackDown||?||Charlotte Flair"),
    "women's table gone": "==Results==\n" + MEN,
    "empty page": "",
}


@pytest.mark.parametrize("name", BAD)
def test_bad_tables_are_refused(name):
    assert BAD[name] != GOOD
    with pytest.raises(ValueError):
        pull(BAD[name])


def test_wrong_page_is_refused():
    with pytest.raises(PullError):
        pull_rumble("Main_Page", fetch=lambda _p: GOOD)


def test_save_twice_changes_nothing(tmp_path):
    out = tmp_path / "rr" / "results.json"
    r = pull(GOOD)
    assert save(r, out) is True
    first = out.read_bytes()
    assert save(r, out) is False
    assert out.read_bytes() == first
    data = json.loads(first)
    assert len(data["mens"]["entrants"]) == 30 and len(data["womens"]["entrants"]) == 30
    assert list(tmp_path.joinpath("rr").iterdir()) == [out]
