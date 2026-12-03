"""Check every built page at desktop and phone size. Run: python tools/check_site.py
Needs: pip install playwright && playwright install chromium. Set AXE=path/to/axe.min.js for the accessibility pass."""
from __future__ import annotations

import functools
import http.server
import json
import os
import sys
import tempfile
import threading
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = "/ple-guide/"
PAGES = ["", "rumble/", "leaderboard/", "how-it-works/", "elimination-chamber/", "wrestlemania/", "money-in-the-bank/", "summerslam/", "survivor-series/", "legal/", "404.html"]
SIZES = {"desktop": (1440, 900), "phone": (375, 812)}
SHOTS = os.environ.get("SHOTS")


def serve() -> str:
    top = Path(tempfile.mkdtemp())
    (top / "ple-guide").symlink_to(ROOT, target_is_directory=True)
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):  # keep the output to results only
            pass

    handler = functools.partial(Quiet, directory=str(top))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{srv.server_address[1]}"


def main() -> int:
    host, bad, seen = serve(), [], set()
    axe = os.environ.get("AXE")
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for size, (w, h) in SIZES.items():
            ctx = browser.new_context(viewport={"width": w, "height": h})
            for path in PAGES:
                page, errors = ctx.new_page(), []
                page.on("console", lambda m, errors=errors: errors.append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda err, errors=errors: errors.append(str(err)))
                page.on("requestfailed", lambda r, errors=errors: errors.append("failed " + r.url))
                page.goto(host + BASE + path, wait_until="networkidle")
                tag = f"{size} /{path}"
                if errors:
                    bad.append(f"{tag}: {errors[:3]}")
                info = page.evaluate("""() => ({
                  over: document.documentElement.scrollWidth - window.innerWidth,
                  h1: document.querySelectorAll('h1').length, title: document.title,
                  desc: (document.querySelector('meta[name=description]') || {}).content || '',
                  canon: !!document.querySelector('link[rel=canonical]'),
                  ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => { try { return JSON.parse(s.textContent)['@type']; } catch (e) { return 'BROKEN'; } }),
                  links: [...document.querySelectorAll('a[href], link[href], script[src]')].map(a => a.href || a.src),
                  dash: /[\\u2013\\u2014]/.test(document.body.innerText) })""")
                if info["over"] > 0:
                    bad.append(f"{tag}: content is {info['over']}px wider than the screen")
                if info["h1"] != 1 or not info["title"] or not info["desc"] or not info["canon"]:
                    bad.append(f"{tag}: needs one h1, a title, a description and a canonical link")
                if "BROKEN" in info["ld"] or (path != "404.html" and not info["ld"]):
                    bad.append(f"{tag}: schema missing or broken")
                if info["dash"]:
                    bad.append(f"{tag}: long dash in the copy")
                seen.update(u.split("#")[0] for u in info["links"] if u.startswith(host))
                if axe:
                    page.add_script_tag(path=axe)
                    for v in page.evaluate("async () => (await axe.run()).violations.map(v => v.id + ': ' + v.nodes.length + ' (' + v.nodes[0].target.join(' ') + ')')"):
                        bad.append(f"{tag}: accessibility {v}")
                if SHOTS and path in ("", "rumble/", "how-it-works/"):
                    page.evaluate("document.querySelectorAll('.reveal').forEach(el => el.classList.add('in'))")
                    page.screenshot(path=f"{SHOTS}/{size}-{path.strip('/') or 'home'}.png", full_page=True)
                page.close()
            ctx.close()
        browser.close()
    for url in sorted(seen):
        try:
            urllib.request.urlopen(url, timeout=10).close()
        except Exception as err:  # noqa: BLE001
            bad.append(f"dead link {url.replace(host, '')}: {err}")
    print(f"{len(PAGES)} pages x {len(SIZES)} sizes, {len(seen)} links checked")
    for line in bad:
        print("FAIL", line)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
