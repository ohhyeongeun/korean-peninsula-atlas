#!/usr/bin/env node
// World Bank WDI API 에서 남한(KOR)·북한(PRK) 지표를 받아 data/worldbank.json 에 쓴다.
// 사용: node scripts/fetch-worldbank.mjs [--out data/worldbank.json]
// 네트워크가 막힌 곳에서는 실패한다. GitHub Actions(.github/workflows/worldbank-refresh.yml)에서 매달 돌린다.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const atlas = require('../src/atlas.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function buildUrl(code, countries) {
  const c = countries.map(encodeURIComponent).join(';');
  return 'https://api.worldbank.org/v2/country/' + c + '/indicator/' + encodeURIComponent(code) +
    '?format=json&per_page=200&date=2000:' + new Date().getFullYear();
}

export function assemble(config, responses, fetchedAt) {
  return {
    $comment: '자동 생성 파일. 손으로 고치지 말고 scripts/fetch-worldbank.mjs 를 다시 돌린다.',
    source: 'worldbank-wdi',
    fetchedAt,
    indicators: config.indicators.map((ind) => {
      const parsed = responses[ind.code] ? atlas.parseWorldBank(responses[ind.code]) : {};
      return {
        code: ind.code,
        label: ind.label,
        unit: ind.unit,
        category: ind.category,
        south: parsed.KOR || null,
        north: parsed.PRK || null,
        url: 'https://data.worldbank.org/indicator/' + ind.code
      };
    })
  };
}

async function main() {
  const outArg = process.argv.indexOf('--out');
  const out = outArg > -1 ? process.argv[outArg + 1] : path.join(root, 'data', 'worldbank.json');
  const config = JSON.parse(await readFile(path.join(root, 'data', 'worldbank-indicators.json'), 'utf8'));
  const responses = {};
  for (const ind of config.indicators) {
    const res = await fetch(buildUrl(ind.code, config.countries), { headers: { 'User-Agent': 'korean-peninsula-atlas' } });
    if (!res.ok) throw new Error(ind.code + ': HTTP ' + res.status);
    responses[ind.code] = await res.json();
    process.stdout.write(ind.code + ' ok\n');
  }
  const doc = assemble(config, responses, new Date().toISOString().slice(0, 10));
  await writeFile(out, JSON.stringify(doc, null, 2) + '\n');
  process.stdout.write('wrote ' + out + '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
