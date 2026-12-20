#!/usr/bin/env node
// 사용법:
//   node cli.mjs validate              데이터 검증(출처·연도·금지 필드)
//   node cli.mjs list [분류]           지표마다 최신값과 남북 비교
//   node cli.mjs series <indicator>    한 지표의 연도별 값
//   node cli.mjs csv > atlas.csv       전체를 CSV 로 내보내기
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const atlas = require('./src/atlas.js');
const root = path.dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(readFileSync(path.join(root, 'data', f), 'utf8'));

const indicators = load('indicators.json');
const sources = load('sources.json');
const srcName = (id) => {
  const s = sources.sources.find((x) => x.id === id);
  return s ? s.publisher + '「' + s.title + '」' : id;
};
const fmtSide = (r, side) => r[side]
  ? atlas.formatNumber(r[side].value) + ' ' + r.unit + ' (' + atlas.sideYear(r, side) + ', ' + srcName(r[side].source) + (r[side].estimate ? ', 추정' : '') + ')'
  : '—';

const [cmd = 'list', arg] = process.argv.slice(2);

if (cmd === 'validate') {
  const errors = atlas.validate(indicators, sources).concat(atlas.validateMapConfig(load('map.json')));
  if (errors.length) {
    errors.forEach((e) => console.error('✗ ' + e));
    process.exit(1);
  }
  console.log('✓ 레코드 ' + indicators.records.length + '개, 출처 ' + sources.sources.length + '곳, 위성 영상 설정 검증 통과');
} else if (cmd === 'list') {
  const rows = atlas.filterRecords(atlas.latestByIndicator(indicators.records), { category: arg });
  for (const r of rows) {
    console.log('[' + r.category + '] ' + r.label + ' (' + r.year + ')');
    console.log('  남: ' + fmtSide(r, 'south'));
    console.log('  북: ' + fmtSide(r, 'north'));
    console.log('  → ' + atlas.compare(r).text);
  }
} else if (cmd === 'series') {
  const rows = atlas.seriesFor(indicators.records, arg);
  if (!rows.length) { console.error('지표가 없습니다: ' + arg); process.exit(1); }
  for (const r of rows) console.log(r.year + '\t남 ' + fmtSide(r, 'south') + '\t북 ' + fmtSide(r, 'north'));
} else if (cmd === 'csv') {
  process.stdout.write(atlas.toCSV(indicators.records, sources));
} else {
  console.error('알 수 없는 명령: ' + cmd);
  process.exit(2);
}
