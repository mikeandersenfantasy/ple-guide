"""Build every page of the site. Run from the site folder: python tools/build_site.py
Edit the copy and page list here, not in the generated HTML files."""
from __future__ import annotations

import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = {
    "name": "WWE PLE Guide",
    "url": "https://mikeandersenfantasy.github.io/ple-guide/",
    "base": "/ple-guide/",
    "repo": "https://github.com/mikeandersenfantasy/ple-guide",
}
RUMBLE = {
    "name": "Royal Rumble 2027",
    "date": "2027-02-06",
    "date_text": "Saturday, February 6, 2027",
    "venue": "State Farm Stadium",
    "city": "Glendale, Arizona",
}
# Games that are not open yet: (folder, name, icon)
SOON = [
    ("elimination-chamber", "Elimination Chamber", "cube"),
    ("wrestlemania", "WrestleMania", "star"),
    ("money-in-the-bank", "Money in the Bank", "briefcase"),
    ("summerslam", "SummerSlam", "sun"),
    ("survivor-series", "Survivor Series", "shield-chevron"),
]
NAV = [("rumble/", "Royal Rumble"), ("#games", "Games"), ("leaderboard/", "Leaderboard"), ("how-it-works/", "How it works")]
ICONS = json.loads((ROOT / "tools" / "icons.json").read_text())
e = html.escape


def icon(name: str) -> str:
    paths = "".join(f'<path d="{d}"/>' for d in ICONS[name])
    return f'<svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">{paths}</svg>'


LOGO = ('<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#f2b84b"/>'
        '<path d="M6 16.5l1.2-7 3.3 3.2L12 7.5l1.5 5.2 3.3-3.2 1.2 7z" fill="#131209"/></svg>')


def ld(data: dict) -> str:
    return '<script type="application/ld+json">' + json.dumps(data, separators=(",", ":")) + "</script>"


def crumbs(path: str, title: str) -> str:
    return ld({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE["url"]},
        {"@type": "ListItem", "position": 2, "name": title, "item": SITE["url"] + path}]})


def page(path: str, title: str, desc: str, body: str, *, current: str = "", head: str = "", scripts: str = "", absolute: bool = False) -> None:
    """path is '' for the home page or 'folder/' for the rest."""
    r = SITE["base"] if absolute else ("../" if path else "")
    home = r or "./"

    def href(target: str) -> str:
        return (home + target) if target.startswith("#") else r + target

    def links(cls: str) -> str:
        out = []
        for target, label in NAV:
            cur = ' aria-current="page"' if target == current else ""
            out.append(f'<a class="{cls}" href="{href(target)}"{cur}>{label}</a>')
        return "".join(out)

    full = f"{title} | {SITE['name']}" if path else title
    url = SITE["url"] + path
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
<meta name="theme-color" content="#000000">
<link rel="icon" href="{r}favicon.svg" type="image/svg+xml">
<link rel="manifest" href="{r}site.webmanifest">
<link rel="preload" href="{r}assets/fonts/geist.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{r}assets/site.css">
{head}<script>document.documentElement.className = "js";</script>
</head>
<body>
<a class="skip button-sm" href="#main">Skip to content</a>
<header>
  <nav class="nav" aria-label="Main">
    <a class="brand heading-6" href="{home}" aria-label="{SITE['name']} home">{LOGO}<span>PLE Guide</span></a>
    <div class="nav-links">{links('title-4')}</div>
    <a class="btn button-sm" href="{r}rumble/">Fill in your card</a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="menu" aria-label="Open menu"><span></span><span></span></button>
  </nav>
  <div class="menu" id="menu">{links('heading-4')}<a class="heading-4" href="{r}legal/">Legal</a></div>
</header>
<main id="main">
{body}
</main>
<footer class="footer">
  <div class="wrap">
    <div class="footer-grid">
      <a class="brand heading-6" href="{home}">{LOGO}<span>PLE Guide</span></a>
      <nav aria-label="Footer">
        <a class="body-6" href="{r}rumble/">Royal Rumble</a>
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
    out = ROOT / path / "index.html" if path != "404" else ROOT / "404.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(doc, encoding="utf-8", newline="\n")


def hero_art() -> str:
    crowd = "".join(f'<rect x="{x}" y="{250 + (i * 7) % 21}" width="34" height="60" rx="17"/>' for i, x in enumerate(range(-6, 1200, 41)))
    stars = "".join(f'<circle class="twinkle {c}" cx="{x}" cy="{y}" r="{rad}"/>' for x, y, rad, c in [
        (90, 70, 3, ""), (210, 130, 2, "b"), (330, 54, 2, "c"), (880, 60, 3, "b"), (1010, 120, 2, ""), (1120, 72, 2, "c"), (450, 110, 2, "c"), (760, 130, 2, "")])
    ropes = "".join(f'<path d="M352 {y}H848" stroke="{col}" stroke-width="5" stroke-linecap="round"/>' for y, col in [(292, "#f2b84b"), (316, "#d9d9d9"), (340, "#f2b84b")])
    posts = "".join(f'<rect x="{x}" y="272" width="16" height="112" rx="5" fill="#3a3a3a"/><rect x="{x - 3}" y="284" width="22" height="64" rx="6" fill="#f2b84b"/>' for x in (336, 848))
    tiles = "".join(
        f'<g class="float {c}"><rect x="{x}" y="{y}" width="72" height="72" rx="14" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>'
        f'<text x="{x + 36}" y="{y + 47}" text-anchor="middle" font-family="Geist, system-ui, sans-serif" font-size="30" font-weight="600" fill="{ink}">{n}</text></g>'
        for x, y, n, c, fill, stroke, sw, ink in [
            (96, 150, "1", "", "#272727", "#3a3a3a", 1.5, "#a3a3a3"), (204, 196, "2", "b", "#272727", "#3a3a3a", 1.5, "#a3a3a3"),
            (952, 196, "29", "c", "#272727", "#3a3a3a", 1.5, "#a3a3a3"), (1040, 144, "30", "b", "#f2b84b", "#f2b84b", 3, "#131209")])
    return f"""<div class="hero-art"><svg viewBox="0 0 1200 460" role="img" aria-label="Spotlights sweep over a wrestling ring while entry numbers 1, 2, 29 and 30 float beside it">
  <rect width="1200" height="460" fill="#131209"/>
  <g fill="#f2b84b">{stars}</g>
  <g fill="#1f1f1f">{crowd}</g>
  <rect y="300" width="1200" height="160" fill="#181818"/>
  <rect y="296" width="1200" height="4" fill="#272727"/>
  <polygon class="beam" points="600,40 380,460 620,460" fill="#f2b84b" opacity="0.14"/>
  <polygon class="beam two" points="600,40 600,460 800,460" fill="#ffffff" opacity="0.06"/>
  <rect x="0" y="20" width="1200" height="10" fill="#272727"/>
  <rect x="570" y="20" width="60" height="34" rx="6" fill="#313131"/>
  <circle cx="600" cy="50" r="10" fill="#f2b84b"/>
  {posts}{ropes}
  <rect x="316" y="372" width="568" height="18" rx="4" fill="#3a3a3a"/>
  <rect x="330" y="390" width="540" height="70" fill="#1f1f1f"/>
  <rect x="330" y="390" width="540" height="6" fill="#272727"/>
  {tiles}
</svg></div>"""


CHECK = icon("check-circle")
ARROW = icon("arrow-right")


def game_cards(r: str) -> str:
    cards = [f"""<a class="card reveal" href="{r}rumble/">
        <div class="card-top"><span class="icon-tile">{icon('crown')}</span><span class="pill live caption-3">Open now</span></div>
        <h3 class="heading-6">Royal Rumble</h3>
        <p class="body-6 muted">Call the entry order for both 30 person matches, then make your bonus picks. {RUMBLE['date_text']}.</p>
      </a>"""]
    for slug, name, ic in SOON:
        cards.append(f"""<a class="card off reveal" href="{r}{slug}/">
        <div class="card-top"><span class="icon-tile">{icon(ic)}</span><span class="pill caption-3">In the works</span></div>
        <h3 class="heading-6">{name}</h3>
        <p class="body-6 muted">A picks game for this show is being built.</p>
      </a>""")
    return "\n      ".join(cards)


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
]


def table(rows: list[tuple[str, str]], first: str) -> str:
    body = "".join(f"<tr><td>{e(a)}</td><td class=\"num\">{e(b)}</td></tr>" for a, b in rows)
    return f'<div class="table-wrap"><table class="points body-6"><thead><tr><th scope="col">{first}</th><th scope="col">Points</th></tr></thead><tbody>{body}</tbody></table></div>'


def build() -> None:
    date_line = f"{RUMBLE['date_text']} · {RUMBLE['venue']}, {RUMBLE['city']}"

    # Home
    page("", f"{SITE['name']}: free picks games for WWE's biggest shows",
         "Free prediction games for WWE premium live events. Fill in a Royal Rumble scorecard for the men's and women's matches and see how you stack up.",
         f"""
<section class="hero">
  <div class="wrap">
    <div class="hero-copy">
      <p class="caption-3 accent hero-date"><span>{RUMBLE['name']}</span><span class="pill caption-3" data-days-to="{RUMBLE['date']}">{RUMBLE['date_text']}</span></p>
      <h1 class="heading-1 hero-title">Thirty entrants. One ring.<br>Call it before the bell.</h1>
      <p class="body-3 hero-sub">Free picks games for WWE's biggest shows. Start with the Royal Rumble: place all 30 entrants for the men's and women's matches, make your bonus picks, and see who in your group called it best.</p>
      <div class="hero-actions">
        <a class="btn big button-lg" href="rumble/">Fill in your card {ARROW}</a>
        <a class="btn ghost big button-lg" href="how-it-works/">How scoring works</a>
      </div>
      <ul class="hero-proof caption-1">
        <li>{CHECK}Free to play, no prizes</li>
        <li>{CHECK}Men's and women's matches</li>
        <li>{CHECK}Picks stay hidden until the bell</li>
      </ul>
    </div>
    {hero_art()}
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
      <p class="body-3 muted">One game per show. The Royal Rumble is open now and the rest are on the way.</p>
    </div>
    <div class="grid three">
      {game_cards('')}
    </div>
  </div>
</section>

<section class="section" id="how">
  <div class="wrap">
    <div class="section-head reveal">
      <h2 class="heading-2">How the Rumble game works</h2>
    </div>
    <div class="grid three">
      <div class="card reveal"><span class="icon-tile">{icon('list-numbers')}</span><h3 class="heading-6"><span class="step-num">1.</span> Place 30 names</h3><p class="body-6 muted">Put every announced entrant on your card, then fill the open spots with your surprise picks.</p></div>
      <div class="card reveal"><span class="icon-tile">{icon('trophy')}</span><h3 class="heading-6"><span class="step-num">2.</span> Make your bonus picks</h3><p class="body-6 muted">Winner, runner up, final four, most eliminations, longest and shortest time, and first one out.</p></div>
      <div class="card reveal"><span class="icon-tile">{icon('cloud-arrow-down')}</span><h3 class="heading-6"><span class="step-num">3.</span> Results come in</h3><p class="body-6 muted">After the show the results are pulled in and every card is scored the same way.</p></div>
    </div>
  </div>
</section>

<section class="section">
  <div class="wrap">
    <div class="cta-band reveal">
      <h2 class="heading-3">Your card takes a few minutes.</h2>
      <p class="body-3 muted">{date_line}.</p>
      <a class="btn big button-lg" href="rumble/">Fill in your card {ARROW}</a>
    </div>
  </div>
</section>
""", head=ld({"@context": "https://schema.org", "@type": "WebSite", "name": SITE["name"], "url": SITE["url"]}) + "\n")

    # Royal Rumble scorecard
    event_ld = ld({"@context": "https://schema.org", "@type": "Event", "name": "WWE " + RUMBLE["name"], "startDate": RUMBLE["date"],
                   "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
                   "location": {"@type": "Place", "name": RUMBLE["venue"], "address": {"@type": "PostalAddress", "addressLocality": "Glendale", "addressRegion": "AZ", "addressCountry": "US"}}})
    page("rumble/", f"{RUMBLE['name']} scorecard",
         "Fill in your Royal Rumble 2027 scorecard: entry order, surprise entrants and bonus picks for the men's and women's matches.",
         f"""
<div class="wrap">
  <div class="page-head">
    <p class="caption-3 accent hero-date"><span>Royal Rumble game</span><span class="pill caption-3" data-days-to="{RUMBLE['date']}">{RUMBLE['date_text']}</span></p>
    <h1 class="heading-2">{RUMBLE['name']} scorecard</h1>
    <p class="body-3 muted">{date_line}. Place 30 names for each match, make your bonus picks, and change your card as often as you like until the bell.</p>
    <div class="hero-actions"><a class="btn ghost button-sm" href="../how-it-works/">How scoring works</a><a class="btn ghost button-sm" href="../leaderboard/">Leaderboard</a></div>
  </div>
  <div class="narrow" id="rc-card"><p class="note body-6">Loading the scorecard. If nothing shows up, turn on JavaScript and reload.</p></div>
</div>
""", current="rumble/", head='<link rel="stylesheet" href="../assets/rumble.css">\n' + event_ld + "\n" + crumbs("rumble/", "Royal Rumble") + "\n",
         scripts="""<script>window.RUMBLE_EVENT = { eventKey: 'rr2027', name: 'Royal Rumble 2027', size: 30, eventUrl: '../data/rr-2027/event.json', resultsUrl: '../data/rr-2027/results.json' };</script>
<script src="../assets/picks-store.js" defer></script>
<script src="../assets/rumble-scoring.js" defer></script>
<script src="../assets/rumble-card.js" defer></script>
""")

    # Leaderboard
    page("leaderboard/", "Leaderboard", "Royal Rumble 2027 leaderboard. Picks stay hidden until cards lock, then every card is scored from the results.",
         f"""
<div class="wrap">
  <div class="page-head">
    <p class="caption-3 accent">{RUMBLE['name']}</p>
    <h1 class="heading-2">Leaderboard</h1>
    <p class="body-3 muted">One board for everyone. Picks stay hidden until cards lock. After the show, every card is scored from the results.</p>
  </div>
  <div class="narrow stack">
    <div class="rc-card"><div id="rc-board"><p class="rc-hint">Loading the leaderboard.</p></div></div>
    <p class="note body-6">Season standings across every show will be added as more games open.</p>
    <div><a class="btn button-md" href="../rumble/">Fill in your card {ARROW}</a></div>
  </div>
</div>
""", current="leaderboard/", head='<link rel="stylesheet" href="../assets/rumble.css">\n' + crumbs("leaderboard/", "Leaderboard") + "\n",
         scripts="""<script>window.RUMBLE_EVENT = { eventKey: 'rr2027', name: 'Royal Rumble 2027', size: 30, eventUrl: '../data/rr-2027/event.json', resultsUrl: '../data/rr-2027/results.json' };</script>
<script src="../assets/picks-store.js" defer></script>
<script src="../assets/rumble-scoring.js" defer></script>
<script src="../assets/rumble-card.js" defer></script>
""")

    # How it works
    faq_html = "".join(f'<details><summary class="title-3">{e(q)}</summary><p class="a body-6">{e(a)}</p></details>' for q, a in FAQ)
    faq_ld = ld({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in FAQ]})
    page("how-it-works/", "How it works", "How the Royal Rumble scorecard game is played and scored: entry order points, bonus picks, locks and ties.",
         f"""
<div class="wrap">
  <div class="page-head">
    <p class="caption-3 accent">Royal Rumble game</p>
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
<div class="wrap"><div class="cta-band reveal"><h2 class="heading-3">Ready to call it?</h2><a class="btn big button-lg" href="../rumble/">Fill in your card {ARROW}</a></div></div>
""", current="how-it-works/", head=faq_ld + "\n" + crumbs("how-it-works/", "How it works") + "\n")

    # Games that are not open yet
    for slug, name, ic in SOON:
        page(f"{slug}/", f"{name} picks game", f"A free {name} picks game is being built. The Royal Rumble game is open now.",
             f"""
<div class="wrap">
  <div class="page-head">
    <p class="caption-3 accent">In the works</p>
    <h1 class="heading-2">{name} picks game</h1>
    <p class="body-3 muted">A picks game for {name} is being built. It will open here before the show.</p>
  </div>
  <div class="empty narrow">
    <span class="icon-tile">{icon(ic)}</span>
    <p class="body-3">The Royal Rumble game is open now.</p>
    <a class="btn button-md" href="../rumble/">Fill in your card {ARROW}</a>
  </div>
</div>
""", head=crumbs(f"{slug}/", name) + "\n")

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
""", head=crumbs("legal/", "Legal") + "\n")

    # 404, with old links sent to their new pages
    page("404", "Page not found", "That page is not here.",
         f"""
<div class="wrap">
  <div class="page-head"><h1 class="heading-2">That page is not here.</h1><p class="body-3 muted">It may have moved when the site was rebuilt.</p></div>
  <div class="hero-actions"><a class="btn button-md" href="{SITE['base']}">Go to the home page</a><a class="btn ghost button-md" href="{SITE['base']}rumble/">Royal Rumble scorecard</a></div>
</div>
""", head=f"""<meta name="robots" content="noindex">
<script>(function () {{
  var base = "{SITE['base']}", p = location.pathname.replace(base, "");
  var to = /^events\\/royal-rumble/.test(p) ? "rumble/" : /^picks\\/leaderboard/.test(p) ? "leaderboard/" : /^picks/.test(p) ? "rumble/" : /^(events|matches|wrestlers|wrestlemania-42-guide)/.test(p) ? "" : null;
  if (to !== null) location.replace(base + to);
}})();</script>
""", absolute=True)

    # Small files
    (ROOT / "favicon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#f2b84b"/><path d="M6 16.5l1.2-7 3.3 3.2L12 7.5l1.5 5.2 3.3-3.2 1.2 7z" fill="#131209"/></svg>\n', newline="\n")
    (ROOT / "site.webmanifest").write_text(json.dumps({"name": SITE["name"], "short_name": "PLE Guide", "start_url": SITE["base"], "display": "standalone",
                                                      "background_color": "#000000", "theme_color": "#000000",
                                                      "icons": [{"src": "favicon.svg", "sizes": "any", "type": "image/svg+xml"}]}, indent=1) + "\n", newline="\n")
    paths = ["", "rumble/", "leaderboard/", "how-it-works/"] + [s + "/" for s, _, _ in SOON] + ["legal/"]
    urls = "".join(f"<url><loc>{SITE['url']}{p}</loc></url>" for p in paths)
    (ROOT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n', newline="\n")
    (ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE['url']}sitemap.xml\n", newline="\n")
    print(f"built {len(paths) + 1} pages")


if __name__ == "__main__":
    build()
