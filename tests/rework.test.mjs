import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {edgeKey} from '../src/drum.mjs';
import {hang, pull} from '../src/rig.mjs';
import {judge, measure} from '../src/winding.mjs';
import {adopt, clampEdge, openForm, previewRoute, priceEdge, sealEdge, sealedKeys, unclampEdge} from '../src/form.mjs';
import {layoutOf, parseEdge, planRework} from '../src/rework.mjs';
import {inspect, ledgerCsv, observedFromCsv, stamp} from '../src/handoff.mjs';
import {apply, readFile, reopen, writeFile} from '../src/replay.mjs';
import {ROUTES} from '../src/routes.mjs';

const longRoute = ROUTES.positive;
const SEAL = {from: [2, 1], to: [3, 1]};
const SEAL_KEY = edgeKey(SEAL.from, SEAL.to);
const CLAMPS = [[[7, 1], [0, 1]], [[0, 2], [7, 2]], [[7, 3], [0, 3]]];
const COSTLY = [[[1, 0], [2, 0]], [[2, 0], [3, 0]], [[3, 0], [4, 0]], [[4, 0], [5, 0]], [[5, 0], [6, 0]], [[6, 0], [6, 1]]];
const actual = (targets, id = 'R17') => targets.reduce(pull, hang(id));

// 已签长路 + 封边 + 夹标 + 记价之后的台面。
function sealedForm() {
  let form = {...openForm(), order: '+1', rig: actual(longRoute)};
  form = adopt(form);
  form = sealEdge(form, SEAL.from, SEAL.to);
  for (const [from, to] of COSTLY) form = priceEdge(form, from, to, 3);
  for (const [from, to] of CLAMPS) form = clampEdge(form, from, to);
  return form;
}

function planOf(form) {
  return planRework({
    route: layoutOf(form),
    sealed: form.sealed,
    clamps: form.clamps,
    costs: form.costs,
    required: 1,
  });
}

test('rework | planner reconnects around the sealed edge with least cost', () => {
  const plan = planOf(sealedForm());
  assert.deepEqual(plan.removed.map((edge) => edge.key), [SEAL_KEY, '3.1~3.2', '2.2~3.2']);
  assert.deepEqual(plan.added.map((edge) => edge.key), ['2.1~2.2']);
  assert.deepEqual([plan.length, plan.signed, plan.crossings, plan.cost], [20, 1, 3, 4]);
  assert.equal(plan.targets.length, 20);
  assert.ok(plan.kept.some((edge) => CLAMPS.some(([from, to]) => edgeKey(from, to) === edge.key)));
});

test('rework | planned route pulls cleanly and passes the +1 order under the seal', () => {
  const form = sealedForm();
  const keys = sealedKeys(form);
  const rig = planOf(form).targets.reduce((rig, peg) => pull(rig, peg, {sealed: keys}), hang('R17'));
  assert.equal(rig.steps.some((step) => step.key === SEAL_KEY), false);
  assert.equal(new Set(rig.steps.map((step) => step.key)).size, rig.steps.length);
  assert.deepEqual(
    judge(rig, '+1', keys),
    {length: 20, lifted: 9, signed: 1, crossingCount: 3, atExit: true, status: 'pass'},
  );
});

test('rework | sealed edge refuses a pull from both directions', () => {
  const sealed = [SEAL_KEY];
  const forward = actual([[1, 1], [2, 1]]);
  assert.throws(() => pull(forward, [3, 1], {sealed}), /封住/);
  const backward = actual([[1, 1], [2, 1], [2, 2], [3, 2], [3, 1]]);
  assert.throws(() => pull(backward, [2, 1], {sealed}), /封住/);
  assert.equal(pull(forward, [2, 2], {sealed}).tip.join('.'), '2.2');
});

test('rework | a clamp moved onto the sealed edge is rejected', () => {
  let form = sealedForm();
  assert.equal(form.clamps.length, 3);
  form = unclampEdge(form, CLAMPS[0][0], CLAMPS[0][1]);
  assert.equal(form.clamps.length, 2);
  assert.throws(() => clampEdge(form, SEAL.from, SEAL.to), /封边/);
  assert.throws(() => clampEdge(form, SEAL.to, SEAL.from), /封边/);
  assert.equal(form.clamps.length, 2);
});

test('rework | sealing a clamped segment and clamping a loose edge are both rejected', () => {
  let form = sealedForm();
  assert.throws(() => sealEdge(form, CLAMPS[0][0], CLAMPS[0][1]), /夹标/);
  assert.throws(() => clampEdge(form, [4, 3], [4, 4]), /实绳段/);
  assert.throws(() => clampEdge(form, [2, 1], [3, 1]), /封边/);
  assert.throws(() => sealEdge(form, [7, 4], [0, 4]), /已封住/);
  assert.throws(() => priceEdge(form, [1, 0], [2, 0], 0), /代价/);
});

test('rework | a rig still on the sealed edge cannot be adopted again', () => {
  const form = sealEdge(adopt({...openForm(), order: '+1', rig: actual(longRoute)}), SEAL.from, SEAL.to);
  assert.equal(judge(form.rig, form.order, sealedKeys(form)).status, 'sealed');
  assert.throws(() => adopt(form), /采用/);
  assert.equal(form.adopted.length, 1);
});

test('rework | unfinished or clamp-dropping work never replaces the old signature', () => {
  let form = sealedForm();
  const plan = planOf(form);
  const partial = plan.targets.slice(0, 10).reduce((rig, peg) => pull(rig, peg, {sealed: sealedKeys(form)}), hang('R17'));
  const halfway = {...form, rig: partial};
  assert.equal(judge(halfway.rig, halfway.order, sealedKeys(halfway)).status, 'waiting');
  assert.throws(() => adopt(halfway), /采用/);
  assert.equal(halfway.adopted.length, 1);
  assert.equal(halfway.adopted[0].rig.steps.length, 22);

  const dodging = actual([[2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0], [0, 0], [0, 1], [1, 1], [1, 2], [1, 3], [1, 4]]);
  assert.equal(judge(dodging, '+1', sealedKeys(form)).status, 'pass');
  assert.throws(() => adopt({...form, rig: dodging}), /夹标/);
  assert.equal(form.adopted.length, 1);
});

test('rework | adopted V2 keeps clamps, then hands off from actually pulled edges', () => {
  let form = sealedForm();
  const keys = sealedKeys(form);
  const rig = planOf(form).targets.reduce((next, peg) => pull(next, peg, {sealed: keys}), hang('R17'));
  form = adopt({...form, rig});
  const [v1, v2] = form.adopted;
  assert.equal(v1.rig.steps.length, 22);
  assert.equal(v2.rig.steps.length, 20);
  assert.deepEqual(stamp(v2), {ropeId: 'R17', endpoint: '1.4', turns: 1, lastEdge: '1.3>1.4'});

  const reading = observedFromCsv(ledgerCsv(v2));
  assert.equal(inspect(v2, reading).status, 'pass');
  const reversed = {...reading, lastEdge: '1.4>1.3'};
  assert.deepEqual(inspect(v2, reversed).differences, ['lastEdge']);
  const wrongTurns = {...reading, turns: '0'};
  assert.deepEqual(inspect(v2, wrongTurns).differences, ['turns']);
});

test('rework | the same file carries the seal and survives a round trip', () => {
  let form = sealedForm();
  const events = [
    {type: 'hang', ropeId: 'R17'},
    ...longRoute.map((peg) => ({type: 'pull', peg})),
    {type: 'order', order: '+1'},
    {type: 'adopt'},
    {type: 'seal', ...SEAL},
    ...COSTLY.map(([from, to]) => ({type: 'cost', from, to, cost: 3})),
    ...CLAMPS.map(([from, to]) => ({type: 'clamp', from, to})),
  ];
  assert.deepEqual(reopen(events).sealed, form.sealed);
  assert.deepEqual(reopen(events).clamps, form.clamps);
  const plan = planOf(form);
  events.push(
    {type: 'hang', ropeId: 'R17'},
    ...plan.targets.map((peg) => ({type: 'pull', peg})),
    {type: 'adopt'},
  );
  const {form: restored} = readFile(writeFile(events));
  assert.equal(restored.adopted.length, 2);
  assert.equal(restored.adopted[0].rig.steps.length, 22);
  assert.equal(judge(restored.rig, restored.order, sealedKeys(restored)).status, 'pass');
  assert.throws(() => apply(restored, {type: 'clamp', ...SEAL}), /封边/);
  assert.throws(() => apply(restored, {type: 'pull', peg: [3, 1]}), /封住|邻孔/);
});

test('rework | planner refuses a clamp on the sealed edge and a cut-off entry', () => {
  const route = [...longRoute];
  assert.throws(() => planRework({route, sealed: [SEAL], clamps: [{...SEAL}]}), /夹标/);
  const boxed = [
    {from: [1, 0], to: [2, 0]},
    {from: [1, 0], to: [0, 0]},
    {from: [1, 0], to: [1, 1]},
  ];
  assert.equal(planRework({route, sealed: boxed, required: 1}), null);
});

test('rework | edge specs parse and bad specs are rejected', () => {
  assert.deepEqual(parseEdge('2.1>3.1'), {from: [2, 1], to: [3, 1]});
  assert.deepEqual(parseEdge(' 7.3 > 0.3 '), {from: [7, 3], to: [0, 3]});
  assert.throws(() => parseEdge('2.1-3.1'), /格式/);
  assert.throws(() => parseEdge('9.1>3.1'), /坐标/);
});

test('rework | a preview route may not cross the sealed edge either', () => {
  const form = sealEdge({...openForm(), rig: actual(longRoute)}, SEAL.from, SEAL.to);
  assert.throws(() => previewRoute(form, 'positive', 'B17'), /封住/);
  assert.equal(previewRoute(form, 'negative', 'B17').alternative.rig.steps.length, 12);
});

test('rework | the delivered work order replays to a verified V2', () => {
  const text = readFileSync(new URL('../workorders/rework-r17-seal-2.1-3.1.json', import.meta.url), 'utf8');
  const {form, events} = readFile(text);
  assert.equal(events.filter((event) => event.type === 'seal').length, 1);
  assert.equal(form.clamps.length, 3);
  const [v1, v2] = form.adopted;
  assert.equal(v1.rig.steps.length, 22);
  assert.equal(v2.rig.steps.length, 20);
  assert.equal(judge(v2.rig, '+1', sealedKeys(form)).status, 'pass');
  assert.equal(measure(v2.rig).crossingCount, 3);
  assert.equal(inspect(v2, observedFromCsv(ledgerCsv(v2))).status, 'pass');
});
