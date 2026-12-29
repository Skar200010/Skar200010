// Self-contained contribution snake generator.
// Simulates a greedy snake on the real 53x7 contribution grid and renders a compact
// SMIL-animated SVG (x/y keyframes are run-length coalesced). Works inside <img> tags.

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const mixHex = (a, b, t) => {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
};

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function simulateSnake(weeks) {
  const cols = weeks.length;
  const rows = 7;
  const size = cols * rows;

  const cellInfo = new Array(size).fill(null);
  const foodSet = new Set();

  for (let c = 0; c < cols; c++) {
    for (const d of weeks[c]) {
      const p = d.row * cols + c;
      cellInfo[p] = { date: d.date, level: d.level, count: d.count, col: c, row: d.row };
      if (d.level > 0) foodSet.add(p);
    }
  }

  const initialFood = foodSet.size;
  const findNearestPath = (start, targets, blocked) => {
    if (targets.has(start)) return [];
    const prev = new Int32Array(size).fill(-1);
    const seen = new Uint8Array(size);
    const queue = new Int32Array(size);
    let qh = 0;
    let qt = 0;
    queue[qt++] = start;
    seen[start] = 1;

    while (qh < qt) {
      const cur = queue[qh++];
      const cx = cur % cols;
      const cy = (cur - cx) / cols;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const np = ny * cols + nx;
        if (seen[np] || blocked.has(np)) continue;
        seen[np] = 1;
        prev[np] = cur;
        if (targets.has(np)) {
          const path = [];
          let node = np;
          while (node !== start && node !== -1) {
            path.push(node);
            node = prev[node];
          }
          return path.reverse();
        }
        queue[qt++] = np;
      }
    }
    return null;
  };

  // A move is "safe" if, after making it, the head can still reach its tail through free cells.
  // Since the tail advances every step, reachability of the tail prevents permanent self-trapping.
  const canReachTail = (body) => {
    if (body.length <= 2) return true;
    const tail = body[body.length - 1];
    const blocked = new Set(body.slice(0, -1));
    blocked.delete(tail);
    const target = new Set([tail]);
    return findNearestPath(body[0], target, blocked) !== null;
  };

  const freeSpaceScore = (start, occupied) => {
    const seen = new Uint8Array(size);
    const queue = [start];
    seen[start] = 1;
    let count = 0;
    for (let i = 0; i < queue.length && count < 80; i++) {
      const cur = queue[i];
      count++;
      const cx = cur % cols;
      const cy = (cur - cx) / cols;
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const np = ny * cols + nx;
        if (seen[np] || occupied.has(np)) continue;
        seen[np] = 1;
        queue.push(np);
      }
    }
    return count;
  };

  // Start on the first food cell scanning top-to-bottom, left-to-right.
  let startPos = -1;
  for (let c = 0; c < cols && startPos === -1; c++) {
    for (let r = 0; r < rows; r++) {
      const p = r * cols + c;
      if (foodSet.has(p)) {
        startPos = p;
        break;
      }
    }
  }
  if (startPos === -1) startPos = 0;

  // Spawn on a nearby empty (non-food) square so every single food square is visibly eaten in the loop.
  const firstFood = startPos;
  let spawnPos = -1;
  const queue = [firstFood];
  const seen = new Set([firstFood]);
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    if (!foodSet.has(cur)) {
      spawnPos = cur;
      break;
    }
    const cx = cur % cols;
    const cy = (cur - cx) / cols;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const np = ny * cols + nx;
      if (!seen.has(np)) {
        seen.add(np);
        queue.push(np);
      }
    }
  }
  startPos = spawnPos === -1 ? firstFood : spawnPos;

  const eatTick = new Map();

  let body = [startPos];
  const bodies = [body.slice()];
  const maxSteps = 30000;
  let lastDir = null;

  for (let step = 1; step <= maxSteps; step++) {
    if (foodSet.size === 0) break;

    const head = body[0];
    const hx = head % cols;
    const hy = (head - hx) / cols;
    const tail = body[body.length - 1];
    const occupied = new Set(body);
    occupied.delete(tail);

    const candidates = [];
    for (const [dx, dy] of DIRS) {
      const nx = hx + dx;
      const ny = hy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const np = ny * cols + nx;
      if (occupied.has(np)) continue;

      const ate = foodSet.has(np);
      const nextBody = [np, ...body];
      if (!ate) nextBody.pop();

      const safe = canReachTail(nextBody);
      const nextTail = nextBody[nextBody.length - 1];
      const nextBlocked = new Set(nextBody.slice(0, -1));
      nextBlocked.delete(nextTail);

      let score = 0;
      if (!safe) score += 100000;

      if (ate) {
        score -= 2000;
      } else {
        const path = findNearestPath(np, foodSet, nextBlocked);
        score += path ? path.length * 12 : 800;
      }

      // Prefer open space and continuing straight (fewer kinks -> cleaner motion and smaller SVG).
      score -= freeSpaceScore(np, occupied) * 0.35;
      const dirKey = `${dx},${dy}`;
      if (lastDir === dirKey) score -= 14;

      candidates.push({ np, ate, score, dirKey });
    }

    if (!candidates.length) break;
    candidates.sort((a, b) => a.score - b.score);
    const chosen = candidates[0];

    const nextBody = [chosen.np, ...body];
    if (chosen.ate) {
      foodSet.delete(chosen.np);
      eatTick.set(chosen.np, step);
    } else {
      nextBody.pop();
    }
    body = nextBody;
    lastDir = chosen.dirKey;
    bodies.push(body.slice());
  }

  // Brief pause at the end of a completed run before looping.
  const pauseTicks = Math.min(30, Math.max(12, Math.round(bodies.length * 0.02)));
  const full = bodies[bodies.length - 1];
  for (let i = 0; i < pauseTicks; i++) bodies.push(full.slice());

  return { cols, rows, cellInfo, bodies, eatTick, initialFood };
}

function coalesceKeys(samples) {
  // samples: [{ t, v }] sorted by t; merge consecutive equal v values.
  const out = [];
  for (const { t, v } of samples) {
    if (!out.length || out[out.length - 1].v !== v) {
      out.push({ t, v });
    }
  }
  return out;
}

export function buildSnakeSvg(sim, mode) {
  const palettes = {
    dark: {
      bg: '#0e0d0b',
      border: '#2b261d',
      text: '#f7f3eb',
      muted: '#8a8175',
      levels: ['#1d1b16', '#3d2b12', '#7a4b12', '#c98218', '#fbbf24'],
      head: '#38bdf8',
      bodyA: '#fbbf24',
      bodyB: '#d97706',
    },
    light: {
      bg: '#ffffff',
      border: '#e3dfd6',
      text: '#1f2328',
      muted: '#7a7367',
      levels: ['#f1ede4', '#fde68a', '#fbbf24', '#d97706', '#92400e'],
      head: '#0284c7',
      bodyA: '#f59e0b',
      bodyB: '#b45309',
    },
  };
  const p = palettes[mode];

  const { cols, rows, cellInfo, bodies, eatTick, initialFood } = sim;
  const maxTicks = Math.max(1, bodies.length - 1);
  const durSec = Math.min(95, Math.max(38, maxTicks * 0.042));
  const dur = `${durSec.toFixed(2)}s`;
  const denom = maxTicks + 1; // loop wraps from keyTime = maxTicks/denom to 1/0

  const pitch = 14;
  const gx = Math.round((900 - (cols * pitch - (pitch - 11.5))) / 2);
  const gy = 54;
  const segOffset = 0.5; // 13px segment centered in 14px pitch cell
  const sqSize = 11.5;
  const sqOffset = (pitch - sqSize) / 2;

  // Background grid: non-food squares static; food squares disappear when eaten.
  const gridSquares = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const pos = r * cols + c;
      const info = cellInfo[pos];
      const level = info ? Math.min(4, Math.max(0, info.level)) : 0;
      const fill = p.levels[level];
      const x = (gx + c * pitch + sqOffset).toFixed(2);
      const y = (gy + r * pitch + sqOffset).toFixed(2);
      const sEat = eatTick.get(pos);
      if (level > 0 && sEat !== undefined) {
        const kt = (sEat / denom).toFixed(6);
        gridSquares.push(
          `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${fill}"><title>${info.date}: ${info.count} contributions</title><animate attributeName="opacity" values="1;0" keyTimes="0;${kt}" calcMode="discrete" dur="${dur}" repeatCount="indefinite" /></rect>`
        );
      } else {
        gridSquares.push(
          `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.5" fill="${fill}">${info ? `<title>${info.date}: ${info.count} contributions</title>` : ''}</rect>`
        );
      }
    }
  }

  // Find max body length and segment birth ticks.
  let maxLen = 0;
  for (const b of bodies) if (b.length > maxLen) maxLen = b.length;

  const segSvg = [];
  for (let s = 0; s < maxLen; s++) {
    let birth = 0;
    while (birth < bodies.length && bodies[birth].length <= s) birth++;

    const samplesX = [];
    const samplesY = [];
    // SMIL requires keyTimes to start at 0; before birth the segment is hidden via opacity,
    // so seed t=0 with its birth position and then record all subsequent tick positions.
    for (let t = 0; t <= maxTicks; t++) {
      const sampleT = Math.max(t, birth);
      const pos = bodies[sampleT][s];
      const cx = pos % cols;
      const cy = (pos - cx) / cols;
      samplesX.push({ t, v: +(gx + cx * pitch + segOffset).toFixed(2) });
      samplesY.push({ t, v: +(gy + cy * pitch + segOffset).toFixed(2) });
    }
    if (!samplesX.length) continue;

    const kx = coalesceKeys(samplesX);
    const ky = coalesceKeys(samplesY);
    const valuesX = kx.map((k) => k.v).join(';');
    const keyTimesX = kx.map((k) => (k.t / denom).toFixed(5)).join(';');
    const valuesY = ky.map((k) => k.v).join(';');
    const keyTimesY = ky.map((k) => (k.t / denom).toFixed(5)).join(';');

    const color =
      s === 0
        ? p.head
        : mixHex(p.bodyA, p.bodyB, Math.min(1, s / Math.max(1, Math.min(maxLen - 1, initialFood))));

    const x0 = samplesX[0].v;
    const y0 = samplesY[0].v;
    const opacityAnim =
      birth > 0
        ? `<animate attributeName="opacity" values="0;1" keyTimes="0;${(birth / denom).toFixed(6)}" calcMode="discrete" dur="${dur}" repeatCount="indefinite" />`
        : '';

    segSvg.push(
      `<rect x="${x0}" y="${y0}" width="13" height="13" rx="3.5" fill="${color}"${birth > 0 ? ' opacity="0"' : ''}>${opacityAnim}<animate attributeName="x" values="${valuesX}" keyTimes="${keyTimesX}" calcMode="discrete" dur="${dur}" repeatCount="indefinite" /><animate attributeName="y" values="${valuesY}" keyTimes="${keyTimesY}" calcMode="discrete" dur="${dur}" repeatCount="indefinite" /></rect>`
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 178" width="900" height="178" role="img" aria-label="Contribution snake eating ${initialFood} active contribution days">
  <title>Contribution Snake</title>
  <style>
    .sans { font-family: 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif; }
    .mono { font-family: ui-monospace, 'Cascadia Code', 'JetBrains Mono', Consolas, monospace; }
  </style>
  <rect x="0.75" y="0.75" width="898.5" height="176.5" rx="14" fill="${p.bg}" stroke="${p.border}" stroke-width="1.5" />
  <circle cx="24" cy="26" r="4" fill="${p.head}" />
  <text x="36" y="30" class="sans" font-size="13.5" font-weight="700" fill="${p.text}">Contribution snake</text>
  <text x="876" y="30" text-anchor="end" class="mono" font-size="11" fill="${p.muted}">eating ${initialFood} active days · refreshes daily</text>
  ${gridSquares.join('')}
  <g class="snake-body">
    ${segSvg.join('')}
  </g>
</svg>`;
}
