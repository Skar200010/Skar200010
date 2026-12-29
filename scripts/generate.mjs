// Single entry point to generate all data-driven profile SVGs.
// Zero npm dependencies — runs on Node 20+ locally and in GitHub Actions.
//
// Usage: node scripts/generate.mjs
// Optional env:
//   PROFILE_USERNAME  GitHub username (default: Skar200010)
//   GITHUB_TOKEN      Token for GitHub REST API rate limits (optional; never hardcode)

import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchContributions, fetchLanguages } from './lib/data.mjs';
import { buildActivitySvg, buildLanguagesSvg } from './lib/cards.mjs';
import { simulateSnake, buildSnakeSvg } from './lib/snake.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'assets');

const USERNAME = process.env.PROFILE_USERNAME || 'Skar200010';
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

async function main() {
  await mkdir(OUT_DIR, { recursive: true });

  console.log(`Fetching contribution calendar for ${USERNAME}...`);
  const contrib = await fetchContributions(USERNAME);
  console.log(
    `Parsed ${contrib.weeks.length} weeks: total=${contrib.total}, activeDays=${contrib.activeDays}, current=${contrib.currentStreak}, longest=${contrib.longestStreak}`
  );

  console.log('Fetching repository language stats...');
  let langs = null;
  try {
    langs = await fetchLanguages(USERNAME, TOKEN);
    console.log(
      `Languages from ${langs.okCount}/${langs.repoCount} repos${langs.fromCache ? ' (cache)' : ''}: ${langs.top.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(', ')}`
    );
  } catch (err) {
    console.warn(`Skipping language card update (${err.message}); keeping existing language SVGs.`);
  }

  console.log('Simulating contribution snake...');
  const sim = simulateSnake(contrib.weeks);
  const eatenCount = sim.eatTick.size;
  console.log(`Snake simulation: ${eatenCount}/${sim.initialFood} active days eaten in ${sim.bodies.length} frames`);

  const files = {
    'activity-dark.svg': buildActivitySvg(contrib, 'dark'),
    'activity-light.svg': buildActivitySvg(contrib, 'light'),
    'snake-dark.svg': buildSnakeSvg(sim, 'dark'),
    'snake.svg': buildSnakeSvg(sim, 'light'),
  };
  if (langs) {
    files['languages-dark.svg'] = buildLanguagesSvg(langs, 'dark');
    files['languages-light.svg'] = buildLanguagesSvg(langs, 'light');
  }

  for (const [name, content] of Object.entries(files)) {
    const full = content.trim() + '\n';
    await writeFile(path.join(OUT_DIR, name), full, 'utf8');
    console.log(`Wrote assets/${name} (${(full.length / 1024).toFixed(1)} KB)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
