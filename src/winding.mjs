import {ENTRY, EXIT, samePeg} from './drum.mjs';

export const ORDERS = Object.freeze({'any': '任意实绕', '+1': '正绕一圈', '0': '零绕', '-1': '反绕一圈'});

export function measure(rig) {
  const steps = rig?.steps ?? [];
  const crossings = steps.filter((step) => step.seam !== 0);
  const signed = crossings.reduce((net, step) => net + step.seam, 0);
  return {
    length: steps.length,
    lifted: steps.at(-1)?.liftTo ?? ENTRY[0],
    signed,
    crossingCount: crossings.length,
    atExit: samePeg(rig?.tip, EXIT),
  };
}

export function judge(rig, order, sealed = []) {
  if (!Object.hasOwn(ORDERS, order)) throw new Error('工单要求无效。');
  const count = measure(rig);
  if (rig?.steps.some((step) => sealed.includes(step.key))) return {...count, status: 'sealed'};
  if (!count.atExit) return {...count, status: 'waiting'};
  const passes = order === 'any' || count.signed === Number(order);
  return {...count, status: passes ? 'pass' : 'wrong'};
}
