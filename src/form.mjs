import {isPeg, readEdge, edgeKey, samePeg} from './drum.mjs';
import {hang, pull} from './rig.mjs';
import {judge, ORDERS} from './winding.mjs';
import {ROUTES} from './routes.mjs';

export function openForm() {
  return {rig: null, order: 'any', alternative: null, adopted: [], sealed: [], clamps: [], costs: {}};
}

export const sealedKeys = (form) => form.sealed.map((edge) => edge.key);

function realEdge(from, to) {
  if (!isPeg(from) || !isPeg(to)) throw new Error('原孔坐标无效。');
  const edge = readEdge(from, to);
  if (!edge) throw new Error('只能封同鼓面上的邻孔边。');
  return edge;
}

export function sealEdge(form, from, to) {
  const edge = realEdge(from, to);
  if (edge.closed || form.sealed.some((sealed) => sealed.key === edge.key)) {
    throw new Error('这条实体边已封住。');
  }
  if (form.clamps.some((clamp) => clamp.key === edge.key)) throw new Error('夹标压着的原段不能封，先移走夹标。');
  const sealed = [...form.sealed, {from: edge.from, to: edge.to, key: edge.key}];
  return {...form, sealed};
}

export function clampEdge(form, from, to) {
  const edge = realEdge(from, to);
  if (form.sealed.some((sealed) => sealed.key === edge.key)) throw new Error('封边上不能压夹标。');
  if (form.clamps.some((clamp) => clamp.key === edge.key)) throw new Error('这条原段已有夹标。');
  const step = form.rig?.steps.find((item) => item.key === edge.key);
  if (!step) throw new Error('夹标必须压在当前实绳段上。');
  const clamps = [...form.clamps, {from: [...step.from], to: [...step.to], key: step.key}];
  return {...form, clamps};
}

export function unclampEdge(form, from, to) {
  const key = isPeg(from) && isPeg(to) ? edgeKey(from, to) : null;
  if (!key || !form.clamps.some((clamp) => clamp.key === key)) throw new Error('这枚夹标不存在。');
  return {...form, clamps: form.clamps.filter((clamp) => clamp.key !== key)};
}

export function priceEdge(form, from, to, cost) {
  const edge = realEdge(from, to);
  if (!Number.isFinite(cost) || cost < 1) throw new Error('拆动代价至少记一。');
  return {...form, costs: {...form.costs, [edge.key]: cost}};
}

export function chooseOrder(form, order) {
  if (!Object.hasOwn(ORDERS, order)) throw new Error('工单要求无效。');
  return {...form, order};
}

export function previewRoute(form, name, ropeId) {
  if (!name) return {...form, alternative: null};
  if (!Object.hasOwn(ROUTES, name)) throw new Error('没有这条备选绳路。');
  const sealed = sealedKeys(form);
  const rig = ROUTES[name].reduce((next, peg) => pull(next, peg, {sealed}), hang(ropeId));
  return {...form, alternative: {name, rig}};
}

export function adopt(form) {
  if (judge(form.rig, form.order, sealedKeys(form)).status !== 'pass') {
    throw new Error('真到出口并满足工单后才能采用。');
  }
  const missing = form.clamps.filter((clamp) =>
    !form.rig.steps.some((step) =>
      step.key === clamp.key && samePeg(step.from, clamp.from) && samePeg(step.to, clamp.to)));
  if (missing.length) throw new Error('夹标压着的原段必须原向保留。');
  const version = form.adopted.length + 1;
  const specimen = structuredClone({version, order: form.order, rig: form.rig});
  return {...form, adopted: [...form.adopted, specimen]};
}
