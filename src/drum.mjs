export const SECTORS = 8;
export const LEVELS = 5;
export const ENTRY = Object.freeze([1, 0]);
export const EXIT = Object.freeze([1, 4]);
export const ROPES = Object.freeze({
  R17: Object.freeze({id: 'R17', name: '朱红绳', stamp: '7', color: '#f39465'}),
  B17: Object.freeze({id: 'B17', name: '潮蓝绳', stamp: '7', color: '#73d0da'}),
});
export const PEGS = Array.from({length: LEVELS * SECTORS}, (_, i) =>
  Object.freeze([i % SECTORS, Math.floor(i / SECTORS)]));
export const pegKey = ([sector, level]) => `${sector}.${level}`;
export const edgeKey = (from, to) => [pegKey(from), pegKey(to)].sort().join('~');
export const samePeg = (a, b) => Boolean(a && b && a[0] === b[0] && a[1] === b[1]);
export const isPeg = (p) => Array.isArray(p) && p.length === 2 &&
  Number.isInteger(p[0]) && p[0] >= 0 && p[0] < SECTORS &&
  Number.isInteger(p[1]) && p[1] >= 0 && p[1] < LEVELS;

export const BLOCKED = new Set([edgeKey([7, 4], [0, 4]), edgeKey([4, 2], [4, 3])]);

export function readEdge(from, to) {
  if (!isPeg(from) || !isPeg(to)) return null;
  const [a, h] = from;
  const [b, k] = to;
  let delta = 0;
  if (k === h && b === (a + 1) % SECTORS) delta = 1;
  else if (k === h && b === (a + SECTORS - 1) % SECTORS) delta = -1;
  else if (b !== a || Math.abs(k - h) !== 1) return null;
  const key = edgeKey(from, to);
  const seam = Math.abs(b - a) === SECTORS - 1 ? delta : 0;
  return {from: [...from], to: [...to], delta, seam, key, closed: BLOCKED.has(key)};
}
