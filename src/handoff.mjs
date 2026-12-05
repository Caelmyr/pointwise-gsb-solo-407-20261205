import {ENTRY, isPeg, pegKey, readEdge, ROPES} from './drum.mjs';
import {measure} from './winding.mjs';

export function stamp(specimen) {
  const {rig} = specimen;
  const end = rig.steps.at(-1);
  return {
    ropeId: rig.ropeId,
    endpoint: pegKey(rig.tip),
    turns: measure(rig).signed,
    lastEdge: `${pegKey(end.from)}>${pegKey(end.to)}`,
  };
}

export function inspect(specimen, observed) {
  if (!specimen) return {status: 'waiting', differences: []};
  const exact = stamp(specimen);
  const keys = Object.keys(exact);
  const reading = (key) => String(observed[key] ?? '').trim();
  const missing = keys.filter((key) => !reading(key));
  const differences = keys.filter((key) => reading(key) && reading(key) !== String(exact[key]));
  const status = differences.length ? 'wrong' : missing.length ? 'waiting' : 'pass';
  return {status, differences, missing};
}

export function ledgerCsv(specimen) {
  const {rig, order, version} = specimen;
  const count = measure(rig);
  const meta = [rig.ropeId, ROPES[rig.ropeId].stamp, version, order, ...rig.tip, count.signed, count.crossingCount];
  const header = ['rope_id','mark','version','order','exit_sector','exit_level','signed_turns','crossings',
    'edge','from_sector','from_level','to_sector','to_level','delta','lift_from','lift_to','seam_crossing','units'];
  return [header, ...rig.steps.map((edge) => [
    ...meta, edge.index, ...edge.from, ...edge.to, edge.delta, edge.liftFrom, edge.liftTo, edge.seam, 1,
  ])].map((row) => row.join(',')).join('\r\n') + '\r\n';
}

export function observedFromCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const columns = lines.shift().split(',');
  const rows = lines.map((line) => Object.fromEntries(line.split(',').map((entry, index) => [columns[index], entry])));
  if (rows.length === 0 || rows.some((row) => !row.rope_id || row.rope_id !== rows[0].rope_id)) {
    throw new Error('逐边档需要一根有编号的原绳。');
  }
  let tip = ENTRY;
  let turns = 0;
  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const coordinates = [row.from_sector, row.from_level, row.to_sector, row.to_level];
    if (!coordinates.every((coordinate) => /^\d$/.test(coordinate))) {
      throw new Error('逐边档缺少有效原孔。');
    }
    const [a, h, b, k] = coordinates.map(Number);
    const from = [a, h];
    const to = [b, k];
    const edge = isPeg(from) && isPeg(to) ? readEdge(from, to) : null;
    if (!edge || edge.closed || seen.has(edge.key) || pegKey(from) !== pegKey(tip) || Number(row.edge) !== index + 1) {
      throw new Error('逐边档的原边不连续或无效。');
    }
    seen.add(edge.key);
    turns += edge.seam;
    tip = to;
  }
  const final = rows.at(-1);
  return {ropeId: final.rope_id, endpoint: pegKey(tip), turns,
    lastEdge: `${final.from_sector}.${final.from_level}>${pegKey(tip)}`};
}
