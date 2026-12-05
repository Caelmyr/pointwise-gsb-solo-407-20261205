// 生成并核验返修工单：朱红长路封 [2,1]>[3,1] 后从当前铺法接回。
// 用法：node scripts/build-rework-order.mjs
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ROUTES} from '../src/routes.mjs';
import {hang, pull} from '../src/rig.mjs';
import {judge, measure} from '../src/winding.mjs';
import {planRework, layoutOf} from '../src/rework.mjs';
import {sealedKeys} from '../src/form.mjs';
import {inspect, ledgerCsv, observedFromCsv, stamp} from '../src/handoff.mjs';
import {apply, reopen, writeFile, readFile} from '../src/replay.mjs';

const out = new URL('../workorders/rework-r17-seal-2.1-3.1.json', import.meta.url);
const SEAL = {from: [2, 1], to: [3, 1]};
const CLAMPS = [[[7, 1], [0, 1]], [[0, 2], [7, 2]], [[7, 3], [0, 3]]];
const COSTLY = [[[1, 0], [2, 0]], [[2, 0], [3, 0]], [[3, 0], [4, 0]], [[4, 0], [5, 0]], [[5, 0], [6, 0]], [[6, 0], [6, 1]]];

const events = [
  {type: 'hang', ropeId: 'R17'},
  ...ROUTES.positive.map((peg) => ({type: 'pull', peg})),
  {type: 'order', order: '+1'},
  {type: 'adopt'},
  {type: 'seal', ...SEAL},
  ...COSTLY.map(([from, to]) => ({type: 'cost', from, to, cost: 3})),
  ...CLAMPS.map(([from, to]) => ({type: 'clamp', from, to})),
];

const signed = reopen(events);
if (signed.adopted.length !== 1) throw new Error('旧签未建立。');
const plan = planRework({
  route: layoutOf(signed),
  sealed: signed.sealed,
  clamps: signed.clamps,
  costs: signed.costs,
  required: 1,
});
if (!plan) throw new Error('封边后接不回来。');

events.push(
  {type: 'hang', ropeId: 'R17'},
  ...plan.targets.map((peg) => ({type: 'pull', peg})),
  {type: 'adopt'},
);

const form = reopen(events);
const [v1, v2] = form.adopted;
const keys = sealedKeys(form);
const verdict = judge(v2.rig, '+1', keys);
const checks = [
  ['旧签仍是 22 段原路', v1.rig.steps.length === 22],
  ['新签验通 +1', verdict.status === 'pass' && verdict.signed === 1],
  ['新签仍三次过缝', verdict.crossingCount === 3],
  ['新签不压封边', !v2.rig.steps.some((step) => keys.includes(step.key))],
  ['新签无重复实体边', new Set(v2.rig.steps.map((step) => step.key)).size === v2.rig.steps.length],
  ['夹标三段原向保留', form.clamps.every((clamp) =>
    v2.rig.steps.some((step) => step.key === clamp.key))],
  ['拆 3 段新铺 1 段', plan.removed.length === 3 && plan.added.length === 1],
  ['工单文件可重开', readFile(writeFile(events)).form.adopted.length === 2],
];
const receipt = inspect(v2, observedFromCsv(ledgerCsv(v2)));
checks.push(['交接从实拉边复验通过', receipt.status === 'pass']);

let moved = reopen(events.slice(0, events.length - plan.targets.length - 2));
try {
  moved = apply(moved, {type: 'unclamp', from: CLAMPS[0][0], to: CLAMPS[0][1]});
  apply(moved, {type: 'clamp', ...SEAL});
  checks.push(['夹标移到封边被拒绝', false]);
} catch (error) {
  checks.push(['夹标移到封边被拒绝', /封边/.test(error.message)]);
}

for (const [name, ok] of checks) console.log(`${ok ? '✓' : '✗'} ${name}`);
if (checks.some(([, ok]) => !ok)) process.exit(1);

mkdirSync(dirname(fileURLToPath(out)), {recursive: true});
writeFileSync(fileURLToPath(out), writeFile(events));
console.log(`\n返修方案：拆 ${plan.removed.length} 段（${plan.removed.map((e) => e.key.replace('~', '>')).join('、')}）`);
console.log(`新铺 ${plan.added.length} 段（${plan.added.map((e) => `${e.from}→${e.to}`).join('、')}），共 ${plan.length} 段，净绕 +${plan.signed}，过缝 ${plan.crossings} 次`);
console.log(`V2 读签：${JSON.stringify(stamp(v2))}`);
console.log(`工单已写入 ${fileURLToPath(out)}`);
