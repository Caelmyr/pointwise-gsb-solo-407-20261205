import test from 'node:test';
import assert from 'node:assert/strict';
import {ROUTES} from '../src/routes.mjs';

// 无浏览器的界面装配冒烟：桩掉 DOM 后走完整返修流程。
function makeElement(id = '') {
  const element = {
    id,
    children: [],
    dataset: {},
    style: {},
    elements: {},
    files: [],
    textContent: '',
    value: '',
    disabled: false,
    _listeners: {},
    setAttribute() {},
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = [...nodes]; },
    insertCell() { const cell = makeElement(); this.children.push(cell); return cell; },
    addEventListener(type, fn) { (this._listeners[type] ??= []).push(fn); },
    requestSubmit() { fire(this, 'submit', {preventDefault() {}, currentTarget: this}); },
    click() {},
    getContext() { return new Proxy({}, {get: () => () => {}, set: () => true}); },
  };
  return element;
}

const registry = new Map();
const byId = (id) => {
  if (!registry.has(id)) registry.set(id, makeElement(id));
  return registry.get(id);
};
const fire = (element, type = 'click', event = {}) =>
  (element._listeners[type] ?? []).forEach((fn) => fn(event));

globalThis.document = {
  getElementById: byId,
  createElement: () => makeElement(),
};
globalThis.window = {addEventListener() {}};
globalThis.localStorage = {getItem: () => null, setItem() {}};
globalThis.Option = class {
  constructor(text, value) { this.textContent = text; this.value = value; }
};
globalThis.FormData = class {
  constructor(form) { this.form = form; }
  *[Symbol.iterator]() {
    for (const [key, field] of Object.entries(this.form.elements ?? {})) yield [key, field.value];
  }
};
globalThis.Blob = class {};

const pegButton = (key) => byId('peg-buttons').children.find((button) => button.dataset.peg === key);

test('app | full rework round trip through the wired controls', async () => {
  await import('../src/app.mjs');
  byId('rope').value = 'R17';
  fire(byId('hang'));
  for (const [sector, level] of ROUTES.positive) fire(pegButton(`${sector}.${level}`));
  byId('order').value = '+1';
  fire(byId('order'), 'change');
  fire(byId('adopt'));
  assert.match(byId('adoption-caption').textContent, /22 段/);

  byId('seal-edge').value = '2.1>3.1';
  fire(byId('seal'));
  assert.equal(byId('live-status').textContent, '实绳压到封边，需返修');

  for (const spec of ['1.0>2.0', '2.0>3.0', '3.0>4.0', '4.0>5.0', '5.0>6.0', '6.0>6.1']) {
    byId('cost-edge').value = spec;
    byId('cost-value').value = '3';
    fire(byId('set-cost'));
  }
  for (const spec of ['7.1>0.1', '0.2>7.2', '7.3>0.3']) {
    byId('clamp-edge').value = spec;
    fire(byId('clamp'));
  }
  assert.match(byId('rework-state').textContent, /封边 1 条 · 夹标 3 枚 · 记价 6 段/);

  byId('clamp-edge').value = '2.1>3.1';
  fire(byId('clamp'));
  assert.match(byId('notice').textContent, /封边/);
  assert.match(byId('rework-state').textContent, /夹标 3 枚/);

  fire(byId('plan-rework'));
  assert.match(byId('plan-summary').textContent, /拆 3 段 · 新铺 1 段 · 共 20 段 · 净绕 \+1 · 过缝 3 次/);
  assert.equal(byId('run-plan').disabled, false);

  fire(byId('run-plan'));
  assert.equal(byId('live-status').textContent, '验通通过');
  fire(byId('adopt'));
  assert.match(byId('adoption-caption').textContent, /20 段/);
  assert.equal(byId('version').children.length, 2);

  byId('receipt').elements = {
    ropeId: {value: 'R17'},
    endpoint: {value: '1.4'},
    turns: {value: '1'},
    lastEdge: {value: '1.3>1.4'},
  };
  fire(byId('receipt'), 'submit', {preventDefault() {}, currentTarget: byId('receipt')});
  assert.equal(byId('receipt-status').value, '接收通过');
});
