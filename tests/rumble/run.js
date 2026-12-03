// Tests: the scoring module, fed by a results file from the Python puller.
const fs = require('fs'), path = require('path'), assert = require('assert');
const S = require('../../assets/rumble-scoring.js');
const pull = JSON.parse(fs.readFileSync(path.join(__dirname, 'results-2026.json'), 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// ---- pulled results -> derived answers ----
const men = Object.assign(S.fromPull(pull.mens), { minutes: 60 });
const d = S.derive(men);
ok(d.complete && d.winner === 'Roman Reigns', 'winner ' + d.winner);
ok(d.runnerup === 'Gunther', 'runner up ' + d.runnerup);
ok(JSON.stringify(d.final4) === JSON.stringify(['Roman Reigns', 'Gunther', 'Randy Orton', 'Logan Paul']), 'final four ' + d.final4);
ok(d.elims.length === 2 && S.has(d.elims, 'Oba Femi') && S.has(d.elims, 'Roman Reigns'), 'most eliminations tie ' + d.elims);
ok(d.longest[0] === "Je'Von Evans" && d.shortest[0] === 'Bron Breakker', 'iron man / santino ' + d.longest + ' / ' + d.shortest);
ok(d.firstout === 'Bron Breakker', 'first out');

// ---- scoring ----
const announced = ['Oba Femi', 'Bron Breakker', 'Rey Mysterio', 'Cody Rhodes', 'Roman Reigns', 'Gunther', 'Seth Rollins'];
const slots = new Array(30).fill('');
slots[0] = 'Oba Femi';        // direct hit: 10
slots[2] = 'Bron Breakker';   // announced, 1 spot off: 2 + 3
slots[9] = 'Rey Mysterio';    // announced, 6 spots off: 2
slots[4] = 'Solo Sikoa';      // surprise, 2 spots off: 5 + 3
slots[20] = 'Rusev';          // surprise, far: 5
slots[29] = 'Seth Rollins';   // announced, not in match: 0
slots[25] = 'Román Reigns';   // accent, direct hit: 10
slots[10] = 'John Cena';      // not in match: 0
const picks = { slots, winner: 'Gunther', runnerup: 'Gunther', final4: ['Randy Orton', 'Cody Rhodes'], elims: 'Roman Reigns', longest: "Je'Von Evans", shortest: 'Rusev', firstout: 'Bron Breakker', minutes: 62 };
const sc = S.scoreMatch(picks, men, announced);
ok(sc.grid === 10 + 5 + 2 + 8 + 5 + 0 + 10 + 0, 'grid ' + sc.grid);
// winner pick made final four 5, runner up correct 10, final4 Orton 5 + Rhodes 0, elims 10, longest 10, shortest 0, first out 10
ok(sc.bonus === 5 + 10 + 5 + 0 + 10 + 10 + 0 + 10, 'bonus ' + sc.bonus);
ok(S.scoreMatch(picks, { order: men.order.slice(0, 5), out: [] }, announced).bonus === 0, 'no bonus points while the match is running');
ok(S.scoreMatch({ slots: ['Oba Femi'] }, { order: ['Oba Femi'], out: [] }, announced).grid === 10, 'live scoring pays direct hits as they enter');

const v = S.validateMatch({ slots }, announced, 30);
ok(!v.ok && v.missing.length === 2 && v.filled === 8, 'validation finds missing announced names ' + JSON.stringify(v.missing));
const dup = S.validateMatch({ slots: ['Cody Rhodes', 'cody rhodes'] }, [], 2);
ok(!dup.ok && /twice/.test(dup.problems[0]), 'duplicate caught');

const rows = S.rank([{ name: 'A', picks: { mens: picks } }, { name: 'B', picks: { mens: Object.assign({}, picks, { minutes: 60 }) } }, { name: 'C', picks: { mens: { slots: [] } } }], { announced: { mens: announced }, mens: men });
ok(rows[0].name === 'B' && rows[1].name === 'A' && rows[2].name === 'C' && rows[0].place === 1 && rows[1].place === 2, 'tiebreak on match length: ' + rows.map(r => r.name + r.place));

// ---- results file from the Python puller ----
const dm = S.derive(S.fromPull(pull.mens)), dw = S.derive(S.fromPull(pull.womens));
ok(dm.complete && dm.winner === 'Roman Reigns' && dm.runnerup === 'Gunther' && dm.firstout === 'Bron Breakker', 'pulled men: ' + dm.winner + ', ' + dm.runnerup + ', ' + dm.firstout);
ok(dm.final4.join() === 'Roman Reigns,Gunther,Randy Orton,Logan Paul' && dm.elims.length === 2 && dm.longest[0] === "Je'Von Evans" && dm.shortest[0] === 'Bron Breakker', 'pulled men bonus answers');
ok(dw.complete && dw.winner === 'Liv Morgan' && dw.runnerup === 'Tiffany Stratton' && dw.firstout === 'Lola Vice' && dw.elims.join() === 'Lash Legend' && dw.longest[0] === 'Charlotte Flair' && dw.shortest[0] === 'Kairi Sane', 'pulled women: ' + JSON.stringify([dw.winner, dw.runnerup, dw.firstout, dw.elims, dw.longest, dw.shortest]));
console.log(n + ' checks passed');
