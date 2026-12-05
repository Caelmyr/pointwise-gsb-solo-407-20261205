import test from 'node:test';
import assert from 'node:assert/strict';
import {ENTRY, EXIT, PEGS, ROPES, readEdge} from '../src/drum.mjs';
import {hang, pull, releaseLast} from '../src/rig.mjs';
import {judge, measure} from '../src/winding.mjs';
import {adopt, chooseOrder, openForm, previewRoute} from '../src/form.mjs';
import {inspect, ledgerCsv, observedFromCsv, stamp} from '../src/handoff.mjs';
import {apply, readFile, reopen, writeFile} from '../src/replay.mjs';

const direct = [[1, 1], [1, 2], [1, 3], [1, 4]];
const crossedZero = [[0, 0], [7, 0], [7, 1], [0, 1], [1, 1], [1, 2], [1, 3], [1, 4]];
const negative = [[0, 0], [7, 0], [6, 0], [5, 0], [4, 0], [3, 0], [2, 0], [2, 1], [1, 1], [1, 2], [1, 3], [1, 4]];
const actual = (targets, id = 'R17') => targets.reduce(pull, hang(id));
const adopted = (targets = direct, id = 'R17', order = 'any') => adopt({...openForm(), order, rig: actual(targets, id)}).adopted[0];
const work = (targets = direct) => [{type: 'hang', ropeId: 'R17'}, ...targets.map((peg) => ({type: 'pull', peg}))];

// Independently transcribed original long work order.
const longRoute = [[2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [6, 1], [7, 1], [0, 1], [1, 1], [2, 1], [3, 1], [3, 2], [2, 2], [1, 2], [0, 2], [7, 2], [6, 2], [6, 3], [7, 3], [0, 3], [1, 3], [1, 4]];

test('drum | forty physical pegs include both fixture terminals', () => {
  assert.equal(new Set(PEGS.map(String)).size, 40);
  assert.deepEqual(ENTRY, [1, 0]);
  assert.deepEqual(EXIT, [1, 4]);
  assert.deepEqual(Object.keys(ROPES), ['R17', 'B17']);
});

test('drum | seam seven to zero advances one actual sector', () => {
  const edge = readEdge([7, 1], [0, 1]);
  assert.deepEqual([edge.delta, edge.seam, edge.closed], [1, 1, false]);
});

test('drum | zero to seven reverses across the same physical edge', () => {
  const edge = readEdge([0, 2], [7, 2]);
  assert.equal(edge.key, readEdge([7, 2], [0, 2]).key);
  assert.deepEqual([edge.delta, edge.seam], [-1, -1]);
});

test('drum | top seam closure is local and works both ways', () => {
  assert.equal(readEdge([7, 4], [0, 4]).closed, true);
  assert.equal(readEdge([0, 4], [7, 4]).closed, true);
  assert.equal(readEdge([0, 3], [7, 3]).closed, false);
});

test('drum | upward physical edge makes no angular advance', () => {
  const edge = readEdge([1, 1], [1, 2]);
  assert.deepEqual([edge.delta, edge.seam], [0, 0]);
  assert.equal(readEdge([4, 3], [4, 2]).closed, true);
  assert.equal(readEdge([4, 1], [4, 2]).closed, false);
});

test('rig | selected original hangs at the fixed entry with no spent edges', () => {
  assert.deepEqual(hang('B17'), {ropeId: 'B17', tip: [1, 0], steps: []});
  assert.throws(() => hang('7'), /原绳/);
});

test('rig | legal pulls retain directed ends and genuine lifted angle', () => {
  const rig = actual([[0, 0], [7, 0]]);
  const edge = rig.steps[1];
  assert.deepEqual([edge.from, edge.to, edge.index, edge.liftFrom, edge.liftTo], [[0, 0], [7, 0], 2, 0, -1]);
  assert.deepEqual(rig.tip, [7, 0]);
});

test('rig | a used edge cannot be occupied again in reverse', () => {
  const rig = actual([[2, 0]]);
  assert.throws(() => pull(rig, [1, 0]), /已有绳段/);
  assert.equal(rig.steps.length, 1);
});

test('rig | a diagonal or unmounted pull changes no physical rope', () => {
  const rig = hang('R17');
  assert.throws(() => pull(null, [1, 1]), /先在入口/);
  assert.throws(() => pull(rig, [2, 1]), /邻孔/);
  assert.deepEqual(rig, hang('R17'));
});

test('rig | removal frees the same last physical edge for a later pull', () => {
  const rig = actual([[0, 0], [7, 0]]);
  const earlier = releaseLast(rig);
  assert.deepEqual(earlier.tip, [0, 0]);
  assert.deepEqual(pull(earlier, [7, 0]), rig);
  assert.deepEqual(releaseLast(earlier), hang('R17'));
});

test('winding | plus minus plus on the same original is one net turn', () => {
  const rig = actual(longRoute);
  assert.deepEqual(rig.steps.filter((edge) => edge.seam).map(({index, seam}) => [index, seam]), [[8, 1], [16, -1], [20, 1]]);
  assert.deepEqual(judge(rig, '+1'), {length: 22, lifted: 9, signed: 1, crossingCount: 3, atExit: true, status: 'pass'});
});

test('winding | two opposing seam crossings have zero net', () => {
  const rig = actual(crossedZero);
  assert.deepEqual([judge(rig, '0').status, judge(rig, '+1').status], ['pass', 'wrong']);
  assert.deepEqual([measure(rig).signed, measure(rig).crossingCount], [0, 2]);
});

test('winding | a complete reverse loop is truly negative one', () => {
  const result = judge(actual(negative), '-1');
  assert.equal(result.status, 'pass');
  assert.deepEqual([result.length,result.signed,result.lifted], [12, -1, -7]);
});

test('winding | the four edge direct route satisfies the zero order', () => {
  const rig = actual(direct);
  assert.deepEqual(judge(rig, '0'), {length: 4, lifted: 1, signed: 0, crossingCount: 0, atExit: true, status: 'pass'});
  assert.equal(judge(rig, '+1').status, 'wrong');
});

test('winding | reaching the exit sector one height early stays waiting', () => {
  assert.equal(judge(actual(direct.slice(0, 3)), 'any').status, 'waiting');
});

test('form | hanging a new original retains the previously adopted version', () => {
  const form = adopt({...openForm(), rig: actual(direct)});
  const second = {...form, rig: hang('B17')};
  assert.equal(second.adopted[0].rig.ropeId, 'R17');
  assert.equal(second.rig.ropeId, 'B17');
});

test('form | previewing reverse blue keeps the adopted positive red original', () => {
  const form = adopt({...openForm(), order: '+1', rig: actual(longRoute)});
  const next = previewRoute(form, 'negative', 'B17');
  assert.equal(judge(next.alternative.rig, '-1').status, 'pass');
  assert.equal(next.alternative.rig.ropeId, 'B17');
  assert.deepEqual(next.adopted, form.adopted);
  assert.equal(next.rig, form.rig);
});

test('form | changed work order does not erase the existing frozen promise', () => {
  const form = adopt({...openForm(), order: '0', rig: actual(direct)});
  const next = chooseOrder(form, '-1');
  assert.equal(judge(next.rig, next.order).status, 'wrong');
  assert.equal(next.adopted[0].order, '0');
});

test('form | incomplete work and wrong required winding cannot be adopted', () => {
  assert.throws(() => adopt({...openForm(), rig: actual([[1, 1]])}), /出口/);
  assert.throws(() => adopt({...openForm(), rig: actual(direct), order: '+1'}), /工单/);
});

test('form | two valid adoptions preserve both original paths and versions', () => {
  const first = adopt({...openForm(), rig: actual(direct)});
  const second = adopt({...first, order: '-1', rig: actual(negative, 'B17')});
  assert.deepEqual(second.adopted.map(({version, rig}) => [version, rig.ropeId, rig.steps.length]), [[1, 'R17', 4], [2, 'B17', 12]]);
  assert.equal(first.adopted.length, 1);
});

test('handoff | frozen file carries all numbered original seam crossings and lift', () => {
  const lines = ledgerCsv(adopted(longRoute, 'R17', '+1')).trim().split('\r\n');
  assert.equal(lines.length, 23);
  assert.equal(lines[8], 'R17,7,1,+1,1,4,1,3,8,7,1,0,1,1,7,8,1,1');
  assert.equal(lines[16].split(',').slice(-5).join(','), '-1,8,7,-1,1');
  assert.equal(lines[20].split(',').slice(-5).join(','), '1,7,8,1,1');
});

test('handoff | same mark and same end do not make an opposite original acceptable', () => {
  assert.equal(ROPES.B17.stamp, ROPES.R17.stamp);
  const correct = adopted(longRoute, 'R17');
  const reading = observedFromCsv(ledgerCsv(adopted(negative, 'B17')));
  assert.equal(reading.endpoint, stamp(correct).endpoint);
  assert.deepEqual(inspect(correct, reading).differences, ['ropeId', 'turns']);
});

test('handoff | reversing the real last peg pair rejects an otherwise matching reading', () => {
  const specimen = adopted();
  const reading = {...stamp(specimen), lastEdge: '1.4>1.3'};
  assert.deepEqual(inspect(specimen, reading), {status: 'wrong', differences: ['lastEdge'], missing: []});
});

test('handoff | independently read original CSV yields the exact receiving signature', () => {
  const specimen = adopted(longRoute, 'R17', '+1');
  const csv = ledgerCsv(specimen).replaceAll(',1,3,', ',9,3,');
  const authentic = observedFromCsv(ledgerCsv(specimen));
  assert.equal(inspect(specimen, authentic).status, 'pass');
  assert.throws(() => observedFromCsv(csv), /原边/);
});

test('handoff | missing original fields remain pending', () => {
  const specimen = adopted();
  const {ropeId, endpoint, lastEdge} = stamp(specimen);
  assert.deepEqual(inspect(specimen, {ropeId, endpoint, lastEdge}), {status: 'waiting', differences: [], missing: ['turns']});
});

test('replay | stepping either side of seam restores the genuine original lift', () => {
  const events = work([[0, 0], [7, 0]]);
  assert.equal(measure(reopen(events, 2).rig).lifted, 0);
  assert.equal(measure(reopen(events, 3).rig).lifted, -1);
});

test('replay | removing and repulling restores a released physical edge', () => {
  const events = [...work([[0, 0], [7, 0]]), {type: 'release'}, {type: 'pull', peg: [7, 0]}];
  assert.equal(reopen(events, 4).rig.steps.length, 1);
  assert.equal(reopen(events).rig.steps.length, 2);
});

test('replay | pre-seam saved work survives a crossing and its retraction', () => {
  const events = [...work(), {type: 'adopt'}, {type: 'preview', name: 'negative', ropeId: 'B17'},
    {type: 'hang', ropeId: 'B17'}, {type: 'pull', peg: [0, 0]}];
  const preSeam = writeFile(events);
  const crossed = [...events, {type: 'pull', peg: [7, 0]}];
  assert.equal(measure(reopen(crossed).rig).lifted, -1);
  const retracted = reopen([...crossed, {type: 'release'}]);
  const {form} = readFile(preSeam);
  assert.deepEqual(form, retracted);
  assert.deepEqual([form.rig.ropeId, form.alternative.rig.steps.length, form.adopted[0].rig.steps.length], ['B17', 12, 4]);
});

test('replay | incomplete live route and completed prior stamp survive the same file', () => {
  const events = [...work(), {type: 'adopt'}, {type: 'release'}];
  const {form} = readFile(writeFile(events));
  assert.equal(judge(form.rig, 'any').status, 'waiting');
  assert.equal(stamp(form.adopted[0]).endpoint, '1.4');
});

test('replay | a malformed event is rejected without changing the good work', () => {
  const form = reopen(work());
  assert.throws(() => apply(form, {type: 'pull', peg: [-1, 6]}), /坐标/);
  assert.throws(() => readFile(writeFile([...work(), {type: 'noise'}])), /未知/);
  assert.equal(form.rig.steps.length, 4);
});
