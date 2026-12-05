import {ENTRY, EXIT, SECTORS, LEVELS, edgeKey, isPeg, readEdge} from './drum.mjs';

const pegIndex = ([sector, level]) => level * SECTORS + sector;
const indexPeg = (index) => [index % SECTORS, Math.floor(index / SECTORS)];

export function parseEdge(text) {
  const match = /^\s*(\d)\.(\d)\s*>\s*(\d)\.(\d)\s*$/.exec(String(text ?? ''));
  if (!match) throw new Error('边格式如 2.1>3.1。');
  const from = [Number(match[1]), Number(match[2])];
  const to = [Number(match[3]), Number(match[4])];
  if (!isPeg(from) || !isPeg(to)) throw new Error('原孔坐标无效。');
  return {from, to};
}

export function layoutOf(form) {
  const rig = form.rig?.steps.length ? form.rig : form.adopted.at(-1)?.rig;
  if (!rig) throw new Error('台上还没有当前铺法。');
  return rig.steps.map((step) => step.to);
}

function catalog() {
  const edges = [];
  for (let level = 0; level < LEVELS; level += 1) {
    for (let sector = 0; sector < SECTORS; sector += 1) {
      const across = readEdge([sector, level], [(sector + 1) % SECTORS, level]);
      if (across) edges.push(across);
      if (level + 1 < LEVELS) edges.push(readEdge([sector, level], [sector, level + 1]));
    }
  }
  return edges;
}

function betterGoal(a, b) {
  return a.w !== b.w ? a.w - b.w
    : a.adds !== b.adds ? a.adds - b.adds
    : a.path.length - b.path.length;
}

// 从当前铺法规划返修：封边不可用，夹标原段按原向原序保留，
// 未夹标的原段可拆可重排；先省拆动代价与新绳，再少新绳、再短绳。
export function planRework({route, sealed = [], clamps = [], costs = {}, required = 1, cap = 400000}) {
  if (!Array.isArray(route) || route.length === 0) throw new Error('没有当前铺法可返修。');
  const original = [];
  let tip = [...ENTRY];
  for (const target of route) {
    const edge = readEdge(tip, target);
    if (!edge) throw new Error('当前铺法含有不相邻的原孔。');
    if (original.some((item) => item.key === edge.key)) throw new Error('当前铺法重复占用实体边。');
    original.push({...edge, cost: costs[edge.key] ?? 1, bit: 1n << BigInt(original.length)});
    tip = edge.to;
  }
  const origByKey = new Map(original.map((edge, index) => [edge.key, {...edge, step: index + 1}]));
  const sealedSet = new Set(sealed.map((item) => item.key ?? edgeKey(item.from, item.to)));
  const clampKeys = clamps.map((item) => item.key ?? edgeKey(item.from, item.to));
  for (const key of clampKeys) {
    if (!origByKey.has(key)) throw new Error('夹标不在当前铺法上。');
    if (sealedSet.has(key)) throw new Error('夹标压着的原段不能封。');
  }
  const clampOrder = [...clampKeys].sort((a, b) => origByKey.get(a).step - origByKey.get(b).step);
  const clampRank = new Map(clampOrder.map((key, rank) => [key, rank]));

  const neighbors = Array.from({length: SECTORS * LEVELS}, () => []);
  catalog().forEach((edge, index) => {
    const bit = 1n << BigInt(index);
    const closed = edge.closed || sealedSet.has(edge.key);
    neighbors[pegIndex(edge.from)].push({to: pegIndex(edge.to), bit, key: edge.key, seam: edge.seam, closed});
    neighbors[pegIndex(edge.to)].push({to: pegIndex(edge.from), bit, key: edge.key, seam: -edge.seam, closed});
  });

  const exitIndex = pegIndex(EXIT);
  const totalCost = original.reduce((sum, edge) => sum + edge.cost, 0);
  const origVertices = new Set([pegIndex(ENTRY), ...original.map((edge) => pegIndex(edge.to))]);

  // 目标下界剪枝：后续绳段的权重下界是 adds − totalCost（收齐全部未用原段）。
  // 同一位势 (绳端, 夹标进度, 净绕) 下，占边更少且各量不劣的旧状态支配新状态。
  const solve = (allow, initialBest, initialCap) => {
    let best = initialBest;
    let expansions = 0;
    const heap = [];
    const less = (a, b) => betterGoal(a, b) < 0;
    const push = (state) => {
      heap.push(state);
      let index = heap.length - 1;
      while (index > 0) {
        const parent = (index - 1) >> 1;
        if (!less(heap[index], heap[parent])) break;
        [heap[index], heap[parent]] = [heap[parent], heap[index]];
        index = parent;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let index = 0;
        for (;;) {
          const left = index * 2 + 1;
          const right = left + 1;
          let smallest = index;
          if (left < heap.length && less(heap[left], heap[smallest])) smallest = left;
          if (right < heap.length && less(heap[right], heap[smallest])) smallest = right;
          if (smallest === index) break;
          [heap[index], heap[smallest]] = [heap[smallest], heap[index]];
          index = smallest;
        }
      }
      return top;
    };
    const buckets = new Map();
    const bucketOf = (state) => {
      const key = `${state.tip}|${state.stage}|${state.net}`;
      if (!buckets.has(key)) buckets.set(key, []);
      return buckets.get(key);
    };
    const overshadows = (entry, state) =>
      (entry.used & ~state.used) === 0n && entry.w <= state.w && entry.adds <= state.adds &&
      entry.cross <= state.cross && entry.path.length <= state.path.length;
    const dominated = (state) => bucketOf(state).some((entry) => overshadows(entry, state));
    const record = (state) => {
      const bucket = bucketOf(state).filter((entry) => !overshadows(state, entry));
      bucket.push(state);
      buckets.set(`${state.tip}|${state.stage}|${state.net}`, bucket);
    };

    push({tip: pegIndex(ENTRY), stage: 0, used: 0n, net: 0, cross: 0, w: 0, adds: 0, path: []});
    while (heap.length) {
      const state = pop();
      if (best && state.adds > best.w + totalCost) continue;
      if (state.tip === exitIndex) {
        if (state.stage === clampOrder.length && state.net === required && (!best || betterGoal(state, best) < 0)) {
          best = state;
        }
        continue;
      }
      if (dominated(state)) continue;
      record(state);
      expansions += 1;
      if (expansions > initialCap) throw new Error('返修规划超出搜索上限。');
      for (const next of neighbors[state.tip]) {
        if (next.closed || (state.used & next.bit)) continue;
        if (allow && !allow.has(next.to)) continue;
        const orig = origByKey.get(next.key);
        const rank = clampRank.get(next.key);
        if (rank !== undefined) {
          if (rank !== state.stage) continue;
          if (state.tip !== pegIndex(orig.from) || next.to !== pegIndex(orig.to)) continue;
        }
        const net = state.net + next.seam;
        if (Math.abs(net - required) > 3) continue;
        const cross = state.cross + (next.seam === 0 ? 0 : 1);
        if (cross > 7) continue;
        push({
          tip: next.to,
          stage: rank === undefined ? state.stage : state.stage + 1,
          used: state.used | next.bit,
          net,
          cross,
          w: state.w + (orig ? -orig.cost : 1),
          adds: state.adds + (orig ? 0 : 1),
          path: [...state.path, next.to],
        });
      }
    }
    return best;
  };

  // 先在原路经过的原孔子图上找出可行解，再在全鼓面上证明最优。
  let best = solve(origVertices, null, 100000);
  best = solve(null, best, cap);
  if (!best) return null;

  const steps = [];
  let at = [...ENTRY];
  for (const index of best.path) {
    const edge = readEdge(at, indexPeg(index));
    steps.push({...edge, cost: origByKey.get(edge.key)?.cost ?? 0});
    at = edge.to;
  }
  const kept = steps.filter((edge) => origByKey.has(edge.key));
  const added = steps.filter((edge) => !origByKey.has(edge.key));
  const removed = original.filter((edge) => !steps.some((step) => step.key === edge.key));
  const removalCost = removed.reduce((sum, edge) => sum + edge.cost, 0);
  return {
    targets: steps.map((edge) => edge.to),
    kept,
    removed,
    added,
    removalCost,
    additions: added.length,
    length: steps.length,
    signed: best.net,
    crossings: best.cross,
    cost: removalCost + added.length,
    totalCost,
  };
}
