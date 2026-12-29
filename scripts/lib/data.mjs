// Shared data fetching for profile SVG generators.
// Uses only Node.js built-ins (global fetch). Token is optional (used only for API rate limits).

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LANG_CACHE_FILE = path.join(ROOT, '.cache', 'languages.json');
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const fmt = (n) => Number(n || 0).toLocaleString('en-US');

export async function fetchContributions(username) {
  const res = await fetch(`https://github.com/users/${username}/contributions`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) profile-card-builder',
      Accept: 'text/html',
    },
  });
  if (!res.ok) throw new Error(`Contributions fetch failed: HTTP ${res.status}`);
  const html = await res.text();

  // Map tooltip target id -> tooltip text so day counts are matched by element id.
  const tooltips = new Map();
  const tipRe = /<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([\s\S]*?)<\/tool-tip>/g;
  let m;
  while ((m = tipRe.exec(html)) !== null) {
    tooltips.set(m[1], m[2].replace(/<[^>]+>/g, '').trim());
  }

  const countFromTip = (text, level) => {
    if (!text) return [0, 1, 2, 4, 6][level] ?? 1;
    if (/^no contributions/i.test(text)) return 0;
    const cm = text.match(/^([\d,]+)\s+contributions?/i);
    if (cm) return Number(cm[1].replace(/,/g, ''));
    return [0, 1, 2, 4, 6][level] ?? 1;
  };

  // GitHub renders 7 weekday rows of ~53 day cells each; dedupe by date and rebuild Sunday columns.
  const dayMap = new Map();
  const tagRe = /<td\b[^>]*>/g;
  while ((m = tagRe.exec(html)) !== null) {
    const tag = m[0];
    const dm = tag.match(/\bdata-date="([^"]+)"/);
    if (!dm) continue;
    const lm = tag.match(/\bdata-level="(\d+)"/);
    const im = tag.match(/\bid="([^"]+)"/);
    const level = lm ? Number(lm[1]) : 0;
    const tip = im ? tooltips.get(im[1]) : '';
    dayMap.set(dm[1], {
      date: dm[1],
      level,
      count: countFromTip(tip, level),
    });
  }

  const days = Array.from(dayMap.values()).sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0
  );
  if (!days.length) throw new Error('Could not parse any contribution days.');

  const weekBuckets = new Map();
  for (const d of days) {
    const t = Date.parse(`${d.date}T00:00:00Z`);
    const dow = new Date(t).getUTCDay(); // 0 = Sunday
    const weekStart = t - dow * 86400000;
    if (!weekBuckets.has(weekStart)) weekBuckets.set(weekStart, []);
    weekBuckets.get(weekStart).push({ ...d, row: dow });
  }

  const allWeeks = Array.from(weekBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, cells]) => cells);

  const weeks = allWeeks.slice(-53);

  const total = days.reduce((s, d) => s + d.count, 0);
  const activeDays = days.filter((d) => d.count > 0).length;

  let longestStreak = 0;
  let run = 0;
  let prevTime = null;
  for (const d of days) {
    const t = Date.parse(`${d.date}T00:00:00Z`);
    const contiguous = prevTime === null || t - prevTime === 86400000;
    if (d.count > 0) {
      run = contiguous ? run + 1 : 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 0;
    }
    prevTime = t;
  }

  // Current streak: today may be 0 without breaking yesterday's streak.
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].count === 0) idx -= 1;
  let currentStreak = 0;
  let expectedTime = idx >= 0 ? Date.parse(`${days[idx].date}T00:00:00Z`) : 0;
  for (; idx >= 0; idx--) {
    const d = days[idx];
    const t = Date.parse(`${d.date}T00:00:00Z`);
    if (d.count > 0 && (currentStreak === 0 ? expectedTime - t === 0 : expectedTime - t === 86400000)) {
      currentStreak += 1;
      expectedTime = t - 86400000;
    } else {
      break;
    }
  }

  // Label each month at the column containing the 1st of that month (GitHub convention).
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabels = [];
  let lastLabelCol = -10;
  for (let col = 0; col < weeks.length; col++) {
    for (const cell of weeks[col]) {
      if (!cell.date.endsWith('-01')) continue;
      if (col - lastLabelCol >= 3 && col < weeks.length - 2) {
        const month = Number(cell.date.slice(5, 7)) - 1;
        monthLabels.push({ label: monthNames[month], col });
        lastLabelCol = col;
      }
    }
  }

  return { weeks, total, activeDays, longestStreak, currentStreak, monthLabels };
}

async function readLangCache(username) {
  try {
    const raw = await readFile(LANG_CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed.username === username ? parsed : null;
  } catch {
    return null;
  }
}

async function writeLangCache(data) {
  try {
    await mkdir(path.dirname(LANG_CACHE_FILE), { recursive: true });
    await writeFile(LANG_CACHE_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
  } catch {
    // Cache is best-effort only.
  }
}

export async function fetchLanguages(username, token = '') {
  const cached = await readLangCache(username);
  const force = process.env.FORCE_LANG_REFRESH === '1';
  if (cached && !force && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { ...cached.result, fromCache: true };
  }

  try {
    const headers = {
      'User-Agent': 'profile-card-builder',
      Accept: 'application/vnd.github+json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(
      `https://api.github.com/users/${username}/repos?per_page=100&sort=pushed`,
      { headers }
    );
    if (!res.ok) throw new Error(`Repos fetch failed: HTTP ${res.status}`);
    const allRepos = await res.json();
    const repos = allRepos.filter((r) => !r.fork && !r.archived && !r.disabled);

    const totals = {};
    let okCount = 0;
    for (const repo of repos) {
      try {
        const lr = await fetch(repo.languages_url, { headers });
        if (!lr.ok) continue;
        okCount++;
        const langs = await lr.json();
        for (const [lang, bytes] of Object.entries(langs)) {
          if (lang === 'Dockerfile') continue;
          totals[lang] = (totals[lang] || 0) + bytes;
        }
      } catch {
        // Ignore a single repo failure so one repo never blocks profile updates.
      }
    }
    if (!okCount) throw new Error('All repository language requests failed.');

    const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    const grandTotal = sorted.reduce((s, [, b]) => s + b, 0) || 1;
    const top = sorted.slice(0, 6).map(([name, bytes]) => ({
      name,
      pct: (bytes / grandTotal) * 100,
    }));
    const otherPct = sorted.slice(6).reduce((s, [, b]) => s + (b / grandTotal) * 100, 0);
    if (otherPct > 0.2) top.push({ name: 'Other', pct: otherPct });

    const result = { top, repoCount: repos.length, okCount };
    await writeLangCache({ username, fetchedAt: Date.now(), result });
    return { ...result, fromCache: false };
  } catch (err) {
    if (cached) {
      console.warn(`Language fetch failed (${err.message}); using cached language data.`);
      return { ...cached.result, fromCache: true };
    }
    throw err;
  }
}
