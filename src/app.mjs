import {PEGS, ROPES, SECTORS, pegKey, samePeg} from './drum.mjs';
import {judge, measure, ORDERS} from './winding.mjs';
import {inspect, ledgerCsv, observedFromCsv} from './handoff.mjs';
import {apply, readFile, reopen, writeFile} from './replay.mjs';
import {sealedKeys} from './form.mjs';
import {layoutOf, parseEdge, planRework} from './rework.mjs';
import {draw, downloadCanvas, MAP, position} from './draw.mjs';

const $ = (id) => document.getElementById(id);
const storageKey = 'drum-route/working-order-v1';
const SIGN = (value) => value > 0 ? `+${value}` : String(value);
const verdicts = {waiting: '尚未到出口', wrong: '绕向未满足工单', pass: '验通通过', sealed: '实绳压到封边，需返修'};
const fieldNames = {ropeId: '原绳号', endpoint: '真实出口', turns: '净绕', lastEdge: '最后一原边'};
let form = reopen([]);
let events = [];
let replayAt = null;
let showPreview = true;
let showAdopted = false;
let selected = 0;
let plan = null;

function note(text, kind = '') {
  $('notice').textContent = text;
  $('notice').dataset.kind = kind;
}

function download(blob, filename) {
  if (!blob) return note('无法生成文件。', 'wrong');
  const href = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), {href, download: filename});
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function persist() {
  try {
    localStorage.setItem(storageKey, writeFile(events));
    $('saved-state').textContent = '操作已存到此浏览器';
  } catch {
    $('saved-state').textContent = '此浏览器无法保存，请下载工单';
  }
}

function dispatch(event, message) {
  if (replayAt !== null) return note('回到当前后可继续布绳。', 'wrong');
  try {
    form = apply(form, event);
    events = [...events, event];
    plan = null;
    if (event.type === 'preview') showPreview = true;
    if (event.type === 'adopt') selected = form.adopted.length;
    if (['pull', 'release', 'hang'].includes(event.type)) showAdopted = false;
    persist();
    render();
    note(message);
  } catch (error) {
    note(error.message, 'wrong');
  }
}

function dispatchAll(list, message) {
  if (replayAt !== null) return note('回到当前后可继续布绳。', 'wrong');
  try {
    for (const event of list) {
      form = apply(form, event);
      events = [...events, event];
    }
    showAdopted = false;
    persist();
    render();
    note(message);
  } catch (error) {
    note(error.message, 'wrong');
  }
}

const pegButtons = PEGS.map((peg) => {
  const [x, y] = position(peg);
  const button = Object.assign(document.createElement('button'), {className: 'peg', type: 'button'});
  button.setAttribute('aria-label', `原孔 ${pegKey(peg)}`);
  button.dataset.peg = pegKey(peg);
  button.style.left = `${100 * x / MAP.width}%`;
  button.style.top = `${100 * y / MAP.height}%`;
  button.addEventListener('click', () => dispatch({type: 'pull', peg}, `已拉到原孔 ${pegKey(peg)}。`));
  $('peg-buttons').append(button);
  return [button, peg];
});

function currentForm() {
  return replayAt === null ? form : reopen(events, replayAt);
}

function specimenOf(view) {
  return view.adopted.find((item) => item.version === selected) ?? view.adopted.at(-1);
}

function renderLedger(rig, caption) {
  $('ledger-caption').textContent = caption;
  const rows = (rig?.steps ?? []).map((edge) => {
    const row = document.createElement('tr');
    row.dataset.seam = edge.seam !== 0;
    const values = [edge.index, pegKey(edge.from), pegKey(edge.to), SIGN(edge.delta), `${edge.liftFrom} → ${edge.liftTo}`, edge.seam ? SIGN(edge.seam) : '—'];
    for (const value of values) row.insertCell().textContent = value;
    return row;
  });
  if (rows.length === 0) {
    const row = document.createElement('tr');
    const cell = row.insertCell();
    cell.colSpan = 6;
    cell.textContent = '暂无实体绳段';
    rows.push(row);
  }
  $('edges').replaceChildren(...rows);
}

function render() {
  const view = currentForm();
  const specimen = specimenOf(view);
  const verdict = judge(view.rig, view.order, sealedKeys(view));
  const inReplay = replayAt !== null;
  const drawn = showAdopted && specimen ? specimen.rig : view.rig;
  const visiblePreview = showPreview && !showAdopted ? view.alternative?.rig : null;
  const active = verdicts[verdict.status];
  $('live-status').textContent = inReplay ? `复盘第 ${replayAt} 步` : view.rig ? active : '等待挂绳';
  $('live-status').dataset.kind = inReplay ? '' : verdict.status;
  $('order').value = view.order;
  $('length').value = verdict.length;
  $('turns').value = SIGN(verdict.signed);
  $('crossings').value = verdict.crossingCount;
  $('lift').value = verdict.lifted;
  $('adopt').disabled = inReplay || verdict.status !== 'pass';
  $('undo').disabled = inReplay || !view.rig?.steps.length;
  $('order').disabled = $('hang').disabled = $('set-preview').disabled = inReplay;
  $('seal').disabled = $('clamp').disabled = $('unclamp').disabled = $('set-cost').disabled = inReplay;
  $('plan-rework').disabled = inReplay;
  $('run-plan').disabled = !plan || inReplay;
  $('rework-state').textContent = view.sealed.length || view.clamps.length || Object.keys(view.costs).length
    ? `封边 ${view.sealed.length} 条 · 夹标 ${view.clamps.length} 枚 · 记价 ${Object.keys(view.costs).length} 段`
    : '未封边 · 无夹标 · 未记价';
  $('plan-summary').textContent = plan
    ? `拆 ${plan.removed.length} 段 · 新铺 ${plan.added.length} 段 · 共 ${plan.length} 段 · 净绕 ${SIGN(plan.signed)} · 过缝 ${plan.crossings} 次`
    : '';
  $('show-preview').disabled = !view.alternative;
  $('show-preview').textContent = showPreview && view.alternative ? '隐藏备选' : '看备选';
  $('preview').value = view.alternative?.name ?? '';
  const comparison = view.alternative && measure(view.alternative.rig);
  $('preview-summary').textContent = comparison
    ? `${view.alternative.rig.ropeId} · ${comparison.length} 段 · 净绕 ${SIGN(comparison.signed)} · 穿缝 ${comparison.crossingCount}`
    : '预看使用所选原绳。';
  $('ledger-source').disabled = !specimen;
  $('ledger-source').textContent = showAdopted && specimen ? '看实绳' : '看原签';
  $('version').replaceChildren(...view.adopted.map((item) => new Option(`V${item.version} · ${item.rig.ropeId}`, item.version)));
  $('version').disabled = $('png').disabled = $('csv').disabled = !specimen;
  if (specimen) $('version').value = specimen.version;
  $('adoption-caption').textContent = specimen
    ? `${ROPES[specimen.rig.ropeId].name} ${specimen.rig.ropeId} · ${ORDERS[specimen.order]} · ${specimen.rig.steps.length} 段`
    : '还没有采用原绳';
  $('timeline').max = events.length;
  $('timeline').value = replayAt ?? events.length;
  $('event-count').value = `${replayAt ?? events.length} / ${events.length}`;
  $('end-replay').disabled = !inReplay;
  for (const [button, peg] of pegButtons) {
    button.disabled = inReplay;
    button.setAttribute('aria-current', samePeg(peg, drawn?.tip) ? 'true' : 'false');
  }
  draw($('drum'), drawn, visiblePreview, showAdopted ? specimen : null, view);
  const caption = showAdopted && specimen ? `原绳签 V${specimen.version} · ${drawn.ropeId}` : drawn ? `当前实绳 · ${drawn.ropeId}` : '当前实绳';
  renderLedger(drawn, caption);
}

function resetReceipt() {
  $('receipt-status').value = '等待读签';
  $('receipt-status').dataset.kind = '';
}

function loadWork(text) {
  const work = readFile(text);
  ({form, events} = work);
  replayAt = null;
  selected = form.adopted.length;
  showAdopted = false;
  showPreview = true;
  plan = null;
  if (form.rig) $('rope').value = form.rig.ropeId;
  persist();
  resetReceipt();
  render();
}

$('hang').addEventListener('click', () => dispatch({type: 'hang', ropeId: $('rope').value}, '原绳已挂到 1.0。'));
$('order').addEventListener('change', () => dispatch({type: 'order', order: $('order').value}, '已切换本次工单。'));
$('undo').addEventListener('click', () => dispatch({type: 'release'}, '已撤回最后一段并松开实体边。'));
$('adopt').addEventListener('click', () => {
  const prior = form.adopted.length;
  dispatch({type: 'adopt'}, '原绳版本已采用，可下载和交接。');
  if (form.adopted.length !== prior) resetReceipt();
});
$('set-preview').addEventListener('click', () => dispatch({type: 'preview', name: $('preview').value, ropeId: $('rope').value}, '备选已更新。'));
$('show-preview').addEventListener('click', () => { showAdopted = false; showPreview = !showPreview; render(); });
$('ledger-source').addEventListener('click', () => { showAdopted = !showAdopted; render(); });
$('version').addEventListener('change', () => { selected = Number($('version').value); resetReceipt(); render(); });
$('png').addEventListener('click', () => downloadCanvas(specimenOf(currentForm()), download));
$('csv').addEventListener('click', () => {
  const item = specimenOf(currentForm());
  download(new Blob([ledgerCsv(item)], {type: 'text/csv;charset=utf-8'}), `drum-${item.rig.ropeId}-v${item.version}.csv`);
});
$('load-csv').addEventListener('change', async () => {
  const file = $('load-csv').files[0];
  if (!file) return;
  try {
    const observed = observedFromCsv(await file.text());
    for (const [key, value] of Object.entries(observed)) $('receipt').elements[key].value = value;
    $('receipt').requestSubmit();
  } catch (error) {
    $('receipt-status').dataset.kind = 'wrong';
    $('receipt-status').value = error.message;
  }
  $('load-csv').value = '';
});
$('receipt').addEventListener('submit', (event) => {
  event.preventDefault();
  const observed = Object.fromEntries(new FormData(event.currentTarget));
  const result = inspect(specimenOf(currentForm()), observed);
  const missing = (result.missing ?? []).map((key) => fieldNames[key]).join('、');
  const wrong = result.differences.map((key) => fieldNames[key]).join('、');
  $('receipt-status').dataset.kind = result.status;
  $('receipt-status').value = {pass: '接收通过', waiting: missing ? `待补录 · ${missing}` : '等待采用原绳', wrong: `退回 · ${wrong}`}[result.status];
});
$('timeline').addEventListener('input', () => {replayAt = Number($('timeline').value); resetReceipt(); render();});
$('end-replay').addEventListener('click', () => {replayAt = null; resetReceipt(); render();});
const edgeInput = (id) => {
  try {
    return parseEdge($(id).value);
  } catch (error) {
    note(error.message, 'wrong');
    return null;
  }
};
$('seal').addEventListener('click', () => {
  const edge = edgeInput('seal-edge');
  if (edge) dispatch({type: 'seal', ...edge}, `已封住，两向都不可再铺。`);
});
$('clamp').addEventListener('click', () => {
  const edge = edgeInput('clamp-edge');
  if (edge) dispatch({type: 'clamp', ...edge}, '夹标已压到当前实绳段。');
});
$('unclamp').addEventListener('click', () => {
  const edge = edgeInput('clamp-edge');
  if (edge) dispatch({type: 'unclamp', ...edge}, '夹标已移走。');
});
$('set-cost').addEventListener('click', () => {
  const edge = edgeInput('cost-edge');
  if (edge) dispatch({type: 'cost', ...edge, cost: Number($('cost-value').value)}, '拆动代价已记。');
});
$('plan-rework').addEventListener('click', () => {
  const view = currentForm();
  try {
    const required = view.order === 'any' ? measure(view.rig).signed : Number(view.order);
    plan = planRework({route: layoutOf(view), sealed: view.sealed, clamps: view.clamps, costs: view.costs, required});
    if (plan) note(`规划好了：拆 ${plan.removed.length} 段，新铺 ${plan.added.length} 段。`);
    else note('封边后接不回去，调整夹标或封边。', 'wrong');
  } catch (error) {
    plan = null;
    note(error.message, 'wrong');
  }
  render();
});
$('run-plan').addEventListener('click', () => {
  if (!plan) return;
  const list = [{type: 'hang', ropeId: $('rope').value}, ...plan.targets.map((peg) => ({type: 'pull', peg}))];
  const count = plan.targets.length;
  plan = null;
  dispatchAll(list, `已按规划接回 ${count} 段，验通后可采用。`);
});
$('save').addEventListener('click', () => download(new Blob([writeFile(events)], {type: 'application/json'}), 'drum-route-order.json'));
$('load').addEventListener('change', async () => {
  const file = $('load').files[0];
  if (!file) return;
  try { loadWork(await file.text()); note('工单已打开。'); }
  catch (error) { note(error.message, 'wrong'); }
  $('load').value = '';
});
window.addEventListener('keydown', (event) => {
  if (!form.rig || replayAt !== null || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || event.altKey || event.ctrlKey || event.metaKey) return;
  const motion = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]}[event.key];
  if (!motion) return;
  event.preventDefault();
  const [sector, level] = form.rig.tip;
  const peg = [(sector + motion[0] + SECTORS) % SECTORS, level + motion[1]];
  dispatch({type: 'pull', peg}, `已拉到原孔 ${pegKey(peg)}。`);
});
try {
  const saved = localStorage.getItem(storageKey);
  if (saved) loadWork(saved);
  else render();
} catch (error) {
  note(`存档读取失败。${error.message}`, 'wrong');
  render();
}
