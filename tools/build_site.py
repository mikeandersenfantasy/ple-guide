"""Build every page of the site. Run from the site folder: python tools/build_site.py
Shows live in data/events/*.json. Add a file there and build again to add a show.
Edit copy here, not in the generated HTML files."""
from __future__ import annotations

import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = {"name": "WWE PLE Guide", "url": "https://mikeandersenfantasy.github.io/ple-guide/", "base": "/ple-guide/",
        "repo": "https://github.com/mikeandersenfantasy/ple-guide"}
EVENTS = sorted((json.loads(p.read_text(encoding="utf-8")) for p in (ROOT / "data" / "events").glob("*.json")), key=lambda x: x["order"])
OPEN = next(x for x in EVENTS if x["status"] == "open")
NAV = [(OPEN["slug"] + "/", OPEN["name"]), ("#games", "Games"), ("leaderboard/", "Leaderboard"), ("how-it-works/", "How it works")]
ICONS = json.loads((ROOT / "tools" / "icons.json").read_text())
e = html.escape


def icon(name: str) -> str:
    paths = "".join(f'<path d="{d}"/>' for d in ICONS[name])
    return f'<svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">{paths}</svg>'


LOGO = ('<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#f59e0b"/>'
        '<path d="M6 16.5l1.2-7 3.3 3.2L12 7.5l1.5 5.2 3.3-3.2 1.2 7z" fill="#131209"/></svg>')
ARROW = icon("arrow-right")
ENGINE_ICONS = {k: icon(k) for k in ("x", "caret-up", "caret-down", "magnifying-glass", "target", "shuffle")}


def ld(data: dict) -> str:
    return '<script type="application/ld+json">' + json.dumps(data, separators=(",", ":")) + "</script>\n"


def crumbs(path: str, title: str) -> str:
    return ld({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE["url"]},
        {"@type": "ListItem", "position": 2, "name": title, "item": SITE["url"] + path}]})


def countdown(ev: dict) -> str:
    cells = "".join(f'<li><b data-cd="{k}">00</b><span>{label}</span></li>' for k, label in (("d", "Days"), ("h", "Hours"), ("m", "Mins"), ("s", "Secs")))
    return (f'<div class="countdown" data-countdown="{ev["date"]}T00:00:00" data-countdown-label="Show day in" role="timer" aria-label="Countdown to {e(ev["edition"])}">'
            f'<p class="caption-3 muted" data-cd-label>Show day in</p><ol class="num">{cells}</ol></div>')


def page(path: str, title: str, desc: str, body: str, *, current: str = "", head: str = "", scripts: str = "", theme: str = "", absolute: bool = False) -> None:
    """path is '' for the home page, 'folder/' for the rest, or '404'."""
    r = SITE["base"] if absolute else ("../" if path else "")
    home = r or "./"
    items = "".join(
        f'<li><a class="title-4" href="{(home + t) if t.startswith("#") else r + t}"{" aria-current=\"page\"" if t == current else ""}>{label}</a></li>'
        for t, label in NAV)
    full = f"{title} | {SITE['name']}" if path else title
    url = SITE["url"] + ("" if path == "404" else path)
    doc = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(full)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="{SITE['name']}">
<meta property="og:title" content="{e(full)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE['url']}assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#090a0f">
<link rel="icon" href="{r}favicon.svg" type="image/svg+xml">
<link rel="manifest" href="{r}site.webmanifest">
<link rel="preload" href="{r}assets/fonts/geist.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{r}assets/fonts/display.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{r}assets/site.css">
{head}<script>document.documentElement.className = "js";</script>
</head>
<body data-ple="{theme or OPEN['id']}">
<a class="skip button-sm" href="#main">Skip to content</a>
<header class="site-head">
  <div class="wrap">
    <a class="brand" href="{home}" aria-label="{SITE['name']} home">{LOGO}<span>PLE Guide</span></a>
    <nav class="site-nav" id="site-nav" aria-label="Main"><ul>{items}</ul></nav>
    <a class="btn button-sm cta" href="{r}{OPEN['slug']}/">Fill in your card</a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="Open menu">{icon('list')}</button>
  </div>
</header>
<div class="scrim"></div>
<main id="main">
{body}
</main>
<footer class="footer">
  <div class="wrap">
    <div class="footer-grid">
      <a class="brand" href="{home}">{LOGO}<span>PLE Guide</span></a>
      <nav aria-label="Footer">
        <a class="body-6" href="{r}{OPEN['slug']}/">{OPEN['name']}</a>
        <a class="body-6" href="{r}leaderboard/">Leaderboard</a>
        <a class="body-6" href="{r}how-it-works/">How it works</a>
        <a class="body-6" href="{r}legal/">Legal</a>
      </nav>
    </div>
    <p class="fine caption-2">Unofficial fan project. Not affiliated with WWE. Free to play, no prizes. &copy; <span data-year>2026</span> {SITE['name']}.</p>
  </div>
</footer>
<script src="{r}assets/site.js" defer></script>
{scripts}</body>
</html>
"""
    out = ROOT / "404.html" if path == "404" else ROOT / path / "index.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(doc, encoding="utf-8", newline="\n")


def engine(ev: dict) -> str:
    cfg = {k: ev[k] for k in ("id", "key", "name", "status", "sections") if k in ev}
    cfg.update({k: ev[k] for k in ("scoring", "eventUrl", "resultsUrl") if k in ev})
    cfg["root"] = "../"
    return (f"<script>window.PLE_EVENT = {json.dumps(cfg, separators=(',', ':'))};window.PLE_ICONS = {json.dumps(ENGINE_ICONS, separators=(',', ':'))};</script>\n"
            + ('<script src="../assets/rumble-scoring.js" defer></script>\n' if ev.get("scoring") == "rumble" else "")
            + '<script src="../assets/engine.js" defer></script>\n')


def game_card(ev: dict) -> str:
    live = ev["status"] == "open"
    pill = ('<span class="pill live caption-3"><span class="dot"></span>Open now</span>' if live else '<span class="pill caption-3">Upcoming</span>')
    if live:
        action = f'<a class="btn button-sm" href="{ev["slug"]}/">Fill in your card {ARROW}</a>'
        extra = ""
    else:
        did = "rules-" + ev["id"]
        rules = "".join(f"<li>{e(x)}</li>" for x in ev.get("rules", []))
        action = f'<button class="btn ghost button-sm" type="button" data-dialog="{did}">Preview rules</button>'
        extra = f"""<dialog class="sheet" id="{did}" aria-labelledby="{did}-t">
          <div class="sheet-head"><h3 class="heading-6" id="{did}-t">{e(ev['name'])}: planned rules</h3><button type="button" class="icon-btn" data-close aria-label="Close">{icon('x')}</button></div>
          <div class="sheet-body"><p class="format body-3">{e(ev['format'])}</p><ul class="rules body-6">{rules}</ul><p class="note body-6">{e(ev.get('note', ''))}</p><div><a class="btn button-sm" href="{ev['slug']}/">See the full preview {ARROW}</a></div></div>
        </dialog>"""
    return f"""<article class="card game reveal" data-ple="{ev['id']}">
        <div class="card-top"><span class="icon-tile">{icon(ev['icon'])}</span>{pill}</div>
        <h3 class="heading-5">{e(ev['name'])}</h3>
        <p class="format body-5">{e(ev['format'])}</p>
        <p class="body-6 muted">{e(ev['blurb'])}</p>
        {action}{extra}
      </article>"""


POINTS_ORDER = [("Direct hit: right wrestler, right entry number", "10"), ("Surprise entrant shows up, wrong number", "5"),
                ("Announced entrant shows up, wrong number", "2"), ("Close call: wrong number but within 2 spots", "+3"),
                ("Wrestler is not in the match", "0")]
POINTS_BONUS = [("Winner", "20"), ("Runner up (last one eliminated)", "10"), ("Final four, 2 picks", "5 each"), ("Most eliminations", "10"),
                ("Iron Man (longest time in the match)", "10"), ("Santino (shortest time in the match)", "10"), ("First one out", "10")]
FAQ = [
    ("Is it free?", "Yes. It is free to play and there are no prizes. It is a game between friends."),
    ("When do cards lock?", "When the first entrant's music hits. You can change your card as often as you like before then."),
    ("Can other players see my picks?", "No. Everyone's picks stay hidden until cards lock, so nobody can copy."),
    ("Where do the results come from?", "After the show, the entry and elimination tables are pulled from the event's Wikipedia page. They are only used once both tables are complete: 30 entrants and one winner in each."),
    ("What counts as a surprise entrant?", "Anyone who was not on the announced list when cards locked."),
    ("What happens on a tie?", "Ties on points go to whoever guessed closest to the real match lengths."),
    ("How do I move my card to another phone or computer?", "Open Save card, copy your share code, and load that code on the other device."),
]


def badges(rows: list[tuple[str, str]]) -> str:
    return '<div class="badges">' + "".join(f'<span class="badge">{e(a)}<b>{e(b)}</b></span>' for a, b in rows) + "</div>"


def table(rows: list[tuple[str, str]], first: str) -> str:
    body = "".join(f"<tr><td>{e(a)}</td><td class=\"num\">{e(b)}</td></tr>" for a, b in rows)
    return f'<div class="table-wrap"><table class="points body-6"><thead><tr><th scope="col">{first}</th><th scope="col">Points</th></tr></thead><tbody>{body}</tbody></table></div>'


def build() -> None:
    rr = OPEN
    date_line = f"{rr['dateText']} · {rr['venue']}, {rr['city']}"
    eyebrow = f'<p class="eyebrow caption-3"><span class="dot"></span>{e(rr["eyebrow"])}</p>'

    # Home
    preview = "".join(
        f'<li><span class="n">{n}</span><span class="who"><span class="body-5">{who}</span><span class="caption-2 muted">{sub}</span></span><span class="pill {cls} caption-3">{pill}</span></li>'
        for n, who, sub, cls, pill in [
            (1, "Your opener", "Entry spot 1", "live", "Announced"), (2, "Your second pick", "Entry spot 2", "gold", "Surprise pick")])
    preview += '<li class="gap" aria-hidden="true">···</li>'
    preview += "".join(
        f'<li><span class="n">{n}</span><span class="who"><span class="body-5">{who}</span><span class="caption-2 muted">{sub}</span></span><span class="pill {cls} caption-3">{pill}</span></li>'
        for n, who, sub, cls, pill in [
            (29, "Your late surprise", "Entry spot 29", "gold", "Surprise pick"), (30, "Your closer", "Entry spot 30", "", "Locked")])
    page("", f"{SITE['name']}: free picks games for WWE's biggest shows",
         "Free prediction games for WWE premium live events. Fill in a Royal Rumble scorecard for the men's and women's matches and see how you stack up.",
         f"""
<section class="hero">
  <div class="wrap">
    <div class="hero-copy">
      {eyebrow}
      <h1 class="heading-1 hero-title">Thirty entrants. One ring.<br>Call it before the bell.</h1>
      <p class="body-3 hero-sub">Free picks games for WWE's biggest shows. Start with the Royal Rumble: place all 30 entrants for the men's and women's matches, make your bonus picks, and see who in your group called it best.</p>
      <div class="hero-actions">
        <a class="btn big button-lg" href="{rr['slug']}/">Fill in your card {ARROW}</a>
        <a class="btn ghost big button-lg" href="#how">How scoring works</a>
      </div>
      {countdown(rr)}
    </div>
    <div class="preview" role="img" aria-label="A sample scorecard showing entry spots 1, 2, 29 and 30">
      <div class="preview-head"><span class="caption-3 accent">Live card preview</span><span class="pill caption-3 num">4 of 30 placed</span></div>
      <ol class="stack" style="gap:12px">{preview}</ol>
    </div>
  </div>
</section>

<section class="tagline">
  <div class="wrap">
    <p class="heading-2" data-tagline>Anyone can pick a winner. Calling who walks out at number 30 is the real game.</p>
  </div>
</section>

<section class="section" id="games">
  <div class="wrap">
    <div class="section-head reveal">
      <h2 class="heading-2">The games</h2>
      <p class="body-3 muted">One game per show. The Royal Rumble is open now. The rest show their planned format.</p>
    </div>
    <div class="grid three">
      {''.join(game_card(x) for x in EVENTS)}
    </div>
  </div>
</section>

<section class="section" id="how">
  <div class="wrap">
    <div class="section-head reveal">
      <h2 class="heading-2">How the Rumble game works</h2>
      <p class="body-3 muted">Three steps, and every point value is right here.</p>
    </div>
    <div class="grid three">
      <div class="card reveal"><span class="step-num">01</span><h3 class="heading-6">Place 30 names</h3><p class="body-6 muted">Put every announced entrant on your card, then fill the open spots with your surprise picks.</p>{badges([("Exact entry hit", "+10"), ("Within 2 spots", "+3"), ("Surprise shows up", "+5"), ("Announced shows up", "+2")])}</div>
      <div class="card reveal"><span class="step-num">02</span><h3 class="heading-6">Make your bonus picks</h3><p class="body-6 muted">Seven kinds of picks for each match, chosen from the names on your card.</p>{badges([("Winner", "+20"), ("Runner up", "+10"), ("Final four", "+5 each"), ("Most eliminations", "+10"), ("Iron Man", "+10"), ("Santino", "+10"), ("First out", "+10")])}</div>
      <div class="card reveal"><span class="step-num">03</span><h3 class="heading-6">Results come in</h3><p class="body-6 muted">After the show the results are pulled in and every card is scored the same way.</p>{badges([("Tiebreaker", "Match length")])}</div>
    </div>
  </div>
</section>

<section class="section">
  <div class="wrap">
    <div class="cta-band reveal">
      <h2 class="heading-3">Your card takes a few minutes.</h2>
      <p class="body-3 muted">{date_line}.</p>
      <a class="btn big button-lg" href="{rr['slug']}/">Fill in your card {ARROW}</a>
    </div>
  </div>
</section>
""", head=ld({"@context": "https://schema.org", "@type": "WebSite", "name": SITE["name"], "url": SITE["url"]}))

    # The open game
    event_ld = ld({"@context": "https://schema.org", "@type": "Event", "name": "WWE " + rr["edition"], "startDate": rr["date"],
                   "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
                   "location": {"@type": "Place", "name": rr["venue"], "address": {"@type": "PostalAddress", "addressLocality": "Glendale", "addressRegion": "AZ", "addressCountry": "US"}}})
    page(rr["slug"] + "/", f"{rr['edition']} scorecard",
         "Fill in your Royal Rumble 2027 scorecard: entry order, surprise entrants and bonus picks for the men's and women's matches.",
         f"""
<div class="wrap">
  <div class="page-head">
    {eyebrow}
    <h1 class="heading-2">{rr['edition']} scorecard</h1>
    <p class="body-3 muted">{date_line}. Place 30 names for each match, make your bonus picks, and change your card as often as you like until the bell.</p>
    {countdown(rr)}
    <div class="hero-actions"><a class="btn ghost button-sm" href="../how-it-works/">How scoring works</a><a class="btn ghost button-sm" href="../leaderboard/">Leaderboard</a></div>
  </div>
  <div class="g-wrap" id="ple-game"><p class="note body-6">Loading the scorecard. If nothing shows up, turn on JavaScript and reload.</p></div>
</div>
""", current=rr["slug"] + "/", theme=rr["id"], head='<link rel="stylesheet" href="../assets/game.css">\n' + event_ld + crumbs(rr["slug"] + "/", rr["name"]), scripts=engine(rr))

    # Leaderboard
    page("leaderboard/", "Leaderboard", "Royal Rumble 2027 leaderboard. Picks stay hidden until cards lock, then every card is scored from the results.",
         f"""
<div class="wrap">
  <div class="page-head">
    <p class="eyebrow caption-3">{rr['edition']}</p>
    <h1 class="heading-2">Leaderboard</h1>
    <p class="body-3 muted">One board for everyone. Picks stay hidden until cards lock. After the show, every card is scored from the results.</p>
  </div>
  <div class="narrow stack">
    <div class="g-card" id="ple-board"><p class="g-hint">Loading the leaderboard.</p></div>
    <p class="note body-6">Season standings across every show will be added as more games open.</p>
    <div><a class="btn button-md" href="../{rr['slug']}/">Fill in your card {ARROW}</a></div>
  </div>
</div>
""", current="leaderboard/", head='<link rel="stylesheet" href="../assets/game.css">\n' + crumbs("leaderboard/", "Leaderboard"), scripts=engine(rr))

    # How it works
    faq_html = "".join(f'<details><summary class="title-3">{e(q)}</summary><p class="a body-6">{e(a)}</p></details>' for q, a in FAQ)
    faq_ld = ld({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in FAQ]})
    page("how-it-works/", "How it works", "How the Royal Rumble scorecard game is played and scored: entry order points, bonus picks, locks and ties.",
         f"""
<div class="wrap">
  <div class="page-head">
    <p class="eyebrow caption-3">Royal Rumble game</p>
    <h1 class="heading-2">How it works</h1>
    <p class="body-3 muted">Two matches, 30 spots each. You score for the entry order you call and for your bonus picks.</p>
  </div>
  <div class="grid two">
    <div class="card reveal"><h2 class="heading-5">Entry order</h2><p class="body-6 muted">Place 30 names in the order you think they enter. Every announced entrant has to go on your card, each name once. Fill the rest with surprise picks.</p>{table(POINTS_ORDER, 'Result')}</div>
    <div class="card reveal"><h2 class="heading-5">Bonus picks</h2><p class="body-6 muted">If your winner or runner up pick reaches the final four but misses, it still earns 5. Ties for a record all count.</p>{table(POINTS_BONUS, 'Pick')}</div>
  </div>
</div>
<section class="section">
  <div class="wrap">
    <div class="section-head reveal"><h2 class="heading-3">Questions</h2></div>
    <div class="faq reveal">{faq_html}</div>
  </div>
</section>
<div class="wrap"><div class="cta-band reveal"><h2 class="heading-3">Ready to call it?</h2><a class="btn big button-lg" href="../{rr['slug']}/">Fill in your card {ARROW}</a></div></div>
""", current="how-it-works/", head=faq_ld + crumbs("how-it-works/", "How it works"))

    # Shows that are not open yet: a rules preview built from the same widgets
    for ev in EVENTS:
        if ev["status"] == "open":
            continue
        rules = "".join(f"<li>{e(x)}</li>" for x in ev.get("rules", []))
        page(ev["slug"] + "/", f"{ev['name']} picks game", f"Preview of the planned {ev['name']} picks game: {ev['format']}.",
             f"""
<div class="wrap">
  <div class="page-head">
    <p class="eyebrow caption-3">Upcoming · Date to be announced</p>
    <h1 class="heading-2">{e(ev['name'])} picks game</h1>
    <p class="format body-3">{e(ev['format'])}</p>
    <p class="body-3 muted">{e(ev['blurb'])}</p>
  </div>
  <div class="narrow stack">
    <div class="card"><h2 class="heading-5">Planned rules</h2><ul class="rules body-6">{rules}</ul><p class="note body-6">{e(ev.get('note', ''))}</p></div>
    <h2 class="heading-5">What the card will look like</h2>
    <div class="g-wrap" id="ple-game"></div>
    <div class="cta-band"><h2 class="heading-3">The Royal Rumble game is open now.</h2><a class="btn button-md" href="../{rr['slug']}/">Fill in your card {ARROW}</a></div>
  </div>
</div>
""", theme=ev["id"], head='<link rel="stylesheet" href="../assets/game.css">\n' + crumbs(ev["slug"] + "/", ev["name"]), scripts=engine(ev))

    # Legal
    page("legal/", "Legal", "Fan project notice, privacy and contact details for WWE PLE Guide.",
         f"""
<div class="wrap">
  <div class="page-head"><h1 class="heading-2">Legal</h1><p class="body-3 muted">The short version: this is a free fan project.</p></div>
  <div class="prose body-3">
    <h2 class="heading-5">Fan project</h2>
    <p>{SITE['name']} is an unofficial fan project. It is not affiliated with, endorsed by or sponsored by WWE. WWE, Royal Rumble, WrestleMania and other names belong to their owners and are used here only to describe the shows.</p>
    <h2 class="heading-5">Free to play</h2>
    <p>The games are free. There is nothing to buy and there are no prizes.</p>
    <h2 class="heading-5">Privacy</h2>
    <p>Your scorecard is kept in your own browser on your device. This site does not use ads, analytics or tracking cookies.</p>
    <h2 class="heading-5">Contact and removal requests</h2>
    <p>To ask a question or request that something be removed, <a class="accent" href="{SITE['repo']}/issues">open an issue on the project's GitHub page</a>. Removal requests from rights holders will be acted on.</p>
  </div>
</div>
""", head=crumbs("legal/", "Legal"))

    # 404, with old links sent to their new pages
    page("404", "Page not found", "That page is not here.",
         f"""
<div class="wrap">
  <div class="page-head"><h1 class="heading-2">That page is not here.</h1><p class="body-3 muted">It may have moved when the site was rebuilt.</p>
  <div class="hero-actions"><a class="btn button-md" href="{SITE['base']}">Go to the home page</a><a class="btn ghost button-md" href="{SITE['base']}{rr['slug']}/">{rr['name']} scorecard</a></div></div>
</div>
""", head=f"""<meta name="robots" content="noindex">
<script>(function () {{
  var base = "{SITE['base']}", p = location.pathname.replace(base, "");
  var to = /^events\\/royal-rumble/.test(p) ? "rumble/" : /^picks\\/leaderboard/.test(p) ? "leaderboard/" : /^picks/.test(p) ? "rumble/" : /^(events|matches|wrestlers|wrestlemania-42-guide)/.test(p) ? "" : null;
  if (to !== null) location.replace(base + to);
}})();</script>
""", absolute=True)

    # Small files
    (ROOT / "favicon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#f59e0b"/><path d="M6 16.5l1.2-7 3.3 3.2L12 7.5l1.5 5.2 3.3-3.2 1.2 7z" fill="#131209"/></svg>\n', newline="\n")
    (ROOT / "site.webmanifest").write_text(json.dumps({"name": SITE["name"], "short_name": "PLE Guide", "start_url": SITE["base"], "display": "standalone",
                                                      "background_color": "#090a0f", "theme_color": "#090a0f",
                                                      "icons": [{"src": "favicon.svg", "sizes": "any", "type": "image/svg+xml"}]}, indent=1) + "\n", newline="\n")
    paths = [""] + [x["slug"] + "/" for x in EVENTS] + ["leaderboard/", "how-it-works/", "legal/"]
    urls = "".join(f"<url><loc>{SITE['url']}{p}</loc></url>" for p in paths)
    (ROOT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n', newline="\n")
    (ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE['url']}sitemap.xml\n", newline="\n")
    print(f"built {len(paths) + 1} pages from {len(EVENTS)} show files")


if __name__ == "__main__":
    build()
