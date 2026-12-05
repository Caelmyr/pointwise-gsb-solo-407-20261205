import {isPeg, ROPES} from './drum.mjs';
import {hang, pull, releaseLast} from './rig.mjs';
import {adopt, chooseOrder, clampEdge, openForm, previewRoute, priceEdge, sealEdge, sealedKeys, unclampEdge} from './form.mjs';

export function apply(form, event) {
  switch (event?.type) {
    case 'hang': return {...form, rig: hang(event.ropeId)};
    case 'pull': {
      if (!isPeg(event.peg)) throw new Error('原孔坐标无效。');
      return {...form, rig: pull(form.rig, event.peg, {sealed: sealedKeys(form)})};
    }
    case 'release': return {...form, rig: releaseLast(form.rig)};
    case 'order': return chooseOrder(form, event.order);
    case 'seal': return sealEdge(form, event.from, event.to);
    case 'clamp': return clampEdge(form, event.from, event.to);
    case 'unclamp': return unclampEdge(form, event.from, event.to);
    case 'cost': return priceEdge(form, event.from, event.to, event.cost);
    case 'preview': {
      if (event.name && !Object.hasOwn(ROPES, event.ropeId)) throw new Error('备选原绳无效。');
      return previewRoute(form, event.name, event.ropeId);
    }
    case 'adopt': return adopt(form);
    default: throw new Error('工单中发现未知操作。');
  }
}

export function reopen(events, until = events.length) {
  if (!Array.isArray(events) || !Number.isInteger(until) || until < 0 || until > events.length) {
    throw new Error('复盘位置无效。');
  }
  return events.slice(0, until).reduce(apply, openForm());
}

export function writeFile(events) {
  return JSON.stringify({format: 'drum-route/1', events}, null, 2);
}

export function readFile(text) {
  const parsed = JSON.parse(text);
  if (parsed?.format !== 'drum-route/1' || !Array.isArray(parsed.events) || parsed.events.length > 10000) {
    throw new Error('无法打开该工单。');
  }
  return {form: reopen(parsed.events), events: parsed.events};
}
