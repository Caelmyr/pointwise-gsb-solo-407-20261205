import {hang, pull} from './rig.mjs';
import {judge, ORDERS} from './winding.mjs';
import {ROUTES} from './routes.mjs';

export function openForm() {
  return {rig: null, order: 'any', alternative: null, adopted: []};
}

export function chooseOrder(form, order) {
  if (!Object.hasOwn(ORDERS, order)) throw new Error('工单要求无效。');
  return {...form, order};
}

export function previewRoute(form, name, ropeId) {
  if (!name) return {...form, alternative: null};
  if (!Object.hasOwn(ROUTES, name)) throw new Error('没有这条备选绳路。');
  const rig = ROUTES[name].reduce(pull, hang(ropeId));
  return {...form, alternative: {name, rig}};
}

export function adopt(form) {
  if (judge(form.rig, form.order).status !== 'pass') throw new Error('真到出口并满足工单后才能采用。');
  const version = form.adopted.length + 1;
  const specimen = structuredClone({version, order: form.order, rig: form.rig});
  return {...form, adopted: [...form.adopted, specimen]};
}
