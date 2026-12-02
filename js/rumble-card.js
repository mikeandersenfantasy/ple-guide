/* ========================================
   Royal Rumble scorecard page: the card, the live leaderboard and the
   commissioner screen. Needs picks-api.js and rumble-scoring.js first,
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
        st.admin.configured = data.adminPinSet !== false;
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
      h += '<div class="rc-card"><h3>1. Place the announced entrants</h3>';
      if (!ann.length) h += '<p class="rc-hint">Nobody is announced for this match yet. Names appear here as they are confirmed. You can start with write-ins below.</p>';
      else if (!left.length) h += '<p class="rc-hint">All ' + ann.length + ' announced entrants are on your card.</p>';
      else {
        h += '<p class="rc-hint">Tap a name to drop it in ' + (st.sel != null ? 'spot #' + (st.sel + 1) : 'the next open spot') + '. Each name can be used once and every announced name has to be placed. ' + left.length + ' left.</p><div class="rc-chips">';
        left.forEach(function (n) { h += '<button type="button" class="rc-chip" data-place="' + esc(n) + '">' + esc(n) + '</button>'; });
        h += '</div>';
      }
      h += '<div class="rc-row" style="margin-top:12px"><button type="button" class="rc-btn" id="rc-random"' + (left.length ? '' : ' disabled') + '>Drop the rest in at random</button><button type="button" class="rc-btn" id="rc-shuffle"' + (sums[g].v.filled > 1 ? '' : ' disabled') + '>Shuffle my order</button><button type="button" class="rc-btn is-danger" id="rc-clear"' + (sums[g].v.filled ? '' : ' disabled') + '>Clear this match</button></div></div>';

      var sug = knownNames(g).filter(function (n) { return !S.has(ann, n) && !S.has(c.slots, n); });
      h += '<div class="rc-card"><h3>2. Add your surprise entrants</h3><p class="rc-hint">Type anyone who is not announced: a return, a legend, an NXT call up. Goes in ' + (st.sel != null ? 'spot #' + (st.sel + 1) : 'the next open spot') + '.</p>';
      h += '<div class="rc-row"><div style="flex:1;min-width:200px"><input class="rc-input" id="rc-write" list="rc-sug" placeholder="Type a name" maxlength="40" autocomplete="off" aria-label="Surprise entrant name"></div><button type="button" class="rc-btn is-gold" id="rc-add">Add to card</button></div>';
      h += '<datalist id="rc-sug">' + sug.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist></div>';
    }

    // The 30 spots
    var lines = null;
    if (isLocked) { lines = {}; S.scoreMatch(c, st.results[g], ann).lines.forEach(function (l) { if (l.slot) lines[l.slot] = l; }); }
    var seen = {};
    h += '<div class="rc-card"><h3>' + (isLocked ? 'Your entry order' : '3. Your entry order') + '</h3>';
    if (!isLocked) h += '<p class="rc-hint">Tap a spot to aim the next name at it. Tap one spot and then another to swap them.</p>';
    h += '<ol class="rc-grid">';
    c.slots.forEach(function (n, i) {
      var k = S.norm(n), dup = n && seen[k]; if (n) seen[k] = 1;
      var isAnn = n && S.has(ann, n), l = lines && lines[i + 1];
      h += '<li class="rc-slot' + (st.sel === i ? ' is-sel' : '') + (dup ? ' is-dup' : '') + '">';
      h += '<button type="button" class="rc-slot-main" data-slot="' + i + '"' + (isLocked ? ' disabled' : '') + ' aria-label="Spot ' + (i + 1) + (n ? ': ' + esc(n) : ', empty') + '">';
      h += '<span class="rc-num">' + (i + 1) + '</span><span class="rc-name' + (n ? '' : ' is-blank') + '">' + (n ? esc(n) : 'Open') + '</span>';
      if (l) h += '<span class="rc-tag' + (l.pts ? ' is-ann' : '') + '">' + (l.pts ? '+' + l.pts : esc(l.why)) + '</span>';
      else if (n) h += '<span class="rc-tag' + (isAnn ? ' is-ann' : '') + '">' + (isAnn ? 'Announced' : 'Surprise') + '</span>';
      h += '</button>';
      if (n && !isLocked) h += '<button type="button" class="rc-x" data-remove="' + i + '" aria-label="Remove ' + esc(n) + '">×</button>';
      h += '</li>';
    });
    h += '</ol></div>';

    // Bonus picks
    var names = c.slots.filter(Boolean).slice().sort(function (a, b) { return a.localeCompare(b); });
    h += '<div class="rc-card"><h3>' + (isLocked ? 'Your bonus picks' : '4. Bonus picks') + '</h3>';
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
      h += '<div class="rc-card"><h3>5. Lock it in</h3><div class="rc-bar"><i style="width:' + Math.round((100 * total) / (SIZE * 2)) + '%"></i></div>';
      h += '<p class="rc-hint">' + total + ' of ' + SIZE * 2 + ' spots placed across both matches. You can save and come back to change your card until the bell.</p>';
      var probs = [];
      MATCHES.forEach(function (m) { if (sums[m[0]].started && !sums[m[0]].v.ok) sums[m[0]].v.problems.forEach(function (p) { probs.push(m[1] + ': ' + p); }); });
      if (!sums.mens.started && !sums.womens.started) probs.push('Fill in at least one match.');
      if (probs.length) h += '<ul class="rc-problems">' + probs.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
      h += '<div class="rc-two" style="margin-top:12px"><div class="rc-field"><label for="rc-name">Your name</label><input class="rc-input" id="rc-name" maxlength="30" autocomplete="nickname" value="' + esc(st.name || '') + '"></div>';
      h += '<div class="rc-field"><label for="rc-pin">4 digit PIN (keeps your card yours)</label><input class="rc-input" id="rc-pin" maxlength="4" inputmode="numeric" autocomplete="off" value="' + esc(st.pin || '') + '"></div></div>';
      h += '<div class="rc-row" style="margin-top:12px"><button type="button" class="rc-btn is-gold" id="rc-save"' + (probs.length || st.saving ? ' disabled' : '') + '>' + (st.saving ? 'Saving…' : 'Save my card') + '</button><button type="button" class="rc-btn" id="rc-mine">Load my saved card</button></div>';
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
      w.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } };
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
      h += '<p class="rc-msg is-info">' + st.pickers.length + (st.pickers.length === 1 ? ' card is' : ' cards are') + ' in. Picks stay hidden until the bell so nobody can copy.</p><div class="rc-chips" style="margin-top:12px">';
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
            h += '<p style="margin:6px 0;color:#D4A83C;font-weight:700">' + m[1] + ': ' + sc.grid + ' from the entry order, ' + sc.bonus + ' from bonus picks</p><div class="rc-lines">';
            sc.lines.forEach(function (l) {
              h += '<div><span>' + (l.slot ? '#' + l.slot + ' ' : esc(l.bonus) + ': ') + esc(l.name) + ' <span class="rc-status">' + esc(l.why) + '</span></span><span class="pts' + (l.pts ? '' : ' zero') + '">' + (l.pts ? '+' + l.pts : '0') + '</span></div>';
            });
            h += '</div>';
          });
          h += '</td></tr>';
        }
      });
      h += '</tbody></table></div><p class="rc-hint" style="margin-top:10px">Tap a name to see where the points came from. Ties are broken by the closest match length guess.</p>';
    }
    h += '<div class="rc-row" style="margin-top:12px"><button type="button" class="rc-btn" id="rc-refresh">Refresh</button><span class="rc-status" id="rc-refreshed">Updated ' + esc(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })) + '</span></div>';
    host.innerHTML = h;
    host.querySelectorAll('[data-row]').forEach(function (b) { b.onclick = function () { var n = S.rank(st.pickers, st.results)[+b.dataset.row].name; st.openRow = st.openRow === n ? null : n; renderBoard(); }; });
    $('rc-refresh').onclick = function () { load(); };
  }

  // ── commissioner ─────────────────────────────────────────────
  function pushResults(note) {
    st.results.rev = (st.results.rev || 0) + 1;
    var want = st.results.rev;
    st.saveState = 'Saving…'; renderAdminStatus();
    api.saveResultsPost({ results: st.results, adminPin: st.admin.pin }, function (res) {
      if (res.error) { st.saveState = 'Not saved: no connection. Your last change is still on this screen.'; renderAdminStatus(); return; }
      var tries = 0;
      (function check() {
        api.load(function (data) {
          tries++;
          if (!data.error && data.results && (data.results.rev || 0) >= want) {
            st.pickers = data.pickers || st.pickers; st.hidden = !!data.picksHidden;
            st.saveState = (note || 'Saved') + ' at ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
            renderAdminStatus(); renderBoard(); renderCountdown(); return;
          }
          if (tries < 4) { setTimeout(check, 1500); return; }
          st.saveState = 'Not confirmed by the server. Check the commissioner PIN and your connection, then make the change again.';
          renderAdminStatus();
        });
      })();
    });
  }
  function renderAdminStatus() { var e = $('rc-admin-status'); if (e) e.textContent = st.saveState; }
  function inRing(g) { var r = rmatch(g), outs = r.out.map(function (o) { return o.n; }); return r.order.filter(function (n) { return !S.has(outs, n); }); }
  function localInput(ts) { if (!ts) return ''; var d = new Date(ts), p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }

  function enter(g, typed) {
    var r = rmatch(g), name = canonical(g, typed);
    if (!name) return 'Type or tap a name.';
    if (S.has(r.order, name)) return name + ' is already in at #' + (r.order.map(S.norm).indexOf(S.norm(name)) + 1) + '.';
    if (r.order.length >= SIZE) return 'All ' + SIZE + ' spots are filled.';
    r.order.push(name); r.at[name] = nowSec();
    pushResults('#' + r.order.length + ' ' + name + ' saved');
    return '';
  }
  function eliminate(g, name, by) {
    var r = rmatch(g), t = r.at[name] ? Math.max(0, nowSec() - r.at[name]) : null;
    r.out.push({ n: name, by: by.slice(), t: t });
    var still = inRing(g);
    if (r.order.length >= SIZE && still.length === 1) {
      var win = still[0];
      if (r.at[win]) r.times[win] = Math.max(0, nowSec() - r.at[win]);
      var first = r.at[r.order[0]];
      if (first && !r.minutes) r.minutes = Math.max(1, Math.round((nowSec() - first) / 60));
    }
    pushResults(name + ' eliminated, saved');
  }
  function applyWiki(parsed) {
    MATCHES.forEach(function (m) {
      var rows = parsed[m[0]] || [];
      if (!rows.length) return;
      var r = rmatch(m[0]), fix = function (n) { return canonical(m[0], n); };
      r.order = rows.map(function (x) { return fix(x.name); });
      r.out = rows.filter(function (x) { return !x.winner && x.order; }).sort(function (a, b) { return a.order - b.order; }).map(function (x) { return { n: fix(x.name), by: (x.by || []).map(fix), t: x.seconds }; });
      r.times = {}; r.elimCounts = {};
      rows.forEach(function (x) { if (x.seconds != null) r.times[fix(x.name)] = x.seconds; r.elimCounts[fix(x.name)] = x.elims || 0; });
    });
  }

  function renderAdmin() {
    var host = $('rc-admin');
    if (!host) return;
    if (!st.admin.open) { host.innerHTML = '<button type="button" class="rc-btn" id="rc-admin-open">Commissioner screen</button>'; $('rc-admin-open').onclick = function () { st.admin.open = true; renderAdmin(); }; return; }
    var h = '';
    if (!st.admin.ok) {
      h += '<div class="rc-card"><h3>Commissioner</h3><div class="rc-row"><div style="flex:1;min-width:180px"><input class="rc-input" id="rc-apin" type="password" inputmode="numeric" autocomplete="off" placeholder="Commissioner PIN" aria-label="Commissioner PIN"></div><button type="button" class="rc-btn is-gold" id="rc-aunlock">Unlock</button></div>';
      if (st.admin.err) h += '<p class="rc-msg is-bad">' + esc(st.admin.err) + '</p>';
      h += '</div>';
      host.innerHTML = h;
      var go = function () {
        var pin = $('rc-apin').value;
        api.admin(pin, function (res) {
          if (res.error) st.admin.err = 'Could not reach the server.';
          else if (!res.ok) st.admin.err = 'That PIN is not right.';
          else { st.admin.ok = true; st.admin.pin = pin; st.admin.configured = res.configured !== false; st.admin.err = ''; }
          renderAdmin();
        });
      };
      $('rc-aunlock').onclick = go;
      $('rc-apin').onkeydown = function (e) { if (e.key === 'Enter') go(); };
      return;
    }

    var g = st.aMatch, r = rmatch(g), ring = inRing(g), d = S.derive(r), ann = announced(g);
    if (!st.admin.configured) h += '<p class="rc-msg is-bad">No commissioner PIN is set on the server yet, so anyone could save results. Set ADMIN_PIN in the Apps Script project (steps are in apps-script/README.md).</p>';
    h += '<p class="rc-status" id="rc-admin-status" role="status">' + esc(st.saveState) + '</p>';

    // Setup
    h += '<details class="rc-card" data-d="setup"' + (st.dopen.setup || (!lockTime() && st.dopen.setup !== false) ? ' open' : '') + '><summary style="cursor:pointer;color:#D4A83C;font-weight:700">Setup: lock time and announced entrants</summary>';
    h += '<div class="rc-two" style="margin-top:12px"><div class="rc-field"><label for="rc-lock">Cards lock at (bell time, your time zone)</label><input class="rc-input" id="rc-lock" type="datetime-local" value="' + esc(localInput(lockTime())) + '"></div>';
    h += '<div class="rc-field"><label for="rc-hide">Before the bell</label><select class="rc-select" id="rc-hide"><option value="1"' + (st.results.hidePicks !== false ? ' selected' : '') + '>Hide everyone\'s picks</option><option value="0"' + (st.results.hidePicks === false ? ' selected' : '') + '>Show everyone\'s picks</option></select></div></div>';
    h += '<div class="rc-two" style="margin-top:12px"><div class="rc-field"><label for="rc-ann-mens">Announced men, one per line</label><textarea class="rc-input" id="rc-ann-mens">' + esc(announced('mens').join('\n')) + '</textarea></div>';
    h += '<div class="rc-field"><label for="rc-ann-womens">Announced women, one per line</label><textarea class="rc-input" id="rc-ann-womens">' + esc(announced('womens').join('\n')) + '</textarea></div></div>';
    h += '<div class="rc-row" style="margin-top:12px"><button type="button" class="rc-btn is-gold" id="rc-setup-save">Save setup</button></div></details>';

    // Live
    h += '<div class="rc-toggle" role="group" aria-label="Match to score">';
    MATCHES.forEach(function (m) { var x = rmatch(m[0]); h += '<button type="button" data-amatch="' + m[0] + '" aria-pressed="' + (g === m[0]) + '">' + m[1] + '<small>' + x.order.length + ' in, ' + x.out.length + ' out</small></button>'; });
    h += '</div>';

    h += '<div class="rc-card"><h3>' + (r.order.length < SIZE ? 'Now entering #' + (r.order.length + 1) : 'All ' + SIZE + ' are in') + '</h3>';
    if (r.order.length < SIZE) {
      var waiting = ann.filter(function (n) { return !S.has(r.order, n); });
      if (waiting.length) { h += '<p class="rc-hint">Tap the announced name, or type a surprise.</p><div class="rc-chips">'; waiting.forEach(function (n) { h += '<button type="button" class="rc-chip" data-enter="' + esc(n) + '">' + esc(n) + '</button>'; }); h += '</div>'; }
      h += '<div class="rc-row" style="margin-top:12px"><div style="flex:1;min-width:200px"><input class="rc-input" id="rc-enter" list="rc-all" placeholder="Type a name" maxlength="40" autocomplete="off" aria-label="Entrant name"></div><button type="button" class="rc-btn is-gold" id="rc-enter-go">Enter #' + (r.order.length + 1) + '</button></div>';
      h += '<datalist id="rc-all">' + knownNames(g).filter(function (n) { return !S.has(r.order, n); }).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
    }
    if (st.admin.note) h += '<p class="rc-msg is-bad">' + esc(st.admin.note) + '</p>';
    h += '</div>';

    h += '<div class="rc-card"><h3>In the ring: ' + ring.length + '</h3>';
    if (st.elim) {
      h += '<p class="rc-hint">Who eliminated ' + esc(st.elim) + '? Tap everyone involved, then confirm.</p><div class="rc-chips">';
      ring.filter(function (n) { return !S.same(n, st.elim); }).forEach(function (n) { h += '<button type="button" class="rc-chip' + (S.has(st.elimBy, n) ? ' is-on' : '') + '" data-by="' + esc(n) + '">' + esc(n) + '</button>'; });
      h += '</div><div class="rc-row" style="margin-top:12px"><button type="button" class="rc-btn is-gold" id="rc-elim-ok">Confirm: ' + esc(st.elim) + ' is out</button><button type="button" class="rc-btn" id="rc-elim-cancel">Cancel</button></div>';
    } else if (!r.order.length) h += '<p class="rc-empty">Nobody has entered yet.</p>';
    else {
      h += '<ul class="rc-ring">';
      r.order.forEach(function (n, i) {
        var o = null; r.out.forEach(function (x, k) { if (S.same(x.n, n)) o = { x: x, k: k }; });
        h += '<li class="' + (o ? 'is-gone' : '') + '"><span class="rc-num">' + (i + 1) + '</span><span class="who">' + esc(n) + (o ? ' <span class="rc-status">out ' + (o.k + 1) + (o.x.by.length ? ', by ' + esc(o.x.by.join(' and ')) : '') + (o.x.t != null ? ', ' + clock(o.x.t) : '') + '</span>' : '') + '</span>';
        if (!o && !(d.complete && S.same(d.winner, n))) h += '<button type="button" class="rc-btn" data-elim="' + esc(n) + '">Eliminate</button>';
        if (d.complete && S.same(d.winner, n)) h += '<span class="rc-chip is-on">Winner</span>';
        h += '</li>';
      });
      h += '</ul>';
    }
    h += '<div class="rc-row" style="margin-top:12px"><button type="button" class="rc-btn" id="rc-undo-out"' + (r.out.length ? '' : ' disabled') + '>Undo last elimination</button><button type="button" class="rc-btn" id="rc-undo-in"' + (r.order.length && !S.has(r.out.map(function (o) { return o.n; }), r.order[r.order.length - 1]) ? '' : ' disabled') + '>Undo last entrant</button></div></div>';

    // Answers and overrides
    var man = r.manual || {};
    h += '<details class="rc-card" data-d="answers"' + (st.dopen.answers ? ' open' : '') + '><summary style="cursor:pointer;color:#D4A83C;font-weight:700">Answers and manual fixes</summary><p class="rc-hint" style="margin-top:10px">Worked out from the log above. Type in a box only to overrule it. Separate ties with a comma.</p><div class="rc-fields">';
    [['winner', 'Winner', d.winner], ['runnerup', 'Runner up', d.runnerup], ['final4', 'Final four', d.final4.join(', ')], ['elims', 'Most eliminations', d.elims.join(', ')], ['longest', 'Iron Man', d.longest.join(', ')], ['shortest', 'Santino', d.shortest.join(', ')], ['firstout', 'First one out', d.firstout]].forEach(function (f) {
      var val = Array.isArray(man[f[0]]) ? man[f[0]].join(', ') : (man[f[0]] || '');
      h += '<div class="rc-field"><label for="rc-m-' + f[0] + '">' + f[1] + '</label><input class="rc-input" id="rc-m-' + f[0] + '" data-manual="' + f[0] + '" value="' + esc(val) + '" placeholder="' + esc(f[2] || 'Not known yet') + '"></div>';
    });
    h += '<div class="rc-field"><label for="rc-m-minutes">Match length in minutes</label><input class="rc-input" id="rc-m-minutes" type="number" min="1" max="180" value="' + esc(r.minutes || '') + '"></div></div>';
    h += '<div class="rc-row" style="margin-top:12px"><button type="button" class="rc-btn is-gold" id="rc-manual-save">Save answers</button></div></details>';

    // Wikipedia
    h += '<details class="rc-card" data-d="wiki"' + (st.dopen.wiki ? ' open' : '') + '><summary style="cursor:pointer;color:#D4A83C;font-weight:700">Pull the full log from Wikipedia</summary><p class="rc-hint" style="margin-top:10px">Fills entry order, eliminations, times and elimination counts for both matches from the event\'s Wikipedia page. It replaces what is logged above, so use it once the page has the tables (usually within hours of the show).</p>';
    h += '<div class="rc-row"><div style="flex:1;min-width:200px"><input class="rc-input" id="rc-wiki-page" value="' + esc(EV.wikiPage || '') + '" aria-label="Wikipedia page title"></div><button type="button" class="rc-btn" id="rc-wiki-go">Check Wikipedia</button></div>';
    if (st.wiki) {
      if (st.wiki.busy) h += '<p class="rc-msg is-info">Checking…</p>';
      else if (!st.wiki.ok) h += '<p class="rc-msg is-bad">' + (st.wiki.error === 'bad-page' ? 'The page title has to look like Royal_Rumble_(2027).' : 'No entry tables found on that page yet.') + '</p>';
      else h += '<p class="rc-msg is-ok">Found ' + st.wiki.mens.length + ' men and ' + st.wiki.womens.length + ' women.</p><div class="rc-row" style="margin-top:10px"><button type="button" class="rc-btn is-gold" id="rc-wiki-apply">Replace the log with this</button></div>';
    }
    h += '</details>';
    h += '<div class="rc-row"><button type="button" class="rc-btn is-danger" id="rc-reset">' + (st.confirmReset ? 'Tap again to wipe this match' : 'Reset this match') + '</button></div>';

    host.innerHTML = h;
    wireAdmin();
  }

  function wireAdmin() {
    var host = $('rc-admin'), g = st.aMatch, r = rmatch(g);
    host.querySelectorAll('details[data-d]').forEach(function (d) { d.addEventListener('toggle', function () { st.dopen[d.dataset.d] = d.open; }); });
    host.querySelectorAll('[data-amatch]').forEach(function (b) { b.onclick = function () { st.aMatch = b.dataset.amatch; st.elim = null; st.elimBy = []; st.admin.note = ''; st.confirmReset = false; renderAdmin(); }; });
    host.querySelectorAll('[data-enter]').forEach(function (b) { b.onclick = function () { st.admin.note = enter(g, b.dataset.enter); renderAdmin(); }; });
    var inp = $('rc-enter');
    if (inp) {
      var go = function () { st.admin.note = enter(g, inp.value); renderAdmin(); var again = $('rc-enter'); if (again) again.focus(); };
      $('rc-enter-go').onclick = go;
      inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    }
    host.querySelectorAll('[data-elim]').forEach(function (b) { b.onclick = function () { st.elim = b.dataset.elim; st.elimBy = []; renderAdmin(); }; });
    host.querySelectorAll('[data-by]').forEach(function (b) {
      b.onclick = function () {
        var n = b.dataset.by, i = st.elimBy.map(S.norm).indexOf(S.norm(n));
        if (i >= 0) st.elimBy.splice(i, 1); else st.elimBy.push(n);
        renderAdmin();
      };
    });
    if ($('rc-elim-ok')) $('rc-elim-ok').onclick = function () { var n = st.elim, by = st.elimBy; st.elim = null; st.elimBy = []; eliminate(g, n, by); renderAdmin(); };
    if ($('rc-elim-cancel')) $('rc-elim-cancel').onclick = function () { st.elim = null; st.elimBy = []; renderAdmin(); };
    $('rc-undo-out').onclick = function () { var o = r.out.pop(); if (o) { r.times = r.times || {}; inRing(g).forEach(function (n) { delete r.times[n]; }); pushResults('Undo saved'); } renderAdmin(); };
    $('rc-undo-in').onclick = function () { var n = r.order.pop(); if (n) { delete r.at[n]; pushResults('Undo saved'); } renderAdmin(); };
    $('rc-setup-save').onclick = function () {
      var v = $('rc-lock').value, t = v ? new Date(v) : null;
      st.results.lockAt = t && !isNaN(t.getTime()) ? t.toISOString() : '';
      st.results.hidePicks = $('rc-hide').value === '1';
      var list = function (id) { var seen = {}; return $(id).value.split('\n').map(tidy).filter(function (n) { var k = S.norm(n); if (!k || seen[k]) return false; seen[k] = 1; return true; }); };
      st.results.announced = { mens: list('rc-ann-mens'), womens: list('rc-ann-womens') };
      pushResults('Setup saved'); renderAll();
    };
    $('rc-manual-save').onclick = function () {
      var man = {};
      host.querySelectorAll('[data-manual]').forEach(function (i) {
        var k = i.dataset.manual, v = i.value.trim();
        if (!v) return;
        man[k] = (k === 'winner' || k === 'runnerup' || k === 'firstout') ? canonical(g, v) : v.split(',').map(function (x) { return canonical(g, x); }).filter(Boolean);
      });
      r.manual = man;
      var mins = +$('rc-m-minutes').value; r.minutes = mins > 0 ? Math.round(mins) : '';
      pushResults('Answers saved'); renderAdmin();
    };
    $('rc-wiki-go').onclick = function () {
      var page = $('rc-wiki-page').value.trim();
      st.wiki = { busy: true }; renderAdmin();
      api.wiki(page, function (res) { st.wiki = res && !res.error ? res : { ok: false }; st.wiki.mens = st.wiki.mens || []; st.wiki.womens = st.wiki.womens || []; renderAdmin(); });
    };
    if ($('rc-wiki-apply')) $('rc-wiki-apply').onclick = function () { applyWiki(st.wiki); st.wiki = null; pushResults('Wikipedia log saved'); renderAdmin(); };
    $('rc-reset').onclick = function () {
      if (!st.confirmReset) { st.confirmReset = true; renderAdmin(); return; }
      st.confirmReset = false; st.results[g] = {}; pushResults('Match reset, saved'); renderAdmin();
    };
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

  function renderAll() { renderCard(); renderBoard(); if (st.admin.open) renderAdmin(); else renderAdmin(); renderCountdown(); }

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
      if (!locked() || st.admin.ok || document.hidden) return;
      var done = S.derive(st.results.mens || {}).complete && S.derive(st.results.womens || {}).complete;
      if (!done) load();
    }, 30000);
  });

  window.RumbleCard = { state: st, reload: load };
})();
