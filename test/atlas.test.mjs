// node --test 로 돌린다. 외부 패키지 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const A = require('../src/atlas.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => JSON.parse(readFileSync(path.join(root, p), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));

const indicators = load('data/indicators.json');
const sources = load('data/sources.json');

test('실제 데이터가 검증을 통과한다', () => {
  assert.deepEqual(A.validate(indicators, sources), []);
});

test('모든 수치에 출처와 기준 연도가 있다', () => {
  const ids = new Set(sources.sources.map((s) => s.id));
  for (const r of indicators.records) {
    assert.ok(Number.isInteger(r.year), r.id + ' year');
    for (const side of ['south', 'north']) {
      if (r[side]) assert.ok(ids.has(r[side].source), r.id + '.' + side + ' source');
    }
  }
});

test('원문 대조 전 출처는 확인한 보도 주소(via)를 남긴다', () => {
  for (const s of sources.sources) {
    if (!s.primaryChecked) assert.match(s.via, /^https:\/\//, s.id);
  }
});

test('출처에 없는 id 를 가리키면 검증에서 막는다', () => {
  const bad = clone(indicators);
  bad.records[0].south.source = 'no-such-source';
  assert.ok(A.validate(bad, sources).some((e) => e.includes('no-such-source')));
});

test('좌표·개인정보 필드는 어디에 있든 막는다', () => {
  const bad = clone(indicators);
  bad.records[0].north.latitude = 39.0;
  bad.records[1].person = { name: 'x' };
  const errs = A.validate(bad, sources);
  assert.ok(errs.some((e) => e.includes('latitude')));
  assert.ok(errs.some((e) => e.includes('.person')));
  const badSrc = clone(sources);
  badSrc.sources[0].email = 'someone@example.com';
  assert.ok(A.validate(indicators, badSrc).some((e) => e.includes('email')));
});

test('https 가 아닌 출처 주소, 빈 값, 잘못된 연도, 중복 id 를 막는다', () => {
  const s = clone(sources);
  s.sources[0].primaryUrl = 'http://example.com';
  assert.ok(A.validate(indicators, s).some((e) => e.includes('primaryUrl')));

  const r = clone(indicators);
  r.records[0].year = 1800;
  r.records[1].south = null; r.records[1].north = null;
  r.records[2].id = r.records[3].id;
  r.records[4].north.value = 'NaN';
  const errs = A.validate(r, sources);
  assert.ok(errs.some((e) => e.includes('year')));
  assert.ok(errs.some((e) => e.includes('둘 다 비어')));
  assert.ok(errs.some((e) => e.includes('중복')));
  assert.ok(errs.some((e) => e.includes('value 는 숫자')));
});

test('배율 비교: 1인당 GNI 2025 는 남한이 약 28배', () => {
  const r = indicators.records.find((x) => x.id === 'gni-per-capita-2025');
  const c = A.compare(r);
  assert.equal(c.primary, 'ratio');
  assert.ok(c.ratio > 27.5 && c.ratio < 28.5, String(c.ratio));
  assert.match(c.text, /남한이 북한의 28/);
});

test('북한 값이 큰 지표는 "북한이 남한의 N배"로 말한다', () => {
  const r = indicators.records.find((x) => x.id === 'military-personnel-2022');
  assert.match(A.compare(r).text, /^북한이 남한의 2\.6배/);
});

test('% 지표는 배율 대신 %p 차이로 비교한다', () => {
  const r = indicators.records.find((x) => x.id === 'real-gdp-growth-2024');
  const c = A.compare(r);
  assert.equal(c.primary, 'diff');
  assert.equal(c.text, '남−북 -1.7%p');
});

test('한쪽 값이 없거나 기준 연도가 다르면 그렇게 표시한다', () => {
  const r = indicators.records.find((x) => x.id === 'real-gdp-growth-2025');
  assert.equal(A.compare(r).text, '한쪽 값 없음');
  const area = indicators.records.find((x) => x.id === 'land-area');
  assert.match(A.compare(area).text, /기준 연도 다름/);
});

test('북한 값이 0 이면 배율을 내지 않는다', () => {
  const c = A.compare({ unit: '명', year: 2020, south: { value: 5 }, north: { value: 0 } });
  assert.equal(c.ratio, null);
  assert.equal(c.diff, 5);
});

test('latestByIndicator 는 지표마다 가장 최근 연도 하나만 남긴다', () => {
  const latest = A.latestByIndicator(indicators.records);
  const keys = latest.map((r) => r.indicator);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(latest.find((r) => r.indicator === 'gni-per-capita').year, 2025);
});

test('filterRecords: 분류·검색어·양쪽 값 조건', () => {
  const mil = A.filterRecords(indicators.records, { category: '국방(집계)' });
  assert.ok(mil.length >= 5 && mil.every((r) => r.category === '국방(집계)'));
  assert.equal(A.filterRecords(indicators.records, { category: '국방' }).length, mil.length, '분류 앞부분만 써도 찾는다');
  assert.ok(A.filterRecords(indicators.records, { query: '잠수' }).every((r) => r.label.includes('잠수')));
  assert.ok(A.filterRecords(indicators.records, { bothSides: true }).every((r) => r.south && r.north));
  assert.equal(A.filterRecords(indicators.records, { category: '전체' }).length, indicators.records.length);
});

test('seriesFor 는 연도순으로 정렬한다', () => {
  const s = A.seriesFor(indicators.records, 'gni-nominal');
  assert.deepEqual(s.map((r) => r.year), [2024, 2025]);
});

test('CSV: 머리줄, 행 수, 따옴표, 수식 주입 방지', () => {
  const csv = A.toCSV(indicators.records, sources);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, indicators.records.length + 1);
  assert.ok(lines[0].startsWith('id,category,label'));
  const evil = A.toCSV([{ id: 'x', category: '경제', label: '=HYPERLINK("a")', unit: '%', year: 2020,
    south: { value: 1, source: 'nope' }, north: null }], sources);
  assert.match(evil, /"'=HYPERLINK\(""a""\)"/);
});

test('World Bank 응답에서 나라별 최근 값(null 제외)을 고른다', () => {
  const fx = load('test/fixtures/worldbank-pop.json');
  const p = A.parseWorldBank(fx);
  assert.deepEqual(p.KOR, { value: 51717590, year: 2024 });
  assert.deepEqual(p.PRK, { value: 26160821, year: 2023 });
  assert.throws(() => A.parseWorldBank({ message: 'error' }));
});

test('fetch-worldbank: 주소 만들기와 결과 조립', async () => {
  const mod = await import('../scripts/fetch-worldbank.mjs');
  const url = mod.buildUrl('SP.POP.TOTL', ['KOR', 'PRK']);
  assert.match(url, /^https:\/\/api\.worldbank\.org\/v2\/country\/KOR;PRK\/indicator\/SP\.POP\.TOTL\?format=json/);
  const config = load('data/worldbank-indicators.json');
  const doc = mod.assemble(config, { 'SP.POP.TOTL': load('test/fixtures/worldbank-pop.json') }, '2026-01-01');
  const pop = doc.indicators.find((i) => i.code === 'SP.POP.TOTL');
  assert.equal(pop.north.year, 2023);
  assert.equal(doc.indicators.find((i) => i.code === 'AG.LND.FRST.ZS').south, null);
});

test('데모 페이지가 최신 빌드이고, 외부 스크립트·CDN 없이 돌아간다', async () => {
  const { build } = await import('../build.mjs');
  const html = build();
  assert.equal(readFileSync(path.join(root, 'docs/index.html'), 'utf8'), html, 'node build.mjs 를 다시 돌리세요');
  assert.ok(!/<script[^>]+src=/i.test(html), '외부 스크립트 없음');
  assert.ok(!/https?:\/\/[^"' ]*\.(js|css)(\?|"|')/i.test(html), 'CDN 없음');
  assert.equal((html.match(/<\/script>/gi) || []).length, 3, '스크립트 블록 3개');
});

test('데모 페이지의 스크립트가 문법 오류 없이 파싱된다', async () => {
  const { build } = await import('../build.mjs');
  const html = build();
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  for (const b of blocks) assert.doesNotThrow(() => new vm.Script(b));
});
