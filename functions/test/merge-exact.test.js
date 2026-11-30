'use strict';
// merge.js on small hand-built inputs: the reporting-count rules of the legacy (pre-D1) path, the
// reporting inference's edge cases, the early totals' REP / DEM / GEN caps, and the optional-chaining
// guards in splitEarly / markUnsplitWriteIns. Added with the mutation run (layer 5) after the
// write-in / early-split work of Nov 2026; the real-file suites do not reach these corners.
const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeParsedData, inferReported, splitEarly, markUnsplitWriteIns, earlyTotals } = require('../src/merge');
const { LEGACY, FIXES } = require('../src/parse');

/** A minimal parseRows()-shaped file with the given contests: { title, rep, tot, status: {precinct: bool}, cands: {name: {precinct: votes}} }. */
function file(contests, extra = {}) {
  const precincts = new Set();
  const raw = new Map();
  for (const c of contests) {
    const candidates = new Map();
    for (const [name, pv] of Object.entries(c.cands)) {
      for (const p of Object.keys(pv)) precincts.add(p);
      candidates.set(name, { name, party: '', votes: Object.values(pv).reduce((a, b) => a + b, 0), precinctVotes: new Map(Object.entries(pv)), ...(c.writeIns?.includes(name) ? { writeIn: true } : {}) });
    }
    raw.set(c.title, {
      voteFor: 'VOTE FOR 1', csvPrecinctsReporting: c.rep, csvPrecinctsTotal: c.tot, candidates,
      precinctsStatusMap: new Map(Object.entries(c.status ?? {})),
    });
    for (const p of Object.keys(c.status ?? {})) precincts.add(p);
  }
  return {
    electionTitle: 'T', electionDate: 'D', county: 'C', statusLabel: 'S', totalVoters: 1000, totalBallots: 100,
    ballotsRep: 0, ballotsDem: 0, ballotsGen: 0,
    precinctStats: new Map([...precincts].map((name) => [name, { name, voters: 100, ballots: 10 }])),
    contestsRaw: raw, ...extra,
  };
}
const by = (data, title) => data.contests.find((c) => c.title === title);
const flags = (c) => Object.fromEntries(c.precinctsStatus.map((p) => [p.name, p.reported]));

test('legacy path: a contest at its total counts every precinct as reported; short of it, it keeps the flagged count', () => {
  const ed = file([{ title: 'A', rep: 3, tot: 3, status: { P1: true, P2: false, P3: false }, cands: { Ann: { P1: 5, P2: 0, P3: 0 } } },
    { title: 'B', rep: 0, tot: 3, status: { P1: true, P2: true, P3: false }, cands: { Bob: { P1: 5, P2: 5, P3: 0 } } },
    { title: 'C', rep: 1, tot: 3, status: { P1: false, P2: false, P3: false }, cands: { Cy: { P1: 1, P2: 0, P3: 0 } } }]);
  const { data } = mergeParsedData(null, ed, { fixes: LEGACY });
  const a = by(data, 'A');
  assert.deepEqual([a.precinctsReporting, a.precinctsTotal, flags(a)], [3, 3, { P1: true, P2: true, P3: true }], 'equal is complete');
  // overall is complete (3 of 3): the legacy rule completes every contest, B and C too
  for (const t of ['B', 'C']) assert.deepEqual([by(data, t).precinctsReporting, flags(by(data, t))], [3, { P1: true, P2: true, P3: true }], t);
  assert.deepEqual([data.overallPrecinctsReporting, data.overallPrecinctsTotal], [3, 3]);
});

test('legacy path: below the total nothing is completed; the flagged precincts raise a lower file count', () => {
  const ed = file([{ title: 'A', rep: 1, tot: 4, status: { P1: true, P2: true, P3: false, P4: false }, cands: { Ann: { P1: 5, P2: 5, P3: 0, P4: 0 } } },
    { title: 'B', rep: 2, tot: 4, status: { P1: true, P2: false, P3: false, P4: false }, cands: { Bob: { P1: 5, P2: 0, P3: 0, P4: 0 } } }]);
  const { data } = mergeParsedData(null, ed, { fixes: LEGACY });
  const a = by(data, 'A');
  assert.deepEqual([a.precinctsReporting, flags(a)], [2, { P1: true, P2: true, P3: false, P4: false }], 'flags say 2, the file said 1');
  const b = by(data, 'B');
  assert.deepEqual([b.precinctsReporting, flags(b)], [2, { P1: true, P2: false, P3: false, P4: false }], 'the file count stands when it is higher');
  assert.deepEqual([data.overallPrecinctsReporting, data.overallPrecinctsTotal], [2, 4]);
});

test('legacy path: a contest with no precincts (0 of 0) completes nothing, in the contest or overall', () => {
  const ed = file([{ title: 'A', rep: 0, tot: 0, status: { P1: false, P2: false }, cands: { Ann: { P1: 1, P2: 0 } } }]);
  const { data } = mergeParsedData(null, ed, { fixes: LEGACY });
  const a = by(data, 'A');
  assert.deepEqual([a.precinctsReporting, a.precinctsTotal, flags(a)], [0, 0, { P1: false, P2: false }]);
  assert.deepEqual([data.overallPrecinctsReporting, data.overallPrecinctsTotal], [0, 0]);
});

test('legacy path: an Early-only merge never completes a contest', () => {
  const early = file([{ title: 'A', rep: 3, tot: 3, status: { P1: true, P2: true, P3: true }, cands: { Ann: { P1: 5, P2: 5, P3: 5 } } }]);
  const { data } = mergeParsedData(early, null, { fixes: LEGACY });
  assert.equal(by(data, 'A').precinctsReporting, 0);
  assert.deepEqual(Object.values(flags(by(data, 'A'))), [false, false, false]);
});

test('inferReported: a precinct the candidate has no entry for does not count as changed or non-zero', () => {
  const edC = { precinctsStatusMap: new Map([['P1', false]]), candidates: new Map([['Ann', { precinctVotes: new Map() }]]) };
  const earlyC = { candidates: new Map([['Ann', { precinctVotes: new Map([['P1', 3]]) }]]) };
  assert.deepEqual([...inferReported(edC, earlyC)], []);
  // with an entry that differs from the Early file's it is reported
  edC.candidates.get('Ann').precinctVotes.set('P1', 4);
  assert.deepEqual([...inferReported(edC, earlyC)], ['P1']);
});

test('earlyTotals: REP / DEM / GEN ballots are the Early file\'s, capped at the cumulative ones, missing counts as 0', () => {
  const split = { ballots: { A: 3, B: 4 }, contests: [[{ A: 2 }]] };
  const data = (o) => ({ totalBallots: 100, contests: [{ candidates: [{ votes: 9 }] }], ...o });
  const t = (early, d) => earlyTotals({ ballotsRep: 0, ballotsDem: 0, ballotsGen: 0, ...early }, split, data(d));
  assert.deepEqual(t({ ballotsRep: 5, ballotsDem: 6, ballotsGen: 7 }, { ballotsRep: 50, ballotsDem: 60, ballotsGen: 70 }), { ballots: 7, ballotsRep: 5, ballotsDem: 6, ballotsGen: 7, contests: [[2]] }, 'early below cumulative');
  const capped = t({ ballotsRep: 50, ballotsDem: 60, ballotsGen: 70 }, { ballotsRep: 5, ballotsDem: 6, ballotsGen: 7 });
  assert.deepEqual([capped.ballotsRep, capped.ballotsDem, capped.ballotsGen], [5, 6, 7], 'capped at the cumulative');
  const noData = t({ ballotsRep: 5, ballotsDem: 6, ballotsGen: 7 }, {});
  assert.deepEqual([noData.ballotsRep, noData.ballotsDem, noData.ballotsGen], [0, 0, 0], 'no cumulative count');
  const zeroData = t({ ballotsRep: 5, ballotsDem: 6, ballotsGen: 7 }, { ballotsRep: 0, ballotsDem: 0, ballotsGen: 0 });
  assert.deepEqual([zeroData.ballotsRep, zeroData.ballotsDem, zeroData.ballotsGen], [0, 0, 0]);
  const noEarly = earlyTotals({}, split, data({ ballotsRep: 5, ballotsDem: 6, ballotsGen: 7 }));
  assert.deepEqual([noEarly.ballotsRep, noEarly.ballotsDem, noEarly.ballotsGen], [0, 0, 0], 'no early count');
  assert.equal(t({}, { totalBallots: 5 }).ballots, 5, 'ballots capped at the cumulative total');
  assert.deepEqual(t({}, { contests: [{ candidates: [{ votes: 1 }] }] }).contests, [[1]], 'candidate votes capped at the cumulative votes');
});

test('splitEarly: an Early precinct the ED file does not list is a mismatched pair (null), not an error', () => {
  const early = file([{ title: 'A', rep: 1, tot: 1, cands: { Ann: { Z: 4 } } }], { totalBallots: 4 });
  const ed = file([{ title: 'A', rep: 1, tot: 1, cands: { Ann: { P1: 4 } } }]);
  early.precinctStats = new Map([['Z', { name: 'Z', voters: 10, ballots: 4 }]]);
  ed.precinctStats = new Map([['P1', { name: 'P1', voters: 10, ballots: 4 }]]);
  assert.equal(splitEarly(early, ed, [{ title: 'A', candidates: [{ name: 'Ann', precinctVotes: new Map([['P1', 4]]) }] }]), null);
});

test('markUnsplitWriteIns: a write-in in a contest the Early file does not have is marked, without error', () => {
  const early = file([{ title: 'Other', rep: 1, tot: 1, cands: { Ann: { P1: 1 } } }]);
  const contests = [
    { title: 'Missing', candidates: [{ name: 'Wi', writeIn: true }, { name: 'Ann' }] },
    { title: 'Other', candidates: [{ name: 'Wi2', writeIn: true }, { name: 'Ann', writeIn: true }] },
  ];
  markUnsplitWriteIns(early, contests);
  assert.deepEqual(contests[0].candidates.map((c) => c.noEarlySplit), [true, undefined], 'only the write-in');
  assert.deepEqual(contests[1].candidates.map((c) => c.noEarlySplit), [true, undefined], 'listed by the Early file: split as usual');
});

test('the default fixes are the current ones (FIXES), all on', () => {
  assert.ok(Object.values(FIXES).every((v) => v === true));
  assert.ok(Object.values(LEGACY).every((v) => v === false));
});
