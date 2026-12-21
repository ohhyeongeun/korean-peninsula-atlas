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

// ---- 0.2.0: 우주·에너지·물류·통신·외교, 위성지도 ----

test('새 분류마다 레코드가 하나 이상 있다', () => {
  for (const c of A.CATEGORIES) {
    assert.ok(indicators.records.some((r) => r.category === c), c + ' 분류가 비어 있다');
  }
});

test('국가데이터처 자료는 원문과 대조됨으로 표시돼 있다', () => {
  const s = sources.sources.find((x) => x.id === 'nds-nk-indicators-2025');
  assert.equal(s.primaryChecked, true);
  assert.match(s.primaryUrl, /^https:\/\/mods\.go\.kr\//);
});

test('SATCAT 집계: 궤도에 남은 것만, 나라별 수만 센다', () => {
  const rows = A.parseCSV(readFileSync(path.join(root, 'test/fixtures/satcat-sample.csv'), 'utf8'));
  assert.equal(rows.length, 6);
  assert.equal(rows[1].OBJECT_NAME, 'TEST SAT, B');
  const c = A.countSatcat(rows, ['SKOR', 'NKOR']);
  assert.deepEqual(c.SKOR, { payloadsOnOrbit: 1, objectsOnOrbit: 2, payloadsTotal: 2, objectsTotal: 3 });
  assert.deepEqual(c.NKOR, { payloadsOnOrbit: 1, objectsOnOrbit: 1, payloadsTotal: 1, objectsTotal: 2 });
  assert.equal(c.US, undefined);
  // 개별 물체 이름이 결과에 남지 않는다
  assert.ok(!JSON.stringify(c).includes('TEST'));
});

test('fetch-celestrak applyCounts 는 우주 레코드 두 개만 고치고 원본은 그대로 둔다', async () => {
  const { applyCounts } = await import('../scripts/fetch-celestrak.mjs');
  const before = clone(indicators);
  const counts = { SKOR: { payloadsOnOrbit: 7, objectsOnOrbit: 9 }, NKOR: { payloadsOnOrbit: 2, objectsOnOrbit: 3 } };
  const next = applyCounts(indicators, counts, '2027-01-02');
  assert.deepEqual(indicators, before);
  const pay = next.records.find((r) => r.id === 'space-payloads-on-orbit');
  assert.equal(pay.year, 2027);
  assert.equal(pay.south.value, 7);
  assert.equal(pay.north.value, 2);
  assert.equal(next.records.find((r) => r.id === 'space-objects-on-orbit').north.value, 3);
  assert.deepEqual(A.validate(next, sources), []);
});

test('위성지도 보기 범위는 화면 비율을 따르고 위도 끝을 넘지 않는다', () => {
  const b = A.mapBbox({ lon: 127.5, lat: 38, span: 8 }, 800, 600);
  assert.deepEqual(b, { west: 123.5, east: 131.5, south: 35, north: 41 });
  const top = A.mapBbox({ lon: 0, lat: 89, span: 20 }, 400, 400);
  assert.ok(top.north <= 90);
  const tiny = A.mapBbox({ lon: 127, lat: 37, span: 0 }, 100, 100);
  assert.ok(tiny.east - tiny.west > 0);
});

test('GIBS 주소: WMS 1.3.0 축 순서(남,서,북,동), 날짜는 날짜별 영상에만', () => {
  const bbox = { west: 123.5, east: 131.5, south: 35, north: 41 };
  const u = new URL(A.gibsUrl('https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi', { id: 'X', daily: true }, bbox, 800, 600, '2026-12-01'));
  assert.equal(u.searchParams.get('BBOX'), '35,123.5,41,131.5');
  assert.equal(u.searchParams.get('CRS'), 'EPSG:4326');
  assert.equal(u.searchParams.get('TIME'), '2026-12-01');
  const s = new URL(A.gibsUrl('https://example.org/wms', { id: 'Y', daily: false }, bbox, 800, 600, '2026-12-01'));
  assert.equal(s.searchParams.get('TIME'), null);
});

test('위성지도 설정: 실제 설정은 통과, 표식·http 주소는 막는다', () => {
  const map = load('data/map.json');
  assert.deepEqual(A.validateMapConfig(map), []);
  const bad = clone(map);
  bad.markers = [{ title: 'x' }];
  bad.endpoint = 'http://example.org/wms';
  const errs = A.validateMapConfig(bad);
  assert.ok(errs.some((e) => e.includes('markers')));
  assert.ok(errs.some((e) => e.includes('endpoint')));
});

test('check-map-layers 는 GetCapabilities 에 없는 layer 를 찾아낸다', async () => {
  const { missingLayers } = await import('../scripts/check-map-layers.mjs');
  const xml = '<Layer><Name>A_Layer</Name></Layer><Layer><Name> B_Layer </Name></Layer>';
  assert.deepEqual(missingLayers(xml, ['A_Layer', 'B_Layer', 'C_Layer']), ['C_Layer']);
});

test('데모 페이지에 GIBS 출처 표기가 들어 있다', () => {
  const html = readFileSync(path.join(root, 'docs/index.html'), 'utf8');
  assert.ok(html.includes("NASA's Global Imagery Browse Services (GIBS)"));
  assert.ok(html.includes('id="map-section"'));
});

// ---- 0.3.0: 위성지도 위 지표 패널, 참고 겹침 ----

test('screenPoint: 경위도를 화면 픽셀로 바꾼다', () => {
  const bbox = { west: 120, east: 130, south: 35, north: 40 };
  assert.deepEqual(A.screenPoint(bbox, 1000, 500, 125, 37.5), { x: 500, y: 250 });
  assert.deepEqual(A.screenPoint(bbox, 1000, 500, 120, 40), { x: 0, y: 0 });
});

test('mapSummary: 요약은 대표 지표, 분류를 고르면 그 분류 최신값만', () => {
  const s = A.mapSummary(indicators.records, '요약', 'south');
  assert.ok(s.length >= 6);
  assert.ok(s.every((x) => A.MAP_HEADLINE.includes(indicators.records.find((r) => r.id === x.id).indicator)));
  const pop = s.find((x) => x.label === '인구');
  assert.equal(pop.value, 5175.1);
  const n = A.mapSummary(indicators.records, '우주', 'north');
  assert.deepEqual(n.map((x) => x.value), [1, 2]);
  assert.equal(A.mapSummary(indicators.records, '에너지·자원', 'north', 3).length, 3);
  // 북한만 있는 석탄 매장량은 남한 패널에 나오지 않는다
  assert.ok(!A.mapSummary(indicators.records, '에너지·자원', 'south').some((x) => x.id === 'nk-coal-reserves'));
});

test('위성지도 설정: 이름표 자리는 남북 두 개까지, 참고 겹침 id 형식 검사', () => {
  const map = load('data/map.json');
  assert.equal(map.regions.length, 2);
  const bad = clone(map);
  bad.regions.push({ side: 'north', title: 'x', lon: 1, lat: 1 });
  bad.referenceLayers.push({ id: 'bad id', title: '' });
  const errs = A.validateMapConfig(bad);
  assert.ok(errs.some((e) => e.includes('regions')));
  assert.ok(errs.some((e) => e.includes('referenceLayers')));
});

test('mapSummary: 최신 연도에 그쪽 값이 없으면 그 전 연도 값을 쓴다', () => {
  const south = A.mapSummary(indicators.records, '요약', 'south');
  const trade = south.find((x) => x.label === '대외무역 총액');
  assert.equal(trade.year, 2024);
  assert.equal(trade.value, 13154);
});

test('GIBS 참조 오버레이만 명시적으로 투명 배경을 요청한다', () => {
  const map = load('data/map.json');
  const bbox = A.mapBbox(map.views[0], 960, 560);
  for (const layer of map.referenceLayers) {
    const url = new URL(A.gibsUrl(map.endpoint, layer, bbox, 960, 560, undefined, { transparent: true }));
    assert.equal(url.searchParams.get('TRANSPARENT'), 'TRUE');
    assert.equal(url.searchParams.get('FORMAT'), 'image/png');
  }
  for (const layer of map.layers) {
    const url = new URL(A.gibsUrl(map.endpoint, layer, bbox, 960, 560, '2026-12-01'));
    assert.equal(url.searchParams.has('TRANSPARENT'), false);
  }
});

test('동북아 넓게: 겹치는 남북 패널에 화면 폭 양쪽의 공간을 할당한다', () => {
  const map = load('data/map.json');
  const view = map.views.find((v) => v.title === '동북아 넓게');
  for (const [w, h] of [[960, 560], [320, 220]]) {
    const bbox = A.mapBbox(view, w, h);
    const pw = Math.min(230, (w - 20) / 2);
    const ph = Math.min(220, h * 0.7);
    const panels = map.regions.map((r) => ({
      ...A.screenPoint(bbox, w, h, r.lon, r.lat), w: pw, h: ph
    }));
    const [south, north] = A.mapPanelPositions(w, h, panels);
    assert.ok(north.left + pw + 8 <= south.left);
    for (const { left, top } of [south, north]) {
      assert.ok(left >= 6 && left + pw <= w - 6);
      assert.ok(top >= 34 && top + ph <= h - 6);
    }
  }
});

test('겹치지 않는 두 패널은 지도상의 위치를 유지한다', () => {
  assert.deepEqual(A.mapPanelPositions(960, 560, [
    { x: 250, y: 190, w: 230, h: 100 },
    { x: 650, y: 350, w: 230, h: 120 },
  ]), [{ left: 135, top: 140 }, { left: 535, top: 290 }]);
});
