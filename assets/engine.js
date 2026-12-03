/* PLE game engine. One shell and three widgets, driven by the show's settings (window.PLE_EVENT):
   - ordered: a numbered list of spots to fill with names (Rumble entry order, Chamber entry order)
   - matches: pick a winner per match, with optional confidence points and method
   - props:   a grid of bonus questions
   Card state is one shape for every show: { v: 2, event, updated, picks: { <sectionId>: { slots: [] } | { answers: {} } } } */
(function () {
  'use strict';
  var EV = window.PLE_EVENT;
  if (!EV) return;
  var S = window.RumbleScoring || null, IC = window.PLE_ICONS || {};
  var SECS = EV.sections || [], PREVIEW = EV.status !== 'open', ROOT = EV.root || '';
  var KEY = 'ple:card:' + EV.key, OLD = 'rc:' + EV.key + ':draft';
  var st = { tab: SECS.length ? SECS[0].id : null, card: null, rt: { announced: {}, suggest: {}, matches: {}, lockAt: '' }, results: {}, loaded: false, msg: null, sheet: null, focus: null };

  // ── helpers ──────────────────────────────────────────────────
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return S ? S.norm(s) : String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function same(a, b) { return norm(a) === norm(b); }
  function has(list, n) { var k = norm(n); return (list || []).some(function (x) { return norm(x) === k; }); }
  function tidy(n) { return String(n == null ? '' : n).replace(/\s+/g, ' ').trim().slice(0, 40); }
  function sec(id) { return SECS.filter(function (s) { return s.id === id; })[0]; }
  function ofType(t) { return SECS.filter(function (s) { return s.type === t; }); }
  function groups(s) { return s.groups && s.groups.length ? s.groups : [{ id: '', label: s.label }]; }
  function akey(g, q) { return (g.id ? g.id + '.' : '') + q.id; }
  function mix(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function setMsg(kind, text) { st.msg = text ? { kind: kind, text: text } : null; }

  // ── card state ───────────────────────────────────────────────
  function blank() {
    var p = {};
    SECS.forEach(function (s) {
      if (s.type === 'ordered') { var a = []; for (var i = 0; i < s.size; i++) a.push(''); p[s.id] = { slots: a }; }
      else p[s.id] = { answers: {} };
    });
    return { v: 2, event: EV.key, updated: '', picks: p };
  }
  function fix(c) {
    var b = blank();
    if (!c || typeof c !== 'object' || !c.picks) return b;
    SECS.forEach(function (s) {
      var src = c.picks[s.id] || {};
      if (s.type === 'ordered') (src.slots || []).slice(0, s.size).forEach(function (n, i) { b.picks[s.id].slots[i] = tidy(n); });
      else if (src.answers && typeof src.answers === 'object') Object.keys(src.answers).slice(0, 200).forEach(function (k) {
        var v = src.answers[k];
        if (typeof v === 'number' && isFinite(v)) b.picks[s.id].answers[k] = v;
        else if (typeof v === 'string' && v) b.picks[s.id].answers[k] = tidy(v);
        else if (v && typeof v === 'object') b.picks[s.id].answers[k] = { pick: tidy(v.pick), confidence: +v.confidence || '', method: tidy(v.method) };
      });
    });
    if (c.updated) b.updated = String(c.updated).slice(0, 40);
    return b;
  }
  // Cards saved before the engine existed: { mens: { slots, winner, final4: [a, b], minutes, ... }, womens: { ... } }
  function migrate(old) {
    var c = blank(), bonus = ofType('props')[0];
    ofType('ordered').forEach(function (s) {
      var m = old && old[s.id];
      if (!m) return;
      (m.slots || []).slice(0, s.size).forEach(function (n, i) { c.picks[s.id].slots[i] = tidy(n); });
      if (!bonus) return;
      var a = c.picks[bonus.id].answers;
      ['winner', 'runnerup', 'elims', 'longest', 'shortest', 'firstout'].forEach(function (k) { if (m[k]) a[s.id + '.' + k] = tidy(m[k]); });
      if (m.final4 && m.final4[0]) a[s.id + '.final4a'] = tidy(m.final4[0]);
      if (m.final4 && m.final4[1]) a[s.id + '.final4b'] = tidy(m.final4[1]);
      if (m.minutes !== '' && m.minutes != null && isFinite(+m.minutes)) a[s.id + '.minutes'] = +m.minutes;
    });
    return c;
  }
  function saveCard() {
    if (PREVIEW) return;
    st.card.updated = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(st.card)); } catch (e) { /* the card just is not kept */ }
  }
  function loadCard() {
    if (PREVIEW) return blank();
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return fix(JSON.parse(raw));
      var old = localStorage.getItem(OLD);
      if (old) { st.card = migrate(JSON.parse(old)); saveCard(); return st.card; }
    } catch (e) { /* start fresh */ }
    return blank();
  }
  function exportCode() {
    var json = JSON.stringify({ e: EV.key, p: st.card.picks });
    return 'PLE1.' + btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function importCode(code) {
    code = String(code || '').trim();
    if (code.indexOf('PLE1.') !== 0) return 'That does not look like a share code.';
    try {
      var b = code.slice(5).replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      var o = JSON.parse(decodeURIComponent(escape(atob(b))));
      if (o.e !== EV.key) return 'That code is for a different show.';
      st.card = fix({ picks: o.p }); saveCard();
      return '';
    } catch (e) { return 'That code could not be read.'; }
  }

  // ── show details that can change (announced names, lock time, results) ──
  function slotsOf(id) { return st.card.picks[id].slots; }
  function answers(id) { return st.card.picks[id].answers; }
  function announced(id) { return ((st.rt.announced || {})[id] || []).filter(Boolean); }
  function lockTime() { var t = st.rt.lockAt ? new Date(st.rt.lockAt).getTime() : NaN; return isNaN(t) ? null : t; }
  function locked() { var t = lockTime(); return t !== null && Date.now() >= t; }
  function known(id) {
    var out = [], add = function (n) { n = tidy(n); if (n && !has(out, n)) out.push(n); };
    announced(id).forEach(add);
    ((st.rt.suggest || {})[id] || []).forEach(add);
    ((st.results[id] || {}).order || []).forEach(add);
    return out;
  }
  function canonical(id, typed) {
    var t = tidy(typed), list = known(id).concat(slotsOf(id).filter(Boolean));
    for (var i = 0; i < list.length; i++) if (same(list[i], t)) return list[i];
    return t;
  }
  function loadRuntime(done) {
    var get = function (url) { return url && window.fetch ? fetch(ROOT + url, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }) : Promise.resolve(null); };
    Promise.all([get(EV.eventUrl), get(EV.resultsUrl)]).then(function (r) {
      var ev = r[0], res = r[1];
      if (ev) st.rt = { announced: ev.announced || {}, suggest: ev.suggest || {}, matches: ev.matches || {}, lockAt: ev.lockAt || '' };
      if (res && S && S.fromPull) ofType('ordered').forEach(function (s) { if (res[s.id] && res[s.id].entrants) st.results[s.id] = S.fromPull(res[s.id]); });
      if (st.rt.lockAt) [].forEach.call(document.querySelectorAll('[data-countdown]'), function (el) { el.setAttribute('data-countdown', st.rt.lockAt); el.setAttribute('data-countdown-label', 'Cards lock in'); });
      st.loaded = true;
      if (done) done();
    });
  }

  // ── changes to the card ──────────────────────────────────────
  function changed(id) {
    // A bonus answer can only be a name that is still on the card.
    ofType('props').forEach(function (s) {
      groups(s).forEach(function (g) {
        if (g.optionsFrom !== id) return;
        s.questions.forEach(function (q) { var k = akey(g, q), v = answers(s.id)[k]; if (q.type !== 'number' && v && !has(slotsOf(id), v)) delete answers(s.id)[k]; });
      });
    });
    saveCard();
  }
  function assign(id, i, name) {
    var sl = slotsOf(id), at = -1;
    sl.forEach(function (n, j) { if (j !== i && n && same(n, name)) at = j; });
    if (at >= 0) sl[at] = sl[i];
    sl[i] = name; changed(id);
  }
  function swap(id, i, j) { var sl = slotsOf(id); if (j < 0 || j >= sl.length || i === j) return; var t = sl[i]; sl[i] = sl[j]; sl[j] = t; changed(id); }
  function placeNext(id, name) {
    var sl = slotsOf(id);
    if (has(sl, name)) return;
    var i = sl.indexOf('');
    if (i < 0) { setMsg('bad', 'Every spot is filled. Clear a spot first.'); return; }
    sl[i] = name; setMsg(null); changed(id);
  }
  function leftToPlace(id) { return announced(id).filter(function (n) { return !has(slotsOf(id), n); }); }
  function autofill(id) {
    var sl = slotsOf(id), names = mix(leftToPlace(id)), open = [];
    sl.forEach(function (n, i) { if (!n) open.push(i); });
    mix(open);
    names.forEach(function (n, k) { if (k < open.length) sl[open[k]] = n; });
    changed(id);
  }
  function shuffle(id) {
    var sl = slotsOf(id), at = [], names = [];
    sl.forEach(function (n, i) { if (n) { at.push(i); names.push(n); } });
    mix(names).forEach(function (n, k) { sl[at[k]] = n; });
    changed(id);
  }
  function problems(id) {
    var out = [], seen = {}, s = sec(id);
    slotsOf(id).forEach(function (n, i) { if (!n) return; var k = norm(n); if (seen[k]) out.push(n + ' is on the card twice (#' + seen[k] + ' and #' + (i + 1) + ')'); else seen[k] = i + 1; });
    var miss = leftToPlace(id);
    if (miss.length) out.push(s.label + ': ' + miss.length + ' announced ' + (miss.length === 1 ? 'name is' : 'names are') + ' not placed yet');
    return out;
  }
  function matchesOf(s) { return ((st.rt.matches || {})[s.id] || s.matches || []); }
  function count(s) {
    if (s.type === 'ordered') return [slotsOf(s.id).filter(Boolean).length, s.size];
    var a = answers(s.id), done = 0, tot = 0;
    if (s.type === 'props') groups(s).forEach(function (g) { s.questions.forEach(function (q) { if (q.type === 'number') return; tot++; if (a[akey(g, q)]) done++; }); });
    else matchesOf(s).forEach(function (m) { tot++; if (a[m.id] && a[m.id].pick) done++; });
    return [done, tot];
  }

  // ── scoring (the Rumble rules; other shows add their own here) ──
  function legacy(g) {
    var b = ofType('props')[0], a = b ? answers(b.id) : {}, p = function (k) { return a[g + '.' + k] || ''; };
    return { slots: slotsOf(g), winner: p('winner'), runnerup: p('runnerup'), final4: [p('final4a'), p('final4b')], elims: p('elims'), longest: p('longest'), shortest: p('shortest'), firstout: p('firstout'), minutes: a[g + '.minutes'] == null ? '' : a[g + '.minutes'] };
  }
  function score(g) { return EV.scoring === 'rumble' && S ? S.scoreMatch(legacy(g), st.results[g] || {}, announced(g)) : null; }
  function derived(g) { return S ? S.derive(st.results[g] || {}) : { complete: false }; }
  function totalScore() { var t = 0; ofType('ordered').forEach(function (s) { var sc = score(s.id); if (sc) t += sc.total; }); return t; }

  // ── widgets ──────────────────────────────────────────────────
  function ico(n) { return IC[n] || ''; }
  function orderedWidget(s, off) {
    var id = s.id, sl = slotsOf(id), ann = announced(id), left = leftToPlace(id), seen = {}, h = '', lines = null;
    if (off && !PREVIEW) { lines = {}; var sc = score(id); if (sc) sc.lines.forEach(function (l) { if (l.slot) lines[l.slot] = l; }); }
    if (!off) {
      h += '<div class="g-card"><h2>Announced entrants</h2>';
      if (!ann.length) h += '<p class="g-hint">Nobody is announced for this match yet. Names show up here as they are confirmed. Tap any spot below to type a name.</p>';
      else if (!left.length) h += '<p class="g-hint">All ' + ann.length + ' announced entrants are on your card.</p>';
      else {
        h += '<p class="g-hint">Tap a name to drop it in the next open spot. Each name goes on your card once. ' + left.length + ' left to place.</p><div class="g-chips">';
        left.forEach(function (n) { h += '<button type="button" class="g-chip" draggable="true" data-act="place" data-name="' + esc(n) + '">' + esc(n) + '</button>'; });
        h += '</div>';
      }
      var filled = sl.filter(Boolean).length;
      h += '<div class="g-row"><button type="button" class="g-btn" data-act="autofill"' + (left.length ? '' : ' disabled') + '>' + ico('target') + 'Auto-fill remaining</button><button type="button" class="g-btn" data-act="shuffle"' + (filled > 1 ? '' : ' disabled') + '>' + ico('shuffle') + 'Shuffle my order</button><button type="button" class="g-btn is-danger" data-act="clearall"' + (filled ? '' : ' disabled') + '>Clear this match</button></div></div>';
    }
    h += '<div class="g-card"><h2>' + (PREVIEW ? esc(s.label) : 'Your entry order') + '</h2>';
    if (!off) h += '<p class="g-hint">Tap a spot to pick or type a name. Use the arrows to move a name. On a computer you can also drag a name onto another spot.</p>';
    h += '<ol class="g-slots">';
    sl.forEach(function (n, i) {
      var k = norm(n), dup = n && seen[k]; if (n) seen[k] = 1;
      var isAnn = n && has(ann, n), l = lines && lines[i + 1];
      var cls = !n ? 'is-empty' : dup ? 'is-dup' : isAnn ? 'is-ann' : 'is-custom';
      var tag = l ? (l.pts ? '+' + l.pts : l.why) : !n ? '' : dup ? 'On card twice' : isAnn ? 'Announced' : 'Surprise';
      h += '<li class="g-slot ' + cls + '" data-i="' + i + '"' + (n && !off ? ' draggable="true"' : '') + '>';
      h += '<button type="button" class="g-slot-main" data-act="open" data-i="' + i + '"' + (off ? ' disabled' : '') + '><span class="g-num"><span class="sr">Spot </span>' + (i + 1) + '</span><span class="g-name">' + (n ? esc(n) : 'Open') + '</span>' + (tag ? '<span class="g-tag' + (l && l.pts ? ' is-pts' : '') + '">' + esc(tag) + '</span>' : '') + '</button>';
      if (n && !off) h += '<span class="g-ctl"><button type="button" data-act="up" data-i="' + i + '" aria-label="Move ' + esc(n) + ' up"' + (i ? '' : ' disabled') + '>' + ico('caret-up') + '</button><button type="button" data-act="down" data-i="' + i + '" aria-label="Move ' + esc(n) + ' down"' + (i < sl.length - 1 ? '' : ' disabled') + '>' + ico('caret-down') + '</button><button type="button" data-act="clear" data-i="' + i + '" aria-label="Clear ' + esc(n) + '">' + ico('x') + '</button></span>';
      h += '</li>';
    });
    return h + '</ol></div>';
  }
  function propsWidget(s, off) {
    var a = answers(s.id), h = '';
    groups(s).forEach(function (g) {
      var from = g.optionsFrom, names = from ? slotsOf(from).filter(Boolean).slice().sort(function (x, y) { return x.localeCompare(y); }) : null;
      h += '<div class="g-card"><h2>' + esc(g.label || s.label) + '</h2>';
      if (off && !PREVIEW && from) {
        var sc = score(from);
        h += '<div class="g-lines">';
        if (sc) sc.lines.forEach(function (l) { if (l.bonus) h += '<div><span>' + esc(l.bonus) + ': ' + esc(l.name) + ' <span class="g-hint">' + esc(l.why) + '</span></span><span class="pts' + (l.pts ? '' : ' zero') + '">' + (l.pts ? '+' + l.pts : '0') + '</span></div>'; });
        return void (h += '</div></div>');
      }
      if (from && !off) h += '<p class="g-hint">' + (names.length ? 'Pick from the names on your card.' : 'Add names to your ' + esc(sec(from).label) + ' order first. Your picks come from that list.') + '</p>';
      h += '<div class="g-fields">';
      s.questions.forEach(function (q) {
        var k = akey(g, q), v = a[k] == null ? '' : a[k], fid = 'g-f-' + s.id + '-' + k.replace(/\W/g, '-');
        var lab = '<label for="' + fid + '"><span>' + esc(q.label) + '</span>' + (q.points ? '<b>+' + esc(q.points) + '</b>' : '') + '</label>';
        var opts = names || q.options;
        if (q.type === 'number') h += '<div class="g-field">' + lab + '<input class="g-input" id="' + fid + '" data-k="' + esc(k) + '" data-num="1" type="number" min="1" max="240" inputmode="numeric" value="' + esc(v) + '" placeholder="' + esc(q.placeholder || '') + '"' + (off ? ' disabled' : '') + '></div>';
        else if (opts) {
          h += '<div class="g-field">' + lab + '<select class="g-select' + (v ? ' is-set' : '') + '" id="' + fid + '" data-k="' + esc(k) + '"' + (off ? ' disabled' : '') + '><option value="">Choose</option>';
          opts.forEach(function (n) { h += '<option' + (same(n, v) ? ' selected' : '') + '>' + esc(n) + '</option>'; });
          h += '</select></div>';
        } else h += '<div class="g-field">' + lab + '<input class="g-input" id="' + fid + '" data-k="' + esc(k) + '" maxlength="40" value="' + esc(v) + '" placeholder="Type your pick"' + (off ? ' disabled' : '') + '></div>';
      });
      h += '</div></div>';
    });
    return h;
  }
  function matchWidget(s, off) {
    var a = answers(s.id), list = matchesOf(s), h = '<div class="g-card"><h2>' + esc(s.label) + '</h2>';
    if (!list.length && PREVIEW) list = [{ id: 'sample', title: 'Sample match', sides: ['Side A', 'Side B'] }];
    if (!list.length) return h + '<p class="g-msg">Matches show up here when the card is announced.</p></div>';
    list.forEach(function (m) {
      var cur = a[m.id] || {}, fid = 'g-m-' + s.id + '-' + String(m.id).replace(/\W/g, '-');
      h += '<div class="g-match"><div class="lab"><span>' + esc(m.title) + '</span>' + (s.points ? '<b class="accent">+' + esc(s.points) + '</b>' : '') + '</div><div class="g-sides" role="group" aria-label="' + esc(m.title) + '">';
      (m.sides || []).forEach(function (side) { h += '<button type="button" data-act="side" data-m="' + esc(m.id) + '" data-side="' + esc(side) + '" aria-pressed="' + same(cur.pick, side) + '"' + (off ? ' disabled' : '') + '>' + esc(side) + '</button>'; });
      h += '</div>';
      if (s.confidence || s.methods) {
        h += '<div class="g-fields">';
        if (s.confidence) { h += '<div class="g-field"><label for="' + fid + '-c"><span>Confidence points</span></label><select class="g-select" id="' + fid + '-c" data-m="' + esc(m.id) + '" data-part="confidence"' + (off ? ' disabled' : '') + '><option value="">Choose</option>'; for (var c = 1; c <= s.confidence; c++) h += '<option' + (+cur.confidence === c ? ' selected' : '') + '>' + c + '</option>'; h += '</select></div>'; }
        if (s.methods) { h += '<div class="g-field"><label for="' + fid + '-w"><span>How it ends</span></label><select class="g-select" id="' + fid + '-w" data-m="' + esc(m.id) + '" data-part="method"' + (off ? ' disabled' : '') + '><option value="">Choose</option>'; s.methods.forEach(function (w) { h += '<option' + (cur.method === w ? ' selected' : '') + '>' + esc(w) + '</option>'; }); h += '</select></div>'; }
        h += '</div>';
      }
      h += '</div>';
    });
    return h + '</div>';
  }
  function widget(s, off) { return s.type === 'ordered' ? orderedWidget(s, off) : s.type === 'props' ? propsWidget(s, off) : matchWidget(s, off); }

  // ── the shell: tabs, panel, bottom bar ───────────────────────
  function tabsHtml() {
    return SECS.map(function (s) { var c = count(s); return '<button type="button" role="tab" id="g-tab-' + s.id + '" aria-controls="g-panel" aria-selected="' + (st.tab === s.id) + '" data-act="tab" data-tab="' + s.id + '">' + esc(s.label) + '<small>' + c[0] + ' of ' + c[1] + '</small></button>'; }).join('');
  }
  function renderBar() {
    var bar = $('g-bar');
    if (!bar) return;
    var isLocked = locked(), parts = SECS.map(function (s) { var c = count(s); return esc(s.short || s.label) + ' <b>' + c[0] + '/' + c[1] + '</b>'; }).join(' · ');
    var canFill = ofType('ordered').some(function (s) { return leftToPlace(s.id).length; });
    bar.innerHTML = '<div class="wrap"><p class="g-progress">' + (isLocked ? 'Cards are locked · Your score <b>' + totalScore() + '</b>' : parts) + '</p>' + (isLocked ? '' : '<div class="g-row"><button type="button" class="g-btn" data-act="autofill-bar"' + (canFill ? '' : ' disabled') + '>Auto-fill<span class="wide">&nbsp;remaining</span></button><button type="button" class="g-btn is-main" data-act="save">Save card</button></div>') + '</div>';
  }
  function render() {
    var host = $('ple-game');
    if (host) {
      var h = '', isLocked = locked();
      if (PREVIEW) {
        h += '<p class="g-msg">Preview only. This is the planned format and it may change. Picks are not saved on this page.</p>';
        SECS.forEach(function (s) { h += widget(s, true); });
      } else if (!st.loaded) h += '<p class="g-msg">Loading the scorecard.</p>';
      else {
        h += '<div class="g-tabs" role="tablist" aria-label="Card sections">' + tabsHtml() + '</div>';
        if (isLocked) h += '<p class="g-msg">Cards are locked. Your card is shown below with points as results come in.</p>';
        else if (lockTime()) h += '<p class="g-msg">Cards lock at ' + esc(new Date(lockTime()).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + ' your time.</p>';
        if (st.msg) h += '<p class="g-msg is-' + st.msg.kind + '" role="status">' + esc(st.msg.text) + '</p>';
        h += '<div id="g-panel" role="tabpanel" aria-labelledby="g-tab-' + st.tab + '" class="g-wrap">' + widget(sec(st.tab), isLocked) + '</div>';
      }
      host.innerHTML = h;
      if (st.focus) { var f = host.querySelector(st.focus); if (f) f.focus({ preventScroll: true }); st.focus = null; }
      renderBar();
    }
    renderBoard();
  }
  function refreshChrome() {
    var tabs = document.querySelector('.g-tabs');
    if (tabs) tabs.innerHTML = tabsHtml();
    renderBar();
  }

  // ── the name sheet for one spot ──────────────────────────────
  function sheetOptions(q) {
    var id = st.tab, i = st.sheet, sl = slotsOf(id), ann = announced(id), k = norm(q), out = [];
    var hit = function (n) { return !k || norm(n).indexOf(k) >= 0; };
    var typed = tidy(q);
    if (typed && !has(known(id).concat(sl.filter(Boolean)), typed)) out.push({ name: typed, label: 'Use “' + typed + '”', tag: 'Surprise pick' });
    known(id).forEach(function (n) { if (!has(sl, n) && hit(n)) out.push({ name: n, label: n, tag: has(ann, n) ? 'Announced' : 'Suggested' }); });
    sl.forEach(function (n, j) { if (n && j !== i && hit(n)) out.push({ name: n, label: n, tag: 'At #' + (j + 1) + ', swap' }); });
    return out.slice(0, 40);
  }
  function renderSheetList() {
    var box = $('g-opts'), opts = sheetOptions($('g-q').value);
    box.innerHTML = opts.length ? opts.map(function (o) { return '<button type="button" data-pick="' + esc(o.name) + '"><span>' + esc(o.label) + '</span><span class="g-tag">' + esc(o.tag) + '</span></button>'; }).join('') : '<p class="g-hint">Type a name to add a surprise pick.</p>';
  }
  function openSheet(i) {
    var d = $('g-sheet'), s = sec(st.tab), cur = slotsOf(s.id)[i];
    st.sheet = i;
    $('g-sheet-title').textContent = 'Spot #' + (i + 1) + ' · ' + s.label;
    $('g-q').value = '';
    $('g-sheet-clear').hidden = !cur;
    renderSheetList();
    d.showModal();
    $('g-q').focus();
  }
  function pickFromSheet(name) {
    var i = st.sheet;
    assign(st.tab, i, canonical(st.tab, name));
    $('g-sheet').close(); setMsg(null);
    st.focus = '[data-act="open"][data-i="' + i + '"]';
    render();
  }
  function openSave() {
    var probs = [], h = '';
    ofType('ordered').forEach(function (s) { if (slotsOf(s.id).some(Boolean) || announced(s.id).length) probs = probs.concat(problems(s.id)); });
    var done = SECS.every(function (s) { var c = count(s); return c[0] === c[1]; });
    if (probs.length) h += '<ul class="g-problems">' + probs.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
    else h += '<p class="g-msg is-ok">' + (done ? 'Your card is complete.' : 'No problems so far. You still have open spots or picks.') + '</p>';
    h += '<p class="g-hint">Your card is saved on this device every time you change it. Saving to the shared leaderboard opens soon.</p>';
    h += '<div class="g-field"><label for="g-code"><span>Your share code</span></label><textarea class="g-input" id="g-code" readonly>' + esc(exportCode()) + '</textarea><div class="g-row"><button type="button" class="g-btn is-main" id="g-copy">Copy code</button><span class="g-hint" id="g-copied" role="status"></span></div></div>';
    h += '<div class="g-field"><label for="g-in"><span>Load a card from a share code</span></label><textarea class="g-input" id="g-in" placeholder="Paste a code that starts with PLE1."></textarea><div class="g-row"><button type="button" class="g-btn" id="g-load">Load this code</button><span class="g-hint" id="g-loaded" role="status"></span></div></div>';
    $('g-save-body').innerHTML = h;
    $('g-copy').onclick = function () {
      var t = $('g-code'); t.select();
      var ok = function () { $('g-copied').textContent = 'Copied.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).then(ok, function () { try { document.execCommand('copy'); ok(); } catch (e) { $('g-copied').textContent = 'Select the code and copy it.'; } });
      else { try { document.execCommand('copy'); ok(); } catch (e) { $('g-copied').textContent = 'Select the code and copy it.'; } }
    };
    $('g-load').onclick = function () {
      var err = importCode($('g-in').value);
      if (err) { $('g-loaded').textContent = err; return; }
      $('g-save').close(); setMsg('ok', 'Card loaded from the share code.'); render();
    };
    $('g-save').showModal();
  }

  // ── leaderboard page ─────────────────────────────────────────
  function renderBoard() {
    var host = $('ple-board');
    if (!host) return;
    if (!st.loaded) { host.innerHTML = '<p class="g-hint">Loading the leaderboard.</p>'; return; }
    var h = '<p class="g-hint">' + ofType('ordered').map(function (s) { var r = st.results[s.id] || {}, d = derived(s.id); return esc(s.label) + ': ' + (d.complete ? esc(d.winner) + ' won' : (r.order || []).length ? r.order.length + ' entered' : 'not started'); }).join(' · ') + '</p>';
    var mine = ofType('ordered').some(function (s) { return slotsOf(s.id).some(Boolean); });
    var any = ofType('ordered').some(function (s) { return ((st.results[s.id] || {}).order || []).length; });
    if (mine && any) {
      h += '<div class="g-score"><span>Your card</span><b>' + totalScore() + '</b></div>';
      ofType('ordered').forEach(function (s) {
        var sc = score(s.id);
        if (!sc || !sc.lines.length) return;
        h += '<p class="accent body-5">' + esc(s.label) + ': ' + sc.grid + ' from the entry order, ' + sc.bonus + ' from bonus picks</p><div class="g-lines">';
        sc.lines.forEach(function (l) { h += '<div><span>' + (l.slot ? '#' + l.slot + ' ' : esc(l.bonus) + ': ') + esc(l.name) + ' <span class="g-hint">' + esc(l.why) + '</span></span><span class="pts' + (l.pts ? '' : ' zero') + '">' + (l.pts ? '+' + l.pts : '0') + '</span></div>'; });
        h += '</div>';
      });
    } else h += '<p class="g-msg">' + (mine ? 'Your card is on this device. Your score shows up here after the show.' : 'No card on this device yet.') + '</p>';
    host.innerHTML = h + '<p class="g-hint">The shared leaderboard opens when saving opens.</p>';
  }

  // ── events ───────────────────────────────────────────────────
  function act(el) {
    var a = el.getAttribute('data-act'), id = st.tab, i = +el.getAttribute('data-i');
    if (a === 'tab') { st.tab = el.getAttribute('data-tab'); setMsg(null); st.focus = '#g-tab-' + st.tab; render(); return; }
    if (a === 'save') return openSave();
    if (locked()) return;
    if (a === 'open') return openSheet(i);
    if (a === 'place') { placeNext(id, el.getAttribute('data-name')); render(); }
    else if (a === 'up' || a === 'down') { var j = a === 'up' ? i - 1 : i + 1; swap(id, i, j); st.focus = '[data-act="' + a + '"][data-i="' + j + '"]:not([disabled]), [data-act="open"][data-i="' + j + '"]'; render(); }
    else if (a === 'clear') { slotsOf(id)[i] = ''; changed(id); st.focus = '[data-act="open"][data-i="' + i + '"]'; render(); }
    else if (a === 'autofill') { autofill(id); render(); }
    else if (a === 'autofill-bar') { var t = sec(id).type === 'ordered' && leftToPlace(id).length ? id : (ofType('ordered').filter(function (s) { return leftToPlace(s.id).length; })[0] || {}).id; if (t) { autofill(t); st.tab = t; render(); } }
    else if (a === 'shuffle') { shuffle(id); render(); }
    else if (a === 'clearall') { if (el.getAttribute('data-sure')) { slotsOf(id).forEach(function (n, k) { slotsOf(id)[k] = ''; }); changed(id); render(); } else { el.setAttribute('data-sure', '1'); el.textContent = 'Tap again to clear'; } }
    else if (a === 'side') { var m = el.getAttribute('data-m'), cur = answers(id)[m] || {}; cur.pick = same(cur.pick, el.getAttribute('data-side')) ? '' : el.getAttribute('data-side'); answers(id)[m] = cur; saveCard(); render(); }
  }
  function wire() {
    var host = $('ple-game');
    if (!host || PREVIEW) return;
    document.body.classList.add('has-bar');
    document.body.insertAdjacentHTML('beforeend',
      '<div class="g-bar" id="g-bar" role="region" aria-label="Card progress and actions"></div>' +
      '<dialog class="sheet" id="g-sheet" aria-labelledby="g-sheet-title"><div class="sheet-head"><h2 class="heading-6" id="g-sheet-title">Pick a name</h2><button type="button" class="icon-btn" data-close aria-label="Close">' + ico('x') + '</button></div><div class="sheet-body"><div class="g-search">' + ico('magnifying-glass') + '<input class="g-input" id="g-q" maxlength="40" autocomplete="off" placeholder="Search or type a name" aria-label="Search or type a name"></div><div class="g-list" id="g-opts"></div><button type="button" class="g-btn is-danger" id="g-sheet-clear">Clear this spot</button></div></dialog>' +
      '<dialog class="sheet" id="g-save" aria-labelledby="g-save-title"><div class="sheet-head"><h2 class="heading-6" id="g-save-title">Save card</h2><button type="button" class="icon-btn" data-close aria-label="Close">' + ico('x') + '</button></div><div class="sheet-body" id="g-save-body"></div></dialog>');
    var onClick = function (e) { var el = e.target.closest ? e.target.closest('[data-act]') : null; if (el && !el.disabled) act(el); };
    host.addEventListener('click', onClick);
    $('g-bar').addEventListener('click', onClick);
    [].forEach.call(document.querySelectorAll('dialog.sheet'), function (d) {
      d.addEventListener('click', function (e) { if (e.target === d || (e.target.closest && e.target.closest('[data-close]'))) d.close(); });
    });
    $('g-q').addEventListener('input', renderSheetList);
    $('g-q').addEventListener('keydown', function (e) { if (e.key !== 'Enter') return; e.preventDefault(); var first = $('g-opts').querySelector('[data-pick]'); if (first) pickFromSheet(first.getAttribute('data-pick')); });
    $('g-opts').addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('[data-pick]') : null; if (b) pickFromSheet(b.getAttribute('data-pick')); });
    $('g-sheet-clear').addEventListener('click', function () { var i = st.sheet; slotsOf(st.tab)[i] = ''; changed(st.tab); $('g-sheet').close(); st.focus = '[data-act="open"][data-i="' + i + '"]'; render(); });
    // Bonus answers and match details change without redrawing the panel, so focus stays put.
    var onField = function (e) {
      var el = e.target, k = el.getAttribute && el.getAttribute('data-k'), m = el.getAttribute && el.getAttribute('data-m');
      if (locked()) return;
      if (k) {
        var a = answers(st.tab);
        if (el.getAttribute('data-num')) { if (el.value === '') delete a[k]; else a[k] = Math.max(0, Math.round(+el.value) || 0); }
        else { if (el.value) a[k] = tidy(el.value); else delete a[k]; el.classList.toggle('is-set', !!el.value); }
      } else if (m && el.getAttribute('data-part')) { var cur = answers(st.tab)[m] || {}; cur[el.getAttribute('data-part')] = el.value; answers(st.tab)[m] = cur; }
      else return;
      saveCard(); refreshChrome();
    };
    host.addEventListener('change', onField);
    host.addEventListener('input', function (e) { if (e.target.tagName === 'INPUT') onField(e); });
    // Drag and drop for mouse users. Touch users have tap and the arrows.
    host.addEventListener('dragstart', function (e) {
      var li = e.target.closest ? e.target.closest('.g-slot[draggable]') : null, chip = e.target.closest ? e.target.closest('.g-chip') : null;
      if (li) e.dataTransfer.setData('text/plain', 'slot:' + li.getAttribute('data-i'));
      else if (chip) e.dataTransfer.setData('text/plain', 'name:' + chip.getAttribute('data-name'));
    });
    host.addEventListener('dragover', function (e) { var li = e.target.closest ? e.target.closest('.g-slot') : null; if (li && !locked()) { e.preventDefault(); li.classList.add('is-over'); } });
    host.addEventListener('dragleave', function (e) { var li = e.target.closest ? e.target.closest('.g-slot') : null; if (li) li.classList.remove('is-over'); });
    host.addEventListener('drop', function (e) {
      var li = e.target.closest ? e.target.closest('.g-slot') : null, data = e.dataTransfer.getData('text/plain') || '';
      if (!li || locked()) return;
      e.preventDefault();
      var to = +li.getAttribute('data-i');
      if (data.indexOf('slot:') === 0) swap(st.tab, +data.slice(5), to);
      else if (data.indexOf('name:') === 0) assign(st.tab, to, data.slice(5));
      render();
    });
  }

  // ── start ────────────────────────────────────────────────────
  st.card = loadCard();
  document.addEventListener('DOMContentLoaded', function () {
    wire();
    if (PREVIEW) { st.loaded = true; render(); return; }
    render();
    loadRuntime(render);
    var wasLocked = false;
    setInterval(function () {
      var l = locked();
      if (l && !wasLocked) { wasLocked = true; loadRuntime(render); }
    }, 1000);
    setInterval(function () {
      if (!locked() || document.hidden) return;
      var done = ofType('ordered').every(function (s) { return derived(s.id).complete; });
      if (!done) loadRuntime(render);
    }, 60000);
  });
  window.PLE = { state: st, exportCode: exportCode, importCode: importCode, render: render };
})();
