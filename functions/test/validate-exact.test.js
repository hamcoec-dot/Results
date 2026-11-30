'use strict';
// validate.js: the exact error (path and wording) for each kind of corruption, plus the boundaries
// (12 vs 13 hex characters, 63 / 64 / 65-character hashes, the last valid precinct index). The
// regex-only checks in validate.test.js let a changed path or message through; these pin them.
// Added with the mutation run (layer 5) after the write-in / early-split work of Nov 2026.
const test = require('node:test');
const assert = require('node:assert/strict');
const { caseInputs } = require('./helpers/fixtures');
const { buildResults } = require('../src/pipeline');
const { validateFile, validateSet, MAX_ERRORS } = require('../src/validate');

const FILES = ['summary.json', 'reporting.json', 'precincts.json'];
const base = () => {
  const { early, ed } = caseInputs('samples-92-04-10-reporting');
  const r = buildResults({ early, ed }, { lastUpdated: 'x' });
  return Object.fromEntries(FILES.map((f) => [f, JSON.parse(r.outputs.files[f])]));
};
const errs = (file, mutate) => { const d = base()[file]; mutate(d); return validateFile(file, d).errors; };

test('the base files are valid and carry the optional early blocks the tests below corrupt', () => {
  const f = base();
  for (const n of FILES) assert.deepEqual(validateFile(n, f[n]).errors, [], n);
  assert.ok(f['precincts.json'].earlyByPrecinct && f['summary.json'].latest.earlyTotals);
});

test('dataVersion is exactly 12 lowercase hex characters (metadata and manifest)', () => {
  const meta = (v) => errs('summary.json', (d) => { d.metadata.dataVersion = v; });
  assert.deepEqual(meta('0123456789ab'), []);
  for (const bad of ['0123456789a', '0123456789abc', '0123456789aB', 'x0123456789ab', '0123456789abx', 7, null]) {
    assert.deepEqual(meta(bad), ['metadata.dataVersion: expected 12 hex characters'], String(bad));
  }
  const m = (v) => validateFile('manifest.json', { dataVersion: v, updatedAt: 'x', files: {} }).errors;
  assert.deepEqual(m('0123456789ab'), []);
  for (const bad of ['0123456789a', '0123456789abc', 'x0123456789ab', '0123456789abx', 7]) assert.deepEqual(m(bad), ['dataVersion: expected 12 hex characters'], String(bad));
});

test('manifest file hashes are exactly 64 lowercase hex characters', () => {
  const h = (v) => validateFile('manifest.json', { dataVersion: '0123456789ab', updatedAt: 'x', files: { 'a.json': v } }).errors;
  assert.deepEqual(h('a'.repeat(64)), []);
  for (const bad of ['a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'x' + 'a'.repeat(64), 'a'.repeat(64) + 'x', 5]) assert.deepEqual(h(bad), ['files.a.json: expected a sha256'], String(bad).slice(0, 8));
  assert.deepEqual(validateFile('manifest.json', { dataVersion: '0123456789ab', updatedAt: 3, files: [] }).errors, ['updatedAt: expected text', 'files: expected an object']);
});

test('metadata, config and counts name the exact path', () => {
  assert.deepEqual(errs('summary.json', (d) => { d.metadata.county = 4; }), ['metadata.county: expected text']);
  assert.deepEqual(errs('summary.json', (d) => { d.config = []; }), ['config: expected an object']);
  assert.deepEqual(errs('summary.json', (d) => { d.latest.totalVoters = 1.5; }), ['latest.totalVoters: expected a whole number >= 0, got 1.5']);
  assert.deepEqual(errs('summary.json', (d) => { d.latest.totalVoters = -1; }), ['latest.totalVoters: expected a whole number >= 0, got -1']);
  assert.deepEqual(errs('summary.json', (d) => { d.latest.totalVoters = 0; }), []);
  for (const k of ['totalVoters', 'totalBallots', 'ballotsRep', 'ballotsDem', 'ballotsGen', 'earlyBallotsCast', 'earlyVotingTotal']) {
    assert.deepEqual(errs('summary.json', (d) => { d.latest[k] = 'x'; }), [`latest.${k}: expected a whole number >= 0, got "x"`], k);
  }
  assert.deepEqual(errs('summary.json', (d) => { d.latest.turnoutPercent = -0.5; }), ['latest.turnoutPercent: expected a percentage >= 0, got -0.5']);
  assert.deepEqual(errs('summary.json', (d) => { d.latest.turnoutPercent = 0; }), []);
});

test('contest precinct counts: reporting may equal but not exceed the total', () => {
  const at = (rep, tot) => errs('summary.json', (d) => { Object.assign(d.latest.contests[0], { precinctsReporting: rep, precinctsTotal: tot }); });
  assert.deepEqual(at(5, 5), []);
  assert.deepEqual(at(6, 5), ['latest.contests[0]: precincts reporting 6 is more than the total 5']);
  assert.deepEqual(at('x', 5), ['latest.contests[0].precinctsReporting: expected a whole number >= 0, got "x"']);
  assert.deepEqual(at(5, 'x'), ['latest.contests[0].precinctsTotal: expected a whole number >= 0, got "x"']);
  const ov = (rep, tot) => errs('summary.json', (d) => { d.latest.overallPrecinctsReporting = rep; d.latest.overallPrecinctsTotal = tot; });
  assert.deepEqual(ov(92, 92), []);
  assert.deepEqual(ov(93, 92), ['latest: overall precincts reporting is more than the total']);
  assert.deepEqual(ov('x', 92), ['latest.overallPrecinctsReporting: expected a whole number >= 0, got "x"']);
  assert.deepEqual(ov(5, 'x'), ['latest.overallPrecinctsTotal: expected a whole number >= 0, got "x"']);
});

test('candidate flags: writeIn must be true, noEarlySplit only true and only on a write-in', () => {
  const cand = (fn) => errs('summary.json', (d) => fn(d.latest.contests[0].candidates[0]));
  assert.deepEqual(cand((c) => { c.writeIn = true; }), []);
  assert.deepEqual(cand((c) => { c.writeIn = false; }), ['latest.contests[0].candidates[0].writeIn: must be true when present']);
  assert.deepEqual(cand((c) => { c.writeIn = 1; }), ['latest.contests[0].candidates[0].writeIn: must be true when present']);
  assert.deepEqual(cand((c) => { c.writeIn = true; c.noEarlySplit = true; }), []);
  const bad = ['latest.contests[0].candidates[0].noEarlySplit: must be true, and only on a write-in'];
  assert.deepEqual(cand((c) => { c.noEarlySplit = true; }), bad, 'not a write-in');
  assert.deepEqual(cand((c) => { c.writeIn = true; c.noEarlySplit = false; }), bad);
  assert.deepEqual(cand((c) => { c.writeIn = true; c.noEarlySplit = 1; }), bad);
  assert.deepEqual(cand((c) => { c.noEarlySplit = false; }), bad);
});

test('duplicate names are reported once per repeat, and only for the same name', () => {
  const dup = errs('summary.json', (d) => { const c = d.latest.contests[0]; c.candidates[1].name = c.candidates[0].name; });
  assert.equal(dup.length >= 1 && dup[0].startsWith('latest.contests[0].candidates[1]: duplicate candidate '), true, dup[0]);
  assert.deepEqual(errs('summary.json', (d) => { d.latest.contests[1].title = d.latest.contests[0].title; }).filter((e) => /duplicate contest/.test(e)), ['latest.contests[1]: duplicate contest ' + JSON.stringify(base()['summary.json'].latest.contests[0].title)]);
  // a name or title that is a property of Object.prototype is not a duplicate
  assert.deepEqual(errs('summary.json', (d) => { d.latest.contests[0].candidates[0].name = 'constructor'; }).filter((e) => /duplicate/.test(e)), []);
  assert.deepEqual(errs('summary.json', (d) => { d.latest.contests[0].title = 'toString'; }).filter((e) => /duplicate/.test(e)), []);
});

test('precinctsStatusIndexed: shape, the last valid index, and the reported-flag total', () => {
  const st = (fn) => errs('reporting.json', (d) => fn(d.latest.contests[0].precinctsStatusIndexed, d.latest.contests[0]));
  const at = 'latest.contests[0].precinctsStatusIndexed[0]';
  assert.deepEqual(st((p) => { p[0] = [91, 0]; }), [], 'the last of 92 precincts');
  assert.deepEqual(st((p) => { p[0] = [92, 0]; }), [`${at}: precinct index out of range`]);
  for (const bad of [[0], [0, 1, 1], 'x', null, [0, 2], [0, -1], [0, '1'], [0, true]]) assert.deepEqual(st((p) => { p[0] = bad; }), [`${at}: expected [index, 0|1]`], JSON.stringify(bad));
  assert.deepEqual(st((p) => { p[0] = [0, 1]; }), []);
  assert.deepEqual(st((p) => { p[0] = [-1, 0]; }), [`${at}: expected a whole number >= 0, got -1`]);
  assert.deepEqual(st((p) => { p[0] = ['a', 0]; }), [`${at}: expected a whole number >= 0, got "a"`]);
  assert.deepEqual(errs('reporting.json', (d) => { d.latest.contests[0].precinctsStatusIndexed = 'x'; }), ['latest.contests[0].precinctsStatusIndexed: expected a list']);
  assert.deepEqual(errs('reporting.json', (d) => { d.masterPrecincts = 'x'; }), ['masterPrecincts: expected a list']);
  assert.deepEqual(errs('reporting.json', (d) => { d.latest = 'x'; }), ['latest: expected an object']);
  assert.deepEqual(errs('reporting.json', (d) => { d.config = null; }), ['config: expected an object']);
  assert.deepEqual(errs('reporting.json', (d) => { delete d.metadata; }), ['metadata: expected an object']);
});

test('summary earlyTotals: exact paths for every way it can be wrong', () => {
  const et = (fn) => errs('summary.json', (d) => fn(d.latest.earlyTotals, d.latest));
  assert.deepEqual(et((e) => { e.ballots = 'x'; }), ['latest.earlyTotals.ballots: expected a whole number >= 0, got "x"']);
  for (const [k, kk] of [['ballots', 'totalBallots'], ['ballotsRep', 'ballotsRep'], ['ballotsDem', 'ballotsDem'], ['ballotsGen', 'ballotsGen']]) {
    assert.deepEqual(et((e, l) => { e[k] = l[kk] + 1; }), [`latest.earlyTotals.${k}: is more than latest.${kk}`], k);
    assert.deepEqual(et((e, l) => { e[k] = l[kk]; }), [], `${k} equal is fine`);
    assert.deepEqual(et((e) => { e[k] = -1; }), [`latest.earlyTotals.${k}: expected a whole number >= 0, got -1`], k);
  }
  assert.deepEqual(errs('summary.json', (d) => { d.latest.earlyTotals = []; }), ['latest.earlyTotals: expected an object']);
  assert.deepEqual(et((e) => { e.contests = 'x'; }), ['latest.earlyTotals.contests: expected a list']);
  const n = base()['summary.json'].latest.contests.length;
  assert.deepEqual(et((e) => { e.contests.pop(); }), [`latest.earlyTotals.contests: ${n - 1} contests, the file has ${n}`]);
  assert.deepEqual(et((e) => { e.contests[1] = 'x'; }), ['latest.earlyTotals.contests[1]: expected a list']);
  const k0 = base()['summary.json'].latest.contests[0].candidates.length;
  assert.deepEqual(et((e) => { e.contests[0].pop(); }), [`latest.earlyTotals.contests[0]: ${k0 - 1} candidates, the contest has ${k0}`]);
  assert.deepEqual(et((e) => { e.contests[0][0] = -1; }), ['latest.earlyTotals.contests[0][0]: expected a whole number >= 0, got -1']);
  assert.deepEqual(et((e, l) => { e.contests[0][2] = l.contests[0].candidates[2].votes + 1; }), ['latest.earlyTotals.contests[0][2]: is more than the candidate\'s votes']);
  assert.deepEqual(et((e, l) => { e.contests[0][2] = l.contests[0].candidates[2].votes; }), []);
});

test('precincts earlyByPrecinct: exact paths for every way it can be wrong', () => {
  const eb = (fn) => errs('precincts.json', (d) => fn(d.earlyByPrecinct, d));
  const pn = Object.keys(base()['precincts.json'].earlyByPrecinct.ballots)[0];
  const q = JSON.stringify(pn);
  assert.deepEqual(errs('precincts.json', (d) => { d.earlyByPrecinct = 'x'; }), ['earlyByPrecinct: expected an object']);
  assert.deepEqual(eb((e) => { e.ballots = []; }), ['earlyByPrecinct.ballots: expected an object']);
  assert.deepEqual(eb((e) => { e.contests = {}; }), ['earlyByPrecinct.contests: expected a list']);
  assert.deepEqual(eb((e) => { e.ballots[pn] = -1; }), [`earlyByPrecinct.ballots[${q}]: expected a whole number >= 0, got -1`]);
  const n = base()['precincts.json'].contests.length;
  assert.deepEqual(eb((e) => { e.contests.pop(); }), [`earlyByPrecinct.contests: ${n - 1} contests, the file has ${n}`]);
  assert.deepEqual(eb((e) => { e.contests[0] = 'x'; }), ['earlyByPrecinct.contests[0]: expected a list']);
  assert.deepEqual(eb((e) => { e.contests[0][1] = 'x'; }), ['earlyByPrecinct.contests[0][1]: expected an object']);
  assert.deepEqual(eb((e) => { e.contests[0][1] = null; }), ['earlyByPrecinct.contests[0][1]: expected an object']);
  assert.deepEqual(eb((e) => { e.contests[0][1] = { [pn]: -1 }; }), [`earlyByPrecinct.contests[0][1][${q}]: expected a whole number >= 0, got -1`]);
  assert.deepEqual(eb((e) => { e.contests[0][1] = { [pn]: 2.5 }; }), [`earlyByPrecinct.contests[0][1][${q}]: expected a whole number >= 0, got 2.5`]);
  assert.deepEqual(eb((e) => { e.contests[0][1] = { [pn]: 0 }; }), []);
});

test('precincts.json: precinctStats and precinctVotes name the exact path', () => {
  const pn = Object.keys(base()['precincts.json'].precinctStats)[0];
  const q = JSON.stringify(pn);
  assert.deepEqual(errs('precincts.json', (d) => { d.precinctStats[pn].voters = -1; }), [`precinctStats[${q}].voters: expected a whole number >= 0, got -1`]);
  assert.deepEqual(errs('precincts.json', (d) => { d.precinctStats[pn].turnoutPercent = 'x'; }), [`precinctStats[${q}].turnoutPercent: expected a percentage >= 0, got "x"`]);
  assert.deepEqual(errs('precincts.json', (d) => { d.precinctStats[pn] = 5; }), [`precinctStats[${q}]: expected an object`]);
  assert.deepEqual(errs('precincts.json', (d) => { d.precinctStats = []; }), ['precinctStats: expected an object']);
  assert.deepEqual(errs('precincts.json', (d) => { d.masterPrecincts = {}; }), ['masterPrecincts: expected a list']);
  assert.deepEqual(errs('precincts.json', (d) => { d.contests[0].candidates[0].precinctVotes[pn] = -1; }), [`contests[0].candidates[0].precinctVotes[${q}]: expected a whole number >= 0, got -1`]);
  assert.deepEqual(errs('precincts.json', (d) => { d.contests[0].candidates[0].precinctVotes = []; }), ['contests[0].candidates[0].precinctVotes: expected an object']);
  assert.deepEqual(errs('precincts.json', (d) => { d.contests[0].candidates[1] = null; }).filter((e) => !/add up to/.test(e)), ['contests[0].candidates[1]: expected an object', 'contests[0].candidates[1].precinctVotes: expected an object']);
  assert.deepEqual(errs('precincts.json', (d) => { delete d.metadata; }), ['metadata: expected an object']);
  assert.deepEqual(errs('precincts.json', (d) => { d.config = 1; }), ['config: expected an object']);
});

test('validateSet: reports every file under its own name and compares the manifest version', () => {
  const f = base();
  const man = { dataVersion: f['summary.json'].metadata.dataVersion, updatedAt: 'x', files: { 'a.json': 'a'.repeat(64) } };
  assert.deepEqual(validateSet(man, f).errors, []);
  f['summary.json'].latest.totalVoters = -1;
  assert.deepEqual(validateSet(man, f).errors, ['summary.json: latest.totalVoters: expected a whole number >= 0, got -1']);
  f['summary.json'].latest.totalVoters = 5;
  const g = base();
  g['reporting.json'].metadata.dataVersion = 'ffffffffffff';
  assert.deepEqual(validateSet(man, g).errors, [`reporting.json: dataVersion ffffffffffff does not match the manifest ${man.dataVersion}`]);
  assert.deepEqual(validateSet({ ...man, dataVersion: 'bad' }, { 'summary.json': base()['summary.json'] }).errors, ['manifest.json: dataVersion: expected 12 hex characters']);
  assert.deepEqual(validateSet(man, { 'nothing.json': {} }).errors, ['nothing.json: nothing.json: unknown file', `nothing.json: dataVersion undefined does not match the manifest ${man.dataVersion}`]);
});

test('an unknown file and a non-object are refused, and the error list is capped', () => {
  assert.deepEqual(validateFile('nope.json', {}).errors, ['nope.json: unknown file']);
  assert.deepEqual(validateFile('summary.json', []).errors, ['summary.json: expected a JSON object']);
  assert.deepEqual(validateFile('summary.json', null).errors, ['summary.json: expected a JSON object']);
  const d = base()['precincts.json'];
  for (const k of Object.keys(d.precinctStats)) d.precinctStats[k].voters = -1;
  const e = validateFile('precincts.json', d).errors;
  assert.equal(e.length, MAX_ERRORS);
  assert.equal(MAX_ERRORS, 50);
});
