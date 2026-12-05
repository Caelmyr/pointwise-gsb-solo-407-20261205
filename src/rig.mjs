import {ENTRY, ROPES, readEdge} from './drum.mjs';

export function hang(ropeId) {
  if (!Object.hasOwn(ROPES, ropeId)) throw new Error('请选一根原绳。');
  return {ropeId, tip: [...ENTRY], steps: []};
}

export function pull(rig, target, {sealed = []} = {}) {
  if (!rig) throw new Error('先在入口挂原绳。');
  const edge = readEdge(rig.tip, target);
  if (!edge) throw new Error('只能拉到同鼓面上的邻孔。');
  if (edge.closed || sealed.includes(edge.key)) throw new Error('这条实体边已封住。');
  if (rig.steps.some((step) => step.key === edge.key)) throw new Error('同一实体边已有绳段。');
  const liftFrom = rig.steps.at(-1)?.liftTo ?? ENTRY[0];
  const step = {...edge, index: rig.steps.length + 1, liftFrom, liftTo: liftFrom + edge.delta};
  return {ropeId: rig.ropeId, tip: edge.to, steps: [...rig.steps, step]};
}

export function releaseLast(rig) {
  if (!rig?.steps.length) throw new Error('当前没有可撤回的绳段。');
  const steps = rig.steps.slice(0, -1);
  return {ropeId: rig.ropeId, tip: [...(steps.at(-1)?.to ?? ENTRY)], steps};
}
