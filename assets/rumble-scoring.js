/* ========================================
   Royal Rumble scorecard: scoring + result maths.
   Pure functions. Used by the Rumble event page, the season leaderboard
   and the test file. No DOM access in here.

   Picks (per match):
     { slots: [30 names], winner, runnerup, final4: [a, b], elims, longest,
       shortest, firstout, minutes: number }
   Results (per match):
     { order: [names in entry order],
       out:   [{ n: name, by: [names], t: seconds in match or null }],  // in order eliminated
       times: { name: seconds }, elimCounts: { name: n },               // optional overrides
       minutes: total match length,
       manual: { winner, runnerup, final4: [], elims: [], longest: [], shortest: [], firstout } }
   Event results: { announced: { mens: [], womens: [] }, lockAt, mens: {...}, womens: {...} }
   ======================================== */
(function (root) {
  var POINTS = {
    direct: 10,      // right wrestler, right entry number
    surprise: 5,     // unannounced wrestler who shows up, wrong number
    guaranteed: 2,   // announced wrestler who shows up, wrong number
    near: 3,         // added when the wrong number is within 2 spots
    nearRange: 2,
    winner: 20,
    runnerup: 10,
    final4: 5,       // each Final Four pick; also paid when a Winner or Runner-up pick only makes the final four
    elims: 10,
    longest: 10,     // Iron Man
    shortest: 10,    // Santino
    firstout: 10
  };

  var ALIASES = { 'nattie': 'natalya', 'natalya neidhart': 'natalya', 'zelina': 'zelina vega', 'dom mysterio': 'dominik mysterio', 'pentagon jr': 'penta', 'rey fenix': 'rey fenix' };

  function norm(name) {
    var s = String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/["'’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    return ALIASES[s] || s;
  }
  function same(a, b) { var x = norm(a); return !!x && x === norm(b); }
  function has(list, name) { for (var i = 0; i < (list || []).length; i++) if (same(list[i], name)) return true; return false; }
  function indexOfName(list, name) { for (var i = 0; i < (list || []).length; i++) if (same(list[i], name)) return i; return -1; }

  // Everything the bonus picks are judged against, worked out from the entry and elimination log.
  function derive(match) {
    match = match || {};
    var order = (match.order || []).filter(Boolean);
    var out = match.out || [];
    var manual = match.manual || {};
    var d = { entered: order.length, eliminated: out.length, complete: false, winner: '', runnerup: '', final4: [], elims: [], longest: [], shortest: [], firstout: '', minutes: match.minutes || null };

    var outNames = out.map(function (o) { return o.n; });
    var still = order.filter(function (n) { return !has(outNames, n); });
    var full = order.length >= (match.size || 30);
    if (full && still.length === 1) {
      d.complete = true;
      d.winner = still[0];
      d.runnerup = outNames[outNames.length - 1] || '';
      d.final4 = [d.winner].concat(outNames.slice(-3).reverse());
    } else if (full && still.length <= 4) {
      d.final4 = still.slice();
    }
    d.firstout = outNames[0] || '';

    var counts = {};
    out.forEach(function (o) { (o.by || []).forEach(function (b) { var k = norm(b); if (k) counts[k] = (counts[k] || 0) + 1; }); });
    if (match.elimCounts) { counts = {}; Object.keys(match.elimCounts).forEach(function (n) { counts[norm(n)] = +match.elimCounts[n] || 0; }); }
    var best = 0;
    Object.keys(counts).forEach(function (k) { if (counts[k] > best) best = counts[k]; });
    if (best > 0) d.elims = order.filter(function (n) { return counts[norm(n)] === best; });
    d.elimCounts = counts;

    var times = {};
    out.forEach(function (o) { if (o.t != null) times[norm(o.n)] = +o.t; });
    if (match.times) Object.keys(match.times).forEach(function (n) { times[norm(n)] = +match.times[n]; });
    var timed = order.filter(function (n) { return times[norm(n)] != null; });
    if (d.complete && timed.length) {
      var hi = -1, lo = Infinity;
      timed.forEach(function (n) { var t = times[norm(n)]; if (t > hi) hi = t; if (t < lo) lo = t; });
      d.longest = timed.filter(function (n) { return times[norm(n)] === hi; });
      d.shortest = timed.filter(function (n) { return times[norm(n)] === lo; });
    }
    d.times = times;

    // Manual answers win over the worked-out ones.
    ['winner', 'runnerup', 'firstout'].forEach(function (k) { if (manual[k]) d[k] = manual[k]; });
    ['final4', 'elims', 'longest', 'shortest'].forEach(function (k) { if (manual[k] && manual[k].length) d[k] = manual[k].filter(Boolean); });
    if (manual.winner) d.complete = true;
    return d;
  }

  // Turns one match from data/<event>/results.json into the shape derive() reads.
  function fromPull(m) {
    var list = ((m && m.entrants) || []).slice().sort(function (a, b) { return a.draw - b.draw; });
    var r = { size: list.length, order: [], out: [], times: {}, elimCounts: {} };
    list.forEach(function (e) { r.order.push(e.name); r.times[e.name] = e.seconds; r.elimCounts[e.name] = e.eliminations; });
    list.filter(function (e) { return !e.winner; }).sort(function (a, b) { return a.order - b.order; })
      .forEach(function (e) { r.out.push({ n: e.name, by: e.eliminated_by || [], t: e.seconds }); });
    return r;
  }

  // Score one match. Returns { total, grid, bonus, lines: [...] } so the page can show its working.
  function scoreMatch(picks, match, announced, points) {
    var P = points || POINTS;
    picks = picks || {}; match = match || {}; announced = announced || [];
    var order = match.order || [];
    var d = derive(match);
    var lines = [], grid = 0, bonus = 0;

    (picks.slots || []).forEach(function (name, i) {
      if (!name) return;
      var at = indexOfName(order, name);
      if (at < 0) { lines.push({ slot: i + 1, name: name, pts: 0, why: order.length >= (match.size || 30) ? 'not in the match' : 'not in yet' }); return; }
      var pts, why;
      if (at === i) { pts = P.direct; why = 'direct hit'; }
      else {
        var guar = has(announced, name);
        pts = guar ? P.guaranteed : P.surprise;
        why = guar ? 'announced entrant' : 'surprise entrant';
        if (Math.abs(at - i) <= P.nearRange && P.near) { pts += P.near; why += ', within ' + P.nearRange + ' spots'; }
        why += ' (entered #' + (at + 1) + ')';
      }
      grid += pts;
      lines.push({ slot: i + 1, name: name, pts: pts, why: why });
    });

    function add(label, pick, pts, why) { bonus += pts; lines.push({ bonus: label, name: pick || '', pts: pts, why: why }); }
    var inFour = function (n) { return has(d.final4, n); };
    if (picks.winner) {
      if (d.winner && same(picks.winner, d.winner)) add('Winner', picks.winner, P.winner, 'won the match');
      else if (d.complete && inFour(picks.winner)) add('Winner', picks.winner, P.final4, 'made the final four');
      else add('Winner', picks.winner, 0, d.complete ? 'did not win' : 'pending');
    }
    if (picks.runnerup) {
      if (d.runnerup && d.complete && same(picks.runnerup, d.runnerup)) add('Runner up', picks.runnerup, P.runnerup, 'last one eliminated');
      else if (d.complete && inFour(picks.runnerup)) add('Runner up', picks.runnerup, P.final4, 'made the final four');
      else add('Runner up', picks.runnerup, 0, d.complete ? 'missed' : 'pending');
    }
    (picks.final4 || []).forEach(function (n, i) {
      if (!n) return;
      var dup = i > 0 && same(n, picks.final4[0]);
      add('Final four', n, !dup && d.final4.length >= 4 && inFour(n) ? P.final4 : 0, d.final4.length >= 4 ? (inFour(n) ? 'made the final four' : 'missed') : 'pending');
    });
    [['elims', 'Most eliminations'], ['longest', 'Iron Man (longest time)'], ['shortest', 'Santino (shortest time)']].forEach(function (pair) {
      var k = pair[0];
      if (!picks[k]) return;
      var known = d.complete && d[k].length;
      add(pair[1], picks[k], known && has(d[k], picks[k]) ? P[k] : 0, known ? (has(d[k], picks[k]) ? 'correct' : 'it was ' + d[k].join(' and ')) : 'pending');
    });
    if (picks.firstout) add('First one out', picks.firstout, d.firstout && same(picks.firstout, d.firstout) ? P.firstout : 0, d.firstout ? (same(picks.firstout, d.firstout) ? 'correct' : 'it was ' + d.firstout) : 'pending');
    return { total: grid + bonus, grid: grid, bonus: bonus, lines: lines, derived: d };
  }

  // Score a whole card (men's and women's). tiebreak: distance from the real match lengths, lower is better.
  function scoreCard(picks, results, points) {
    picks = picks || {}; results = results || {};
    var ann = results.announced || {};
    var m = scoreMatch(picks.mens, results.mens, ann.mens, points);
    var w = scoreMatch(picks.womens, results.womens, ann.womens, points);
    var tb = 0, hasTb = false;
    [['mens', m], ['womens', w]].forEach(function (pair) {
      var guess = picks[pair[0]] && picks[pair[0]].minutes, real = results[pair[0]] && results[pair[0]].minutes;
      if (guess != null && guess !== '' && real) { tb += Math.abs(+guess - +real); hasTb = true; }
    });
    return { total: m.total + w.total, mens: m, womens: w, tiebreak: hasTb ? tb : null };
  }

  function rank(pickers, results, points) {
    var rows = (pickers || []).map(function (p) { var s = scoreCard(p.picks, results, points); return { name: p.name, saved: p.saved, score: s }; });
    rows.sort(function (a, b) {
      if (b.score.total !== a.score.total) return b.score.total - a.score.total;
      var ta = a.score.tiebreak, tb = b.score.tiebreak;
      if (ta == null && tb == null) return a.name.localeCompare(b.name);
      if (ta == null) return 1; if (tb == null) return -1;
      return ta - tb;
    });
    rows.forEach(function (r, i) {
      var prev = rows[i - 1];
      r.place = prev && prev.score.total === r.score.total && prev.score.tiebreak === r.score.tiebreak ? prev.place : i + 1;
    });
    return rows;
  }

  // What a card still needs before it can be saved.
  function validateMatch(picks, announced, size) {
    var problems = [], seen = {}, slots = (picks && picks.slots) || [];
    size = size || 30;
    for (var i = 0; i < size; i++) {
      var n = slots[i];
      if (!n) continue;
      var k = norm(n);
      if (seen[k]) problems.push(n + ' is on the card twice (#' + seen[k] + ' and #' + (i + 1) + ')');
      seen[k] = i + 1;
    }
    var missing = (announced || []).filter(function (a) { return !seen[norm(a)]; });
    if (missing.length) problems.push('Announced entrants not placed yet: ' + missing.join(', '));
    var filled = Object.keys(seen).length;
    if (filled < size) problems.push((size - filled) + ' of ' + size + ' spots are empty');
    return { ok: !problems.length, problems: problems, missing: missing, filled: filled };
  }

  var api = { POINTS: POINTS, norm: norm, same: same, has: has, derive: derive, fromPull: fromPull, scoreMatch: scoreMatch, scoreCard: scoreCard, rank: rank, validateMatch: validateMatch };
  root.RumbleScoring = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
