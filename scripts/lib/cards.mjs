import { esc, fmt } from './data.mjs';

const PALETTES = {
  dark: {
    bg: '#0e0d0b',
    tile: '#16140f',
    border: '#2b261d',
    text: '#f7f3eb',
    muted: '#8a8175',
    levels: ['#1d1b16', '#3d2b12', '#7a4b12', '#c98218', '#fbbf24'],
    accents: ['#fbbf24', '#38bdf8', '#c084fc', '#34d399'],
  },
  light: {
    bg: '#ffffff',
    tile: '#faf9f6',
    border: '#e3dfd6',
    text: '#1f2328',
    muted: '#7a7367',
    levels: ['#f1ede4', '#fde68a', '#fbbf24', '#d97706', '#92400e'],
    accents: ['#d97706', '#0284c7', '#9333ea', '#059669'],
  },
};

const LANG_COLORS = {
  JavaScript: '#fbbf24',
  TypeScript: '#38bdf8',
  HTML: '#f97316',
  CSS: '#a78bfa',
  Dart: '#2dd4bf',
  PLpgSQL: '#34d399',
  SQL: '#34d399',
  Python: '#4ade80',
  Kotlin: '#c084fc',
  Shell: '#94a3b8',
  PowerShell: '#60a5fa',
  EJS: '#f59e0b',
  Other: '#9ca3af',
};
const FALLBACK_LANG_COLORS = ['#fb7185', '#38bdf8', '#a78bfa', '#34d399'];

function cardCss() {
  return `
    .sans { font-family: 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif; }
    .mono { font-family: ui-monospace, 'Cascadia Code', 'JetBrains Mono', Consolas, monospace; }
    .rise { opacity: 1; animation: rise 0.8s cubic-bezier(.2,.8,.2,1) both; }
    .grow-bar { transform-origin: 0px 0px; animation: growBar 1.2s cubic-bezier(.2,.8,.2,1) both; }
    .wk { animation: cellIn 0.55s ease-out both; }
    .seg { animation: segIn 0.7s cubic-bezier(.2,.8,.2,1) both; }
    .legend-item { animation: segIn 0.7s cubic-bezier(.2,.8,.2,1) both; }
    @keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes growBar { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    @keyframes cellIn { from { opacity: 0.15; } to { opacity: 1; } }
    @keyframes segIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    @media (prefers-reduced-motion: reduce) {
      .rise, .grow-bar, .wk, .seg, .legend-item { animation: none !important; opacity: 1 !important; transform: none !important; }
    }
  `;
}

export function buildActivitySvg(data, mode) {
  const p = PALETTES[mode];
  const W = 900;
  const H = 312;
  const tiles = [
    { label: 'CONTRIBUTIONS (1 YR)', value: fmt(data.total), accent: p.accents[0] },
    { label: 'CURRENT STREAK', value: `${fmt(data.currentStreak)} days`, accent: p.accents[1] },
    { label: 'LONGEST STREAK', value: `${fmt(data.longestStreak)} days`, accent: p.accents[2] },
    { label: 'ACTIVE DAYS', value: `${fmt(data.activeDays)} days`, accent: p.accents[3] },
  ];

  const tilesSvg = tiles
    .map((t, i) => {
      const x = 20 + i * 218;
      return `
      <g>
        <rect x="${x}" y="18" width="208" height="76" rx="10" fill="${p.tile}" stroke="${p.border}" />
        <g class="rise" style="animation-delay:${i * 0.12}s">
          <text x="${x + 16}" y="42" class="mono" font-size="10.5" font-weight="600" letter-spacing="0.8" fill="${p.muted}">${esc(t.label)}</text>
          <text x="${x + 16}" y="77" class="sans" font-size="28" font-weight="800" fill="${p.text}">${esc(t.value)}</text>
          <g transform="translate(${x + 16}, 86)">
            <rect class="grow-bar" style="animation-delay:${0.25 + i * 0.12}s" x="0" y="0" width="${Math.max(44, Math.min(176, String(t.value).length * 14))}" height="3" rx="1.5" fill="${t.accent}" />
          </g>
        </g>
      </g>`;
    })
    .join('');

  const gx = 60;
  const gy = 136;
  const step = 15;
  const sq = 11.5;

  const gridWeeks = data.weeks
    .map((week, col) => {
      const cells = week
        .map((d) => {
          const fill = p.levels[Math.min(4, Math.max(0, d.level))];
          return `<rect x="${gx + col * step}" y="${gy + d.row * step}" width="${sq}" height="${sq}" rx="2.5" fill="${fill}"><title>${esc(d.date)}: ${d.count} contributions</title></rect>`;
        })
        .join('');
      return `<g class="wk" style="animation-delay:${(0.3 + col * 0.018).toFixed(3)}s">${cells}</g>`;
    })
    .join('');

  const monthLabels = data.monthLabels
    .map(
      (m) =>
        `<text x="${gx + m.col * step}" y="${gy - 12}" class="mono" font-size="11" fill="${p.muted}">${m.label}</text>`
    )
    .join('');

  const legendX = gx + data.weeks.length * step - 118;
  const legendSwatches = p.levels
    .map(
      (c, i) =>
        `<rect x="${legendX + 36 + i * 15}" y="276" width="11.5" height="11.5" rx="2.5" fill="${c}" />`
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="GitHub contribution activity: ${data.total} contributions in the last year, current streak ${data.currentStreak} days, longest streak ${data.longestStreak} days">
  <title>GitHub Contribution Activity</title>
  <style>${cardCss()}</style>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="14" fill="${p.bg}" stroke="${p.border}" stroke-width="1.5" />
  ${tilesSvg}
  ${monthLabels}
  <text x="14" y="${gy + 24}" class="mono" font-size="10" fill="${p.muted}">Mon</text>
  <text x="14" y="${gy + 54}" class="mono" font-size="10" fill="${p.muted}">Wed</text>
  <text x="14" y="${gy + 84}" class="mono" font-size="10" fill="${p.muted}">Fri</text>
  ${gridWeeks}
  <g class="legend-item" style="animation-delay:1.2s">
    <text x="${legendX - 4}" y="286" text-anchor="end" class="mono" font-size="10.5" fill="${p.muted}">Less</text>
    ${legendSwatches}
    <text x="${legendX + 36 + 5 * 15 + 6}" y="286" class="mono" font-size="10.5" fill="${p.muted}">More</text>
  </g>
</svg>`;
}

export function buildLanguagesSvg(data, mode) {
  const p = PALETTES[mode];
  const W = 900;
  const H = 138;
  const barX = 24;
  const barW = W - 48;

  let cursor = 0;
  const segments = data.top
    .map((l, i) => {
      const color = LANG_COLORS[l.name] || FALLBACK_LANG_COLORS[i % FALLBACK_LANG_COLORS.length];
      const segW = Math.max(0, (l.pct / 100) * barW);
      const x = barX + cursor;
      cursor += segW;
      return `<g class="seg" style="animation-delay:${0.1 + i * 0.08}s"><rect x="${x.toFixed(2)}" y="44" width="${Math.max(0, segW - 1.5).toFixed(2)}" height="14" rx="3" fill="${color}" /></g>`;
    })
    .join('');

  const itemW = barW / Math.max(data.top.length, 1);
  const legend = data.top
    .map((l, i) => {
      const color = LANG_COLORS[l.name] || FALLBACK_LANG_COLORS[i % FALLBACK_LANG_COLORS.length];
      const x = barX + i * itemW;
      return `
      <g class="legend-item" style="animation-delay:${0.35 + i * 0.08}s">
        <circle cx="${x + 6}" cy="90" r="5" fill="${color}" />
        <text x="${x + 17}" y="94.5" class="sans" font-size="13" font-weight="600" fill="${p.text}">${esc(l.name)}</text>
        <text x="${x + 6}" y="116" class="mono" font-size="11.5" fill="${p.muted}">${l.pct.toFixed(1)}%</text>
      </g>`;
    })
    .join('');

  const aria = data.top.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(', ');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Top languages: ${esc(aria)}">
  <title>Most Used Languages</title>
  <style>${cardCss()}</style>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="14" fill="${p.bg}" stroke="${p.border}" stroke-width="1.5" />
  <text x="${barX}" y="27" class="sans" font-size="14" font-weight="700" fill="${p.text}">Most used languages</text>
  <text x="${W - 24}" y="27" text-anchor="end" class="mono" font-size="11" fill="${p.muted}">non-fork public repositories</text>
  ${segments}
  ${legend}
</svg>`;
}
