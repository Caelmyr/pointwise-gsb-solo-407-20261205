import {ENTRY, EXIT, PEGS, ROPES, SECTORS, samePeg} from './drum.mjs';

export const MAP = {width: 864, height: 398, left: 102, top: 64, dx: 94, dy: 66};
export const position = ([sector, level]) => [MAP.left + MAP.dx * sector, MAP.top + MAP.dy * (4 - level)];
const LEFT_SEAM = 53;
const RIGHT_SEAM = 809;

function stroke(ctx, type, points) {
  ctx.strokeStyle = type;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.stroke();
}

function arrow(ctx, from, to, color, t = 0.64) {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const x = from[0] + (to[0] - from[0]) * t;
  const y = from[1] + (to[1] - from[1]) * t;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(angle) * 8, y + Math.sin(angle) * 8);
  ctx.lineTo(x + Math.cos(angle + 2.5) * 6, y + Math.sin(angle + 2.5) * 6);
  ctx.lineTo(x + Math.cos(angle - 2.5) * 6, y + Math.sin(angle - 2.5) * 6);
  ctx.closePath();
  ctx.fill();
}

function seamPieces(from, to) {
  const a = position(from);
  const b = position(to);
  const outgoing = from[0] === 7 ? RIGHT_SEAM : LEFT_SEAM;
  const incoming = to[0] === 7 ? RIGHT_SEAM : LEFT_SEAM;
  return [[a, [outgoing, a[1]]], [[incoming, b[1]], b]];
}

function route(ctx, rig, ghost = false) {
  if (!rig) return;
  const color = ghost ? '#82d2b1' : ROPES[rig.ropeId].color;
  ctx.save();
  ctx.lineWidth = ghost ? 2 : 4;
  ctx.lineCap = 'round';
  for (const edge of rig.steps) {
    const pieces = edge.seam ? seamPieces(edge.from, edge.to) : [[position(edge.from), position(edge.to)]];
    ctx.setLineDash(ghost ? [3, 6] : []);
    for (const segment of pieces) {
      stroke(ctx, color, segment);
      if (!ghost) arrow(ctx, ...segment, '#fbecd0');
    }
    if (edge.seam && !ghost) {
      ctx.fillStyle = color;
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      const label = `${edge.seam > 0 ? '+' : '−'}${edge.index}`;
      ctx.fillText(label, 57, pieces[0][0][1] - 11);
      ctx.fillText(label, 804, pieces[0][0][1] - 11);
    }
  }
  ctx.restore();
}

function closedMark(ctx, x, y) {
  ctx.lineWidth = 2;
  stroke(ctx, '#f17f85', [[x - 4, y - 4], [x + 4, y + 4]]);
  stroke(ctx, '#f17f85', [[x - 4, y + 4], [x + 4, y - 4]]);
}

function clampMark(ctx, x, y) {
  ctx.fillStyle = '#fff1bd';
  ctx.beginPath();
  ctx.moveTo(x, y - 5);
  ctx.lineTo(x + 5, y);
  ctx.lineTo(x, y + 5);
  ctx.lineTo(x - 5, y);
  ctx.closePath();
  ctx.fill();
}

function markEdges(ctx, edges, mark) {
  for (const {from, to} of edges) {
    const pieces = Math.abs(from[0] - to[0]) === SECTORS - 1
      ? seamPieces(from, to)
      : [[position(from), position(to)]];
    for (const [[x1, y1], [x2, y2]] of pieces) mark(ctx, (x1 + x2) / 2, (y1 + y2) / 2);
  }
}

export function draw(canvas, rig, alternate = null, specimen = null, marks = null) {
  const ctx = canvas.getContext('2d');
  const {width, height, top, left, dx, dy} = MAP;
  ctx.fillStyle = '#132626';
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 5; i++) {
    const y = top + dy * i;
    ctx.fillStyle = i % 2 === 0 ? '#192e2e' : '#172b2b';
    ctx.fillRect(LEFT_SEAM, y - dy / 2, RIGHT_SEAM - LEFT_SEAM, dy);
    ctx.lineWidth = 1;
    stroke(ctx, '#3a5352', [[LEFT_SEAM, y], [RIGHT_SEAM, y]]);
    ctx.fillStyle = '#b2c5b8';
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`H${4 - i}`, 16, y + 4);
  }
  for (let i = 0; i < 8; i++) {
    const x = left + dx * i;
    ctx.lineWidth = 1;
    stroke(ctx, '#3a5352', [[x, top], [x, top + dy * 4]]);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b2c5b8';
    ctx.fillText(`S${i}`, x, top + dy * 4 + 32);
  }
  for (const x of [LEFT_SEAM, RIGHT_SEAM]) {
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    stroke(ctx, '#bad1a9', [[x, 37], [x, 349]]);
    ctx.setLineDash([]);
    ctx.fillStyle = '#d3e7b5';
    ctx.fillText('鼓缝', x, 23);
  }
  closedMark(ctx, 75, top);
  closedMark(ctx, 782, top);
  closedMark(ctx, left + dx * 4, top + dy * 1.5);
  route(ctx, alternate, true);
  route(ctx, rig);
  markEdges(ctx, marks?.sealed ?? [], closedMark);
  markEdges(ctx, marks?.clamps ?? [], clampMark);
  for (const peg of PEGS) {
    const [x, y] = position(peg);
    const fixed = samePeg(peg, ENTRY) || samePeg(peg, EXIT);
    const tip = samePeg(peg, rig?.tip);
    ctx.beginPath();
    ctx.arc(x, y, tip ? 8 : fixed ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = tip ? '#fff1bd' : fixed ? '#a6d69f' : '#a4beb3';
    ctx.fill();
    if (fixed) {
      ctx.fillStyle = '#dcebd3';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'left';
      const isEntry = samePeg(peg, ENTRY);
      ctx.fillText(isEntry ? '入口' : '出口', x + 11, y + (isEntry ? 20 : -11));
    }
  }
  if (specimen) {
    ctx.fillStyle = '#efdfba';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`DRUM ROUTE   ${rig.ropeId}   V${specimen.version}   工单 ${specimen.order}`, 17, 382);
  }
}

export function downloadCanvas(specimen, save) {
  const canvas = document.createElement('canvas');
  canvas.width = MAP.width;
  canvas.height = MAP.height;
  draw(canvas, specimen.rig, null, specimen);
  canvas.toBlob((blob) => save(blob, `drum-${specimen.rig.ropeId}-v${specimen.version}.png`));
}
