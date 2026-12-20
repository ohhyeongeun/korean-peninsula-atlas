#!/usr/bin/env node
// CelesTrak SATCAT(https://celestrak.org/pub/satcat.csv)을 받아 남한(SKOR)·북한(NKOR) 소유
// 물체 가운데 궤도에 남은 수만 센다. 개별 위성 이름·번호는 저장하지 않는다.
// 사용: node scripts/fetch-celestrak.mjs           (수만 출력)
//       node scripts/fetch-celestrak.mjs --write   (data/indicators.json 의 우주 레코드 두 개를 고침)
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const atlas = require('../src/atlas.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const SATCAT_URL = 'https://celestrak.org/pub/satcat.csv';
export const OWNERS = { south: 'SKOR', north: 'NKOR' };

// 집계 결과를 우주 레코드 두 개에 반영한다. 원본 문서를 바꾸지 않고 새 문서를 돌려준다.
export function applyCounts(indicatorsDoc, counts, asOf) {
  const doc = JSON.parse(JSON.stringify(indicatorsDoc));
  const year = Number(asOf.slice(0, 4));
  const set = (id, key) => {
    const rec = doc.records.find((r) => r.id === id);
    if (!rec) throw new Error(id + ' 레코드가 없습니다');
    rec.year = year;
    rec.south.value = counts[OWNERS.south][key];
    rec.north.value = counts[OWNERS.north][key];
  };
  set('space-payloads-on-orbit', 'payloadsOnOrbit');
  set('space-objects-on-orbit', 'objectsOnOrbit');
  return doc;
}

async function main() {
  const res = await fetch(SATCAT_URL, { headers: { 'User-Agent': 'korean-peninsula-atlas' } });
  if (!res.ok) throw new Error('satcat.csv: HTTP ' + res.status);
  const rows = atlas.parseCSV(await res.text());
  if (!rows.length || !('OWNER' in rows[0]) || !('DECAY_DATE' in rows[0])) throw new Error('satcat.csv 머리글이 예상과 다릅니다');
  const counts = atlas.countSatcat(rows, Object.values(OWNERS));
  const asOf = new Date().toISOString().slice(0, 10);
  console.log(JSON.stringify({ asOf, counts }, null, 2));
  if (process.argv.includes('--write')) {
    const p = path.join(root, 'data', 'indicators.json');
    const next = applyCounts(JSON.parse(await readFile(p, 'utf8')), counts, asOf);
    await writeFile(p, JSON.stringify(next, null, 2) + '\n');
    console.log('wrote ' + p + ' (출처 메모의 기준일은 손으로 고쳐 주세요)');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
