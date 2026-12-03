/* ========================================
   Royal Rumble scorecard page: the card, the live leaderboard and the
   Needs picks-store.js and rumble-scoring.js first,
   and window.RUMBLE_EVENT set by the page.
   ======================================== */
(function () {
  var EV = window.RUMBLE_EVENT, S = window.RumbleScoring;
  if (!EV || !S || !window.createPicksApi) return;
  var api = window.createPicksApi(EV.eventKey);
  var SIZE = EV.size || 30;
  var MATCHES = [['mens', "Men's Rumble"], ['womens', "Women's Rumble"]];
  var DRAFT_KEY = 'rc:' + EV.eventKey + ':draft';
  var BONUS = [
    ['winner', 'Winner', S.POINTS.winner], ['runnerup', 'Runner up', S.POINTS.runnerup],
    ['final4a', 'Final four pick 1', S.POINTS.final4], ['final4b', 'Final four pick 2', S.POINTS.final4],
    ['elims', 'Most eliminations', S.POINTS.elims], ['longest', 'Iron Man (longest time)', S.POINTS.longest],
    ['shortest', 'Santino (shortest time)', S.POINTS.shortest], ['firstout', 'First one out', S.POINTS.firstout]
  ];

  var st = {
    match: 'mens', sel: null, card: null, results: {}, pickers: [], hidden: false, loaded: false, offset: 0,
    msg: null, admin: { open: false, ok: false, pin: '', configured: true }, aMatch: 'mens', elim: null, elimBy: [],
    saveState: '', openRow: null, wiki: null, confirmReset: false, dopen: {}
  };

  // ── helpers ──────────────────────────────────────────────────
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function blank() { var a = []; for (var i = 0; i < SIZE; i++) a.push(''); return { slots: a, winner: '', runnerup: '', final4: ['', ''], elims: '', longest: '', shortest: '', firstout: '', minutes: '' }; }
  function fixCard(c) {
    c = c || {};
    MATCHES.forEach(function (m) {
      var b = blank(), src = c[m[0]] || {};
      Object.keys(b).forEach(function (k) { if (src[k] != null) b[k] = src[k]; });
      if (!Array.isArray(b.slots)) b.slots = blank().slots;
      while (b.slots.length < SIZE) b.slots.push('');
      b.slots = b.slots.slice(0, SIZE).map(function (x) { return x || ''; });
      if (!Array.isArray(b.final4)) b.final4 = ['', ''];
      c[m[0]] = b;
    });
    return c;
  }
  function loadDraft() { try { return fixCard(JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}')); } catch (e) { return fixCard({}); } }
  function saveDraft() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(st.card)); } catch (e) { /* draft just is not kept */ } }
  function now() { return Date.now() + st.offset; }
  function nowSec() { return Math.round(now() / 1000); }
  function lockTime() { var t = st.results.lockAt ? new Date(st.results.lockAt).getTime() : NaN; return isNaN(t) ? null : t; }
  function locked() { var t = lockTime(); return t !== null && now() >= t; }
  function announced(g) { return ((st.results.announced || {})[g] || []).filter(Boolean); }
  function rmatch(g) { var r = st.results[g] = st.results[g] || {}; r.order = r.order || []; r.out = r.out || []; r.at = r.at || {}; r.times = r.times || {}; return r; }
  function cm() { return st.card[st.match]; }
  function clock(sec) { if (sec == null) return ''; var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function tidy(name) { return String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40); }
  function knownNames(g) {
    var seen = {}, out = [];
    function add(n) { var k = S.norm(n); if (k && !seen[k]) { seen[k] = 1; out.push(n); } }
    announced(g).forEach(add);
    ((EV.suggest || {})[g] || []).forEach(add);
    st.pickers.forEach(function (p) { ((p.picks && p.picks[g] && p.picks[g].slots) || []).forEach(add); });
    (rmatch(g).order || []).forEach(add);
    return out;
  }
  function canonical(g, typed) {
    var t = tidy(typed), list = knownNames(g);
    for (var i = 0; i < list.length; i++) if (S.same(list[i], t)) return list[i];
    return t;
  }
  function setMsg(kind, text) { st.msg = text ? { kind: kind, text: text } : null; }

  // ── loading ──────────────────────────────────────────────────
  function load(cb) {
    api.load(function (data) {
      st.loaded = true;
      st.loadError = !!data.error;
      if (!data.error) {
        st.pickers = data.pickers || [];
        st.results = data.results || {};
        st.hidden = !!data.picksHidden;
        if (data.suggest) EV.suggest = data.suggest;
        if (data.serverTime) st.offset = new Date(data.serverTime).getTime() - Date.now();
      }
      pulled(function () { renderAll(); if (cb) cb(data); });
    });
  }
  // Results file the puller saves after the show. Missing file = show has not happened yet.
  function pulled(done) {
    if (!EV.resultsUrl || !window.fetch) return done();
    fetch(EV.resultsUrl, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (j && j.mens && j.womens) { st.results.mens = S.fromPull(j.mens); st.results.womens = S.fromPull(j.womens); }
    }).catch(function () {}).then(done);
  }

  // ── the card ─────────────────────────────────────────────────
  function place(name) {
    var c = cm(), at = S.has(c.slots, name) ? c.slots.map(S.norm).indexOf(S.norm(name)) : -1;
    if (at >= 0) { setMsg('bad', name + ' is already on your card at #' + (at + 1) + '.'); renderCard(); return; }
    var target = st.sel != null ? st.sel : c.slots.indexOf('');
    if (target < 0) { setMsg('bad', 'Every spot is filled. Tap a spot to free it up first.'); renderCard(); return; }
    c.slots[target] = name;
    var next = -1;
    for (var i = 1; i <= SIZE; i++) { var j = (target + i) % SIZE; if (!c.slots[j]) { next = j; break; } }
    st.sel = next < 0 ? null : next;
    setMsg(null);
    cleanBonus(); saveDraft(); renderCard();
  }
  function cleanBonus() {
    MATCHES.forEach(function (m) {
      var c = st.card[m[0]];
      ['winner', 'runnerup', 'elims', 'longest', 'shortest', 'firstout'].forEach(function (k) { if (c[k] && !S.has(c.slots, c[k])) c[k] = ''; });
      c.final4 = c.final4.map(function (n) { return n && S.has(c.slots, n) ? n : ''; });
    });
  }
  function matchSummary(g) {
    var v = S.validateMatch(st.card[g], announced(g), SIZE);
    return { v: v, started: v.filled > 0 || BONUS.some(function (b) { return !!bonusValue(st.card[g], b[0]); }) };
  }
  function bonusValue(c, key) { return key === 'final4a' ? c.final4[0] : key === 'final4b' ? c.final4[1] : c[key]; }
  function setBonus(c, key, val) { if (key === 'final4a') c.final4[0] = val; else if (key === 'final4b') c.final4[1] = val; else c[key] = val; }

  function renderCard() {
    var host = $('rc-card');
    if (!host) return;
    var g = st.match, c = cm(), ann = announced(g), isLocked = locked();
    var left = ann.filter(function (n) { return !S.has(c.slots, n); });
    var sums = {}; MATCHES.forEach(function (m) { sums[m[0]] = matchSummary(m[0]); });
    var h = '';

    if (!st.loaded) { host.innerHTML = '<p class="rc-msg is-info">Loading the entrant list…</p>'; return; }
    if (st.loadError) h += '<p class="rc-msg is-bad">Could not reach the picks server. Your card is still saved on this device. Reload to try again.</p>';
    if (isLocked) h += '<p class="rc-msg is-info">Cards are locked. The Rumble has started. Your card is shown below with live points.</p>';
    else if (lockTime()) h += '<p class="rc-msg is-info">Cards lock at ' + esc(new Date(lockTime()).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) + ' your time.</p>';

    h += '<div class="rc-toggle" role="group" aria-label="Choose a match">';
    MATCHES.forEach(function (m) {
      h += '<button type="button" data-match="' + m[0] + '" aria-pressed="' + (g === m[0]) + '">' + m[1] + '<small>' + sums[m[0]].v.filled + ' of ' + SIZE + ' placed</small></button>';
    });
    h += '</div>';

    if (!isLocked) {
      h += '<div class="rc-card"><h2>1. Place the announced entrants</h2>';
      if (!ann.length) h += '<p class="rc-hint">Nobody is announced for this match yet. Names appear here as they are confirmed. You can start with write-ins below.</p>';
      else if (!left.length) h += '<p class="rc-hint">All ' + ann.length + ' announced entrants are on your card.</p>';
      else {
        h += '<p class="rc-hint">Tap a name to drop it in ' + (st.sel != null ? 'spot #' + (st.sel + 1) : 'the next open spot') + '. Each name can be used once and every announced name has to be placed. ' + left.length + ' left.</p><div class="rc-chips">';
        left.forEach(function (n) { h += '<button type="button" class="rc-chip" data-place="' + esc(n) + '">' + esc(n) + '</button>'; });
        h += '</div>';
      }
      h += '<div class="rc-row"><button type="button" class="rc-btn" id="rc-random"' + (left.length ? '' : ' disabled') + '>Drop the rest in at random</button><button type="button" class="rc-btn" id="rc-shuffle"' + (sums[g].v.filled > 1 ? '' : ' disabled') + '>Shuffle my order</button><button type="button" class="rc-btn is-danger" id="rc-clear"' + (sums[g].v.filled ? '' : ' disabled') + '>Clear this match</button></div></div>';

      var sug = knownNames(g).filter(function (n) { return !S.has(ann, n) && !S.has(c.slots, n); });
      h += '<div class="rc-card"><h2>2. Add your surprise entrants</h2><p class="rc-hint">Type anyone who is not announced: a return, a legend, an NXT call up. Goes in ' + (st.sel != null ? 'spot #' + (st.sel + 1) : 'the next open spot') + '.</p>';
      h += '<div class="rc-row"><div class="rc-combo"><input class="rc-input" id="rc-write" role="combobox" aria-autocomplete="list" aria-controls="rc-sugs" aria-expanded="false" placeholder="Type a name" maxlength="40" autocomplete="off" aria-label="Surprise entrant name"><ul class="rc-sugs" id="rc-sugs" role="listbox" aria-label="Matching names" hidden></ul></div><button type="button" class="rc-btn is-gold" id="rc-add">Add to card</button></div>';
      st.sug = sug;
      h += '</div>';
    }

    // The 30 spots
    var lines = null;
    if (isLocked) { lines = {}; S.scoreMatch(c, st.results[g], ann).lines.forEach(function (l) { if (l.slot) lines[l.slot] = l; }); }
    var seen = {};
    h += '<div class="rc-card"><h2>' + (isLocked ? 'Your entry order' : '3. Your entry order') + '</h2>';
    if (!isLocked) h += '<p class="rc-hint">Tap a spot to aim the next name at it. Tap one spot and then another to swap them.</p>';
    h += '<ol class="rc-grid">';
    c.slots.forEach(function (n, i) {
      var k = S.norm(n), dup = n && seen[k]; if (n) seen[k] = 1;
      var isAnn = n && S.has(ann, n), l = lines && lines[i + 1];
      h += '<li class="rc-slot' + (st.sel === i ? ' is-sel' : '') + (dup ? ' is-dup' : '') + '">';
      h += '<button type="button" class="rc-slot-main" data-slot="' + i + '"' + (isLocked ? ' disabled' : '') + '>';
      h += '<span class="rc-num"><span class="sr">Spot </span>' + (i + 1) + '</span><span class="rc-name' + (n ? '' : ' is-blank') + '">' + (n ? esc(n) : 'Open') + '</span>';
      if (l) h += '<span class="rc-tag' + (l.pts ? ' is-ann' : '') + '">' + (l.pts ? '+' + l.pts : esc(l.why)) + '</span>';
      else if (n) h += '<span class="rc-tag' + (isAnn ? ' is-ann' : '') + '">' + (isAnn ? 'Announced' : 'Surprise') + '</span>';
      h += '</button>';
      if (n && !isLocked) h += '<button type="button" class="rc-x" data-remove="' + i + '" aria-label="Remove ' + esc(n) + '">×</button>';
      h += '</li>';
    });
    h += '</ol></div>';

    // Bonus picks
    var names = c.slots.filter(Boolean).slice().sort(function (a, b) { return a.localeCompare(b); });
    h += '<div class="rc-card"><h2>' + (isLocked ? 'Your bonus picks' : '4. Bonus picks') + '</h2>';
    if (!isLocked) h += '<p class="rc-hint">Pick from the names on your card.</p>';
    h += '<div class="rc-fields">';
    BONUS.forEach(function (b) {
      var val = bonusValue(c, b[0]);
      h += '<div class="rc-field"><label for="rc-b-' + b[0] + '">' + b[1] + ' <b>+' + b[2] + '</b></label><select class="rc-select" id="rc-b-' + b[0] + '" data-bonus="' + b[0] + '"' + (isLocked ? ' disabled' : '') + '><option value="">Choose</option>';
      names.forEach(function (n) { h += '<option' + (S.same(n, val) ? ' selected' : '') + '>' + esc(n) + '</option>'; });
      h += '</select></div>';
    });
    h += '<div class="rc-field"><label for="rc-b-minutes">Tiebreaker: match length in minutes</label><input class="rc-input" id="rc-b-minutes" data-num="minutes" type="number" min="1" max="180" inputmode="numeric" value="' + esc(c.minutes) + '" placeholder="For example 62"' + (isLocked ? ' disabled' : '') + '></div>';
    h += '</div></div>';

    // Save
    if (!isLocked) {
      var total = sums.mens.v.filled + sums.womens.v.filled;
      h += '<div class="rc-card"><h2>5. Lock it in</h2><div class="rc-bar"><i style="width:' + Math.round((100 * total) / (SIZE * 2)) + '%"></i></div>';
      h += '<p class="rc-hint">' + total + ' of ' + SIZE * 2 + ' spots placed across both matches. You can change your card until the bell.</p>';
      var probs = [];
      MATCHES.forEach(function (m) { if (sums[m[0]].started && !sums[m[0]].v.ok) sums[m[0]].v.problems.forEach(function (p) { probs.push(m[1] + ': ' + p); }); });
      if (!sums.mens.started && !sums.womens.started) probs.push('Fill in at least one match.');
      if (probs.length) h += '<ul class="rc-problems">' + probs.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
      if (!api.canSave) h += '<p class="rc-msg is-info">Saving opens soon. Your card is kept on this device until then, so you can start now.</p>';
      else {
      h += '<div class="rc-two"><div class="rc-field"><label for="rc-name">Your name</label><input class="rc-input" id="rc-name" maxlength="30" autocomplete="nickname" value="' + esc(st.name || '') + '"></div>';
      h += '<div class="rc-field"><label for="rc-pin">4 digit PIN (keeps your card yours)</label><input class="rc-input" id="rc-pin" maxlength="4" inputmode="numeric" autocomplete="off" value="' + esc(st.pin || '') + '"></div></div>';
      h += '<div class="rc-row"><button type="button" class="rc-btn is-gold" id="rc-save"' + (probs.length || st.saving ? ' disabled' : '') + '>' + (st.saving ? 'Saving…' : 'Save my card') + '</button><button type="button" class="rc-btn" id="rc-mine">Load my saved card</button></div>';
      }
    }
    if (st.msg) h += '<p class="rc-msg is-' + st.msg.kind + '" role="status">' + esc(st.msg.text) + '</p>';
    if (!isLocked) h += '</div>';
    host.innerHTML = h;
    wireCard();
  }

  function wireCard() {
    var host = $('rc-card');
    host.querySelectorAll('[data-match]').forEach(function (b) { b.onclick = function () { st.match = b.dataset.match; st.sel = null; setMsg(null); renderCard(); }; });
    host.querySelectorAll('[data-place]').forEach(function (b) { b.onclick = function () { place(b.dataset.place); }; });
    host.querySelectorAll('[data-slot]').forEach(function (b) {
      b.onclick = function () {
        var i = +b.dataset.slot, c = cm();
        if (st.sel == null) st.sel = i;
        else if (st.sel === i) st.sel = null;
        else if (!c.slots[st.sel] && !c.slots[i]) st.sel = i;
        else { var t = c.slots[st.sel]; c.slots[st.sel] = c.slots[i]; c.slots[i] = t; st.sel = null; saveDraft(); }
        setMsg(null); renderCard();
      };
    });
    host.querySelectorAll('[data-remove]').forEach(function (b) { b.onclick = function () { var i = +b.dataset.remove; cm().slots[i] = ''; st.sel = i; cleanBonus(); saveDraft(); renderCard(); }; });
    host.querySelectorAll('[data-bonus]').forEach(function (s) { s.onchange = function () { setBonus(cm(), s.dataset.bonus, s.value); saveDraft(); }; });
    host.querySelectorAll('[data-num]').forEach(function (s) { s.oninput = function () { cm()[s.dataset.num] = s.value === '' ? '' : Math.max(0, Math.round(+s.value) || 0); saveDraft(); }; });
    var w = $('rc-write');
    if (w) {
      var add = function () { var v = canonical(st.match, w.value); if (!v) { setMsg('bad', 'Type a name first.'); renderCard(); return; } place(v); var again = $('rc-write'); if (again) again.focus(); };
      $('rc-add').onclick = add;
      var box = $('rc-sugs'), act = -1;
      var mark = function () { [].forEach.call(box.children, function (li, i) { li.setAttribute('aria-selected', String(i === act)); }); if (act >= 0) w.setAttribute('aria-activedescendant', 'rc-sug-' + act); else w.removeAttribute('aria-activedescendant'); };
      var shut = function () { box.hidden = true; act = -1; w.setAttribute('aria-expanded', 'false'); w.removeAttribute('aria-activedescendant'); };
      var pick = function (name) { place(name); var again = $('rc-write'); if (again) again.focus(); };
      w.oninput = function () {
        var q = S.norm(w.value);
        var list = q ? (st.sug || []).filter(function (n) { return S.norm(n).indexOf(q) >= 0; }).slice(0, 8) : [];
        box.innerHTML = list.map(function (n, i) { return '<li role="option" id="rc-sug-' + i + '" data-sug="' + esc(n) + '">' + esc(n) + '</li>'; }).join('');
        act = -1; box.hidden = !list.length; w.setAttribute('aria-expanded', String(!!list.length));
      };
      box.onmousedown = function (e) { var li = e.target.closest ? e.target.closest('[data-sug]') : null; if (li) { e.preventDefault(); pick(li.dataset.sug); } };
      w.onblur = shut;
      w.onkeydown = function (e) {
        var n = box.hidden ? 0 : box.children.length;
        if (e.key === 'ArrowDown' && n) { e.preventDefault(); act = (act + 1) % n; mark(); }
        else if (e.key === 'ArrowUp' && n) { e.preventDefault(); act = (act + n - 1) % n; mark(); }
        else if (e.key === 'Escape') shut();
        else if (e.key === 'Enter') { e.preventDefault(); if (act >= 0) pick(box.children[act].dataset.sug); else add(); }
      };
    }
    var r = $('rc-random');
    if (r) r.onclick = function () {
      var c = cm(), left = announced(st.match).filter(function (n) { return !S.has(c.slots, n); }), open = [];
      c.slots.forEach(function (n, i) { if (!n) open.push(i); });
      for (var i = open.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = open[i]; open[i] = open[j]; open[j] = t; }
      left.forEach(function (n, i) { if (open[i] != null) c.slots[open[i]] = n; });
      st.sel = null; saveDraft(); renderCard();
    };
    var sh = $('rc-shuffle');
    if (sh) sh.onclick = function () {
      var c = cm(), a = c.slots.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
      c.slots = a; st.sel = null; saveDraft(); renderCard();
    };
    var cl = $('rc-clear');
    if (cl) cl.onclick = function () {
      if (!st.confirmClear) { st.confirmClear = true; setMsg('info', 'Tap "Clear this match" again to wipe this match from your card.'); renderCard(); return; }
      st.confirmClear = false; st.card[st.match] = blank(); st.sel = null; setMsg(null); saveDraft(); renderCard();
    };
    var nm = $('rc-name'), pn = $('rc-pin');
    if (nm) nm.oninput = function () { st.name = nm.value; };
    if (pn) pn.oninput = function () { pn.value = pn.value.replace(/\D/g, '').slice(0, 4); st.pin = pn.value; };
    if ($('rc-save')) $('rc-save').onclick = saveCard;
    if ($('rc-mine')) $('rc-mine').onclick = loadMine;
  }

  function credsOk() {
    var name = tidy(st.name).slice(0, 30);
    if (name.length < 2) { setMsg('bad', 'Enter your name (at least 2 characters).'); return null; }
    if (!/^\d{4}$/.test(st.pin || '')) { setMsg('bad', 'Enter a 4 digit PIN. You will need it to change your card later.'); return null; }
    return name;
  }

  function saveCard() {
    var name = credsOk();
    if (!name) { renderCard(); return; }
    if (locked()) { setMsg('bad', 'Cards are locked. The Rumble has started.'); renderCard(); return; }
    var stamp = new Date(now()).toISOString();
    st.saving = true; setMsg('info', 'Saving your card…'); renderCard();
    api.savePicksPost({ name: name, saved: stamp, picks: st.card, pin: st.pin }, function (res) {
      if (res.error) { st.saving = false; setMsg('bad', 'Could not reach the server. Your card is still saved on this device. Try again.'); renderCard(); return; }
      var tries = 0;
      (function check() {
        api.mine(name, st.pin, function (mine) {
          tries++;
          if (mine.ok && mine.saved === stamp) { st.saving = false; setMsg('ok', 'Card saved for ' + name + '. Change it any time before the bell with the same name and PIN.'); load(); return; }
          if (tries < 4) { setTimeout(check, 1500); return; }
          st.saving = false;
          setMsg('bad', mine.ok ? 'The save did not go through. Try again in a moment.' : 'That name is already taken with a different PIN. Use your own PIN or pick another name.');
          renderCard();
        });
      })();
    });
  }

  function loadMine() {
    var name = credsOk();
    if (!name) { renderCard(); return; }
    setMsg('info', 'Looking for your card…'); renderCard();
    api.mine(name, st.pin, function (mine) {
      if (!mine.ok) { setMsg('bad', 'No saved card matches that name and PIN.'); renderCard(); return; }
      st.card = fixCard(mine.picks); saveDraft(); st.sel = null;
      setMsg('ok', 'Loaded the card saved for ' + mine.name + '.'); renderCard();
    });
  }

  // ── leaderboard ──────────────────────────────────────────────
  function liveLine(g, label) {
    var r = st.results[g] || {}, d = S.derive(r);
    if (!(r.order || []).length) return label + ': not started';
    if (d.complete) return label + ': ' + d.winner + ' won';
    return label + ': ' + r.order.length + ' entered, ' + (r.out || []).length + ' eliminated';
  }
  function renderBoard() {
    var host = $('rc-board');
    if (!host) return;
    if (!st.loaded) { host.innerHTML = '<p class="rc-msg is-info">Loading the leaderboard…</p>'; return; }
    var h = '<p class="rc-status">' + esc(liveLine('mens', "Men's")) + ' · ' + esc(liveLine('womens', "Women's")) + '</p>';
    if (!st.pickers.length) h += '<p class="rc-msg is-info">No cards yet. Be the first to fill one in.</p>';
    else if (st.hidden) {
      h += '<p class="rc-msg is-info">' + st.pickers.length + (st.pickers.length === 1 ? ' card is' : ' cards are') + ' in. Picks stay hidden until the bell so nobody can copy.</p><div class="rc-chips">';
      st.pickers.forEach(function (p) { h += '<span class="rc-chip is-plain">' + esc(p.name) + '</span>'; });
      h += '</div>';
    } else {
      var rows = S.rank(st.pickers, st.results);
      h += '<div class="rc-scroll"><table class="rc-table"><thead><tr><th>#</th><th>Name</th><th>Men\'s</th><th>Women\'s</th><th>Total</th></tr></thead><tbody>';
      rows.forEach(function (r, i) {
        h += '<tr><td>' + r.place + '</td><td><button type="button" class="rc-link" data-row="' + i + '" aria-expanded="' + (st.openRow === r.name) + '">' + esc(r.name) + '</button></td><td>' + r.score.mens.total + '</td><td>' + r.score.womens.total + '</td><td class="rc-total">' + r.score.total + '</td></tr>';
        if (st.openRow === r.name) {
          h += '<tr class="rc-detail"><td colspan="5">';
          MATCHES.forEach(function (m) {
            var sc = r.score[m[0]];
            if (!sc.lines.length) return;
            h += '<p style="margin:6px 0;color:var(--accent);font-weight:600">' + m[1] + ': ' + sc.grid + ' from the entry order, ' + sc.bonus + ' from bonus picks</p><div class="rc-lines">';
            sc.lines.forEach(function (l) {
              h += '<div><span>' + (l.slot ? '#' + l.slot + ' ' : esc(l.bonus) + ': ') + esc(l.name) + ' <span class="rc-status">' + esc(l.why) + '</span></span><span class="pts' + (l.pts ? '' : ' zero') + '">' + (l.pts ? '+' + l.pts : '0') + '</span></div>';
            });
            h += '</div>';
          });
          h += '</td></tr>';
        }
      });
      h += '</tbody></table></div><p class="rc-hint">Tap a name to see where the points came from. Ties are broken by the closest match length guess.</p>';
    }
    h += '<div class="rc-row"><button type="button" class="rc-btn" id="rc-refresh">Refresh</button><span class="rc-status" id="rc-refreshed">Updated ' + esc(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })) + '</span></div>';
    host.innerHTML = h;
    host.querySelectorAll('[data-row]').forEach(function (b) { b.onclick = function () { var n = S.rank(st.pickers, st.results)[+b.dataset.row].name; st.openRow = st.openRow === n ? null : n; renderBoard(); }; });
    $('rc-refresh').onclick = function () { load(); };
  }

  // ── countdown in the page header ─────────────────────────────
  function renderCountdown() {
    var cd = $('rc-countdown'), tba = $('rc-date-banner'), t = lockTime();
    if (!cd || !tba) return;
    if (!t) { cd.style.display = 'none'; tba.style.display = ''; tba.textContent = 'DATE TO BE ANNOUNCED'; return; }
    var left = t - now();
    if (left <= 0) { cd.style.display = 'none'; tba.style.display = ''; tba.textContent = 'CARDS LOCKED · RESULTS ARE LIVE'; return; }
    tba.style.display = 'none'; cd.style.display = '';
    var s = Math.floor(left / 1000), set = function (id, v) { var e = $(id); if (e) e.textContent = v < 10 ? '0' + v : v; };
    set('rc-cd-days', Math.floor(s / 86400)); set('rc-cd-hours', Math.floor((s % 86400) / 3600)); set('rc-cd-mins', Math.floor((s % 3600) / 60)); set('rc-cd-secs', s % 60);
  }

  function renderAll() { renderCard(); renderBoard(); renderCountdown(); }

  // ── start ────────────────────────────────────────────────────
  st.card = loadDraft();
  var wasLocked = false;
  document.addEventListener('DOMContentLoaded', function () {
    renderAll();
    load();
    setInterval(function () {
      renderCountdown();
      var l = locked();
      if (l && !wasLocked) { wasLocked = true; load(); }
    }, 1000);
    // During the show, pull fresh results every 30 seconds unless the commissioner is mid-entry.
    setInterval(function () {
      if (!locked() || document.hidden) return;
      var done = S.derive(st.results.mens || {}).complete && S.derive(st.results.womens || {}).complete;
      if (!done) load();
    }, 30000);
  });

  window.RumbleCard = { state: st, reload: load };
})();
