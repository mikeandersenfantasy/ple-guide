"""Play through the Royal Rumble card on a phone-size and a desktop-size screen. Run: python tools/play_rumble.py"""
from __future__ import annotations

import functools
import http.server
import json
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main() -> int:
    top = Path(tempfile.mkdtemp())
    (top / "ple-guide").symlink_to(ROOT, target_is_directory=True)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(top)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    host = f"http://127.0.0.1:{srv.server_address[1]}/ple-guide/"
    ev = {"lockAt": "", "announced": {"mens": ["Cody Rhodes", "Roman Reigns", "Gunther"], "womens": []},
          "suggest": {"mens": ["John Cena", "Johnny Gargano", "Randy Orton"], "womens": []}}
    old = {"mens": {"slots": ["Roman Reigns"] + [""] * 29, "winner": "Roman Reigns", "final4": ["", ""], "minutes": 62}, "womens": {"slots": [""] * 30}}
    done, errs = [], []

    def ok(cond, what):
        assert cond, what
        done.append(what)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 375, "height": 812}, has_touch=True)
        p = ctx.new_page()
        p.on("pageerror", lambda err: errs.append(str(err)))
        p.route("**/event.json", lambda r: r.fulfill(json=ev))
        slot = lambda i: p.locator(f'.g-slot[data-i="{i}"]')
        p.goto(host + "rumble/")
        p.evaluate("o => localStorage.setItem('rc:rr2027:draft', JSON.stringify(o))", old)
        p.reload(wait_until="networkidle")
        ok("Roman Reigns" in slot(0).inner_text() and "is-ann" in slot(0).get_attribute("class"), "old saved card carried over; announced look")
        ok(p.evaluate("localStorage.getItem('rc:rr2027:draft') !== null"), "old saved card left in place")
        p.click('.g-chip[data-name="Cody Rhodes"]')
        ok("Cody Rhodes" in slot(1).inner_text() and p.locator(".g-chip").count() == 1, "tap an announced name: placed once, removed from the list")
        slot(4).locator(".g-slot-main").click()
        ok(p.locator("#g-sheet").is_visible(), "tap a spot: name sheet opens")
        p.fill("#g-q", "joh")
        ok(p.locator("#g-opts [data-pick]").count() == 3, "search filters names (2 suggested + use what you typed)")
        p.click('#g-opts [data-pick="John Cena"]')
        ok("John Cena" in slot(4).inner_text() and "is-custom" in slot(4).get_attribute("class"), "picked name lands in spot 5; surprise look")
        slot(5).locator(".g-slot-main").click(); p.fill("#g-q", "Some Legend"); p.press("#g-q", "Enter")
        ok("Some Legend" in slot(5).inner_text(), "typed surprise name lands in spot 6")
        slot(6).locator(".g-slot-main").click(); p.fill("#g-q", "john cena")
        ok("swap" in p.locator("#g-opts").inner_text(), "a name already on the card is offered as a swap, not a copy")
        p.locator("#g-opts [data-pick]").first.click()
        ok("John Cena" in slot(6).inner_text() and "Open" in slot(4).inner_text() and p.locator(".g-slot.is-dup").count() == 0, "swap moved the name; no duplicate")
        p.click('[data-act="down"][data-i="6"]')
        ok("John Cena" in slot(7).inner_text(), "down arrow moves a name")
        p.click('[data-act="clear"][data-i="5"]')
        ok("is-empty" in slot(5).get_attribute("class"), "clear empties a spot; empty look")
        ok("Men's 3/30" in p.locator("#g-bar").inner_text().replace("\n", " "), "bottom bar shows progress: " + p.locator("#g-bar").inner_text().replace("\n", " "))
        p.click('#g-bar [data-act="autofill-bar"]')
        ok("Gunther" in p.locator(".g-slots").inner_text() and p.locator(".g-chip").count() == 0, "auto-fill places the remaining announced name")
        p.click("#g-tab-bonus")
        p.select_option("#g-f-bonus-mens-runnerup", "John Cena")
        ok(p.input_value("#g-f-bonus-mens-winner") == "Roman Reigns" and "2 of 16" in p.locator("#g-tab-bonus").inner_text(), "bonus picks: old winner carried over, new pick counted")
        ok(p.input_value("#g-f-bonus-mens-minutes") == "62", "tiebreaker carried over")
        p.reload(wait_until="networkidle")
        p.click("#g-tab-bonus")
        ok(p.input_value("#g-f-bonus-mens-runnerup") == "John Cena", "card still there after reload")
        # sticky parts do not overlap
        p.click("#g-tab-mens"); p.evaluate("window.scrollTo(0, 900)"); p.wait_for_timeout(200)
        r = p.evaluate("() => { const h = document.querySelector('.site-head').getBoundingClientRect(), t = document.querySelector('.g-tabs').getBoundingClientRect(), b = document.querySelector('#g-bar').getBoundingClientRect(); return [h.bottom, t.top, t.bottom, b.top, innerHeight, b.bottom]; }")
        ok(r[1] >= r[0] and r[2] < r[3] and abs(r[5] - r[4]) < 1, f"header, tabs and bottom bar do not overlap {r}")
        p.evaluate("window.scrollTo(0, document.body.scrollHeight)"); p.wait_for_timeout(200)
        r = p.evaluate("() => [document.querySelector('.footer .fine').getBoundingClientRect().bottom, document.querySelector('#g-bar').getBoundingClientRect().top]")
        ok(r[0] <= r[1], f"bottom bar does not cover the end of the page {r}")
        # share code round trip
        p.click('#g-bar [data-act="save"]')
        code = p.input_value("#g-code")
        ok(code.startswith("PLE1.") and "saved on this device" in p.locator("#g-save-body").inner_text(), "save sheet shows a share code")
        p.keyboard.press("Escape")
        p2 = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
        p2.on("pageerror", lambda err: errs.append(str(err)))
        p2.route("**/event.json", lambda r: r.fulfill(json=ev))
        p2.goto(host + "rumble/", wait_until="networkidle")
        p2.click('#g-bar [data-act="save"]'); p2.fill("#g-in", code); p2.click("#g-load")
        ok("Roman Reigns" in p2.locator('.g-slot[data-i="0"]').inner_text() and "John Cena" in p2.locator('.g-slot[data-i="7"]').inner_text(), "share code loads the same card on another device")
        p2.drag_and_drop('.g-slot[data-i="7"]', '.g-slot[data-i="10"]')
        ok("John Cena" in p2.locator('.g-slot[data-i="10"]').inner_text(), "desktop drag and drop moves a name")
        p2.evaluate("() => { const c = JSON.parse(localStorage.getItem('ple:card:rr2027')); c.picks.mens.slots[20] = 'Roman Reigns'; localStorage.setItem('ple:card:rr2027', JSON.stringify(c)); }")
        p2.reload(wait_until="networkidle")
        ok(p2.locator(".g-slot.is-dup").count() == 1 and "twice" in p2.locator(".g-slot.is-dup").inner_text(), "a duplicate that sneaks in gets the warning look")
        p2.click('#g-bar [data-act="save"]')
        ok("twice" in p2.locator(".g-problems").inner_text(), "save sheet lists the duplicate")
        # results and lock
        res = json.loads((ROOT / "tests/rumble/results-2026.json").read_text())
        ev["lockAt"] = "2026-01-01T00:00:00Z"
        p.route("**/results.json", lambda r: r.fulfill(json=res))
        p.reload(wait_until="networkidle")
        ok("Cards are locked" in p.locator("#ple-game").inner_text() and "+" in slot(0).inner_text() and "Your score" in p.locator("#g-bar").inner_text(), "locked card shows points from the results file")
        p.goto(host + "leaderboard/", wait_until="networkidle")
        ok("Roman Reigns won" in p.locator("#ple-board").inner_text() and "Your card" in p.locator("#ple-board").inner_text(), "leaderboard page scores the card on this device")
        # home page: menu drawer, rules sheet, countdown; preview page
        p.goto(host, wait_until="networkidle")
        first = p.locator('[data-cd="s"]').inner_text(); p.wait_for_timeout(1200)
        ok(p.locator('[data-cd="s"]').inner_text() != first, "countdown ticks")
        p.click(".nav-toggle"); p.wait_for_timeout(700)  # let the slide finish before measuring
        box = p.locator("#site-nav a").first.bounding_box()
        ok(p.locator("#site-nav").is_visible() and 0 <= box["x"] and box["x"] + box["width"] <= 375, "phone menu opens inside the screen")
        p.keyboard.press("Escape")
        p.click('[data-dialog="rules-wrestlemania"]')
        ok(p.locator("#rules-wrestlemania").is_visible() and "may change" in p.locator("#rules-wrestlemania").inner_text(), "preview rules sheet opens")
        p.goto(host + "summerslam/", wait_until="networkidle")
        ok(p.locator("#ple-game .g-match").count() == 2 and p.locator("#ple-game select:not([disabled])").count() == 0 and p.locator("#g-bar").count() == 0, "preview page shows the widgets, switched off")
        ok(not errs, "no script errors " + str(errs))
        b.close()
    print(len(done), "play checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
