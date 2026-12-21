/*
 * 한반도 국가정보 아틀라스: 순수 로직 (브라우저·Node 공용, 외부 의존성 없음)
 * - 데이터 검증(출처·기준 연도·금지 필드)
 * - 남북 비교(배율·차이)
 * - 필터, 최신값 고르기, CSV 내보내기
 * - World Bank API 응답 해석
 * - CelesTrak SATCAT 집계(나라별 궤도 위 물체 수, 개별 목록은 남기지 않음)
 * - 위성 영상 보기 범위와 NASA GIBS WMS 주소 만들기
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PeninsulaAtlas = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CATEGORIES = ['인구·사회', '경제', '대외무역', '에너지·자원', '물류·교통', '통신', '우주', '외교·국제', '국토·환경', '국방(집계)'];

  // 이 프로젝트는 국가 단위 집계 통계만 다룬다. 아래 키가 데이터 어디에든 나오면 검증에서 막는다.
  const FORBIDDEN_KEYS = [
    'lat', 'lon', 'lng', 'latitude', 'longitude', 'coordinates', 'coords', 'geometry', 'mgrs',
    'person', 'personName', 'fullName', 'birthDate', 'address', 'phone', 'email',
    'residentNumber', 'passport', 'photo', 'faceImage'
  ];

  const SIDES = ['south', 'north'];

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function findForbiddenKeys(value, path, out) {
    if (Array.isArray(value)) {
      value.forEach((v, i) => findForbiddenKeys(v, path + '[' + i + ']', out));
    } else if (isPlainObject(value)) {
      for (const key of Object.keys(value)) {
        if (FORBIDDEN_KEYS.some((f) => f.toLowerCase() === key.toLowerCase())) {
          out.push(path + '.' + key);
        }
        findForbiddenKeys(value[key], path + '.' + key, out);
      }
    }
    return out;
  }

  function isHttpsUrl(s) {
    if (typeof s !== 'string') return false;
    try {
      const u = new URL(s);
      return u.protocol === 'https:';
    } catch (e) {
      return false;
    }
  }

  function validateSources(sourcesDoc) {
    const errors = [];
    const ids = new Set();
    if (!sourcesDoc || !Array.isArray(sourcesDoc.sources)) {
      return { errors: ['sources: "sources" 배열이 없습니다'], ids };
    }
    sourcesDoc.sources.forEach((s, i) => {
      const where = 'sources[' + i + ']' + (s && s.id ? ' (' + s.id + ')' : '');
      if (!s || typeof s.id !== 'string' || !/^[a-z0-9-]+$/.test(s.id)) {
        errors.push(where + ': id 는 소문자·숫자·하이픈이어야 합니다');
        return;
      }
      if (ids.has(s.id)) errors.push(where + ': id 가 중복됩니다');
      ids.add(s.id);
      for (const k of ['publisher', 'title', 'published']) {
        if (typeof s[k] !== 'string' || !s[k].trim()) errors.push(where + ': ' + k + ' 가 비어 있습니다');
      }
      if (!isHttpsUrl(s.primaryUrl)) errors.push(where + ': primaryUrl 은 https 주소여야 합니다');
      if (!isHttpsUrl(s.via)) errors.push(where + ': via 는 https 주소여야 합니다');
      if (typeof s.primaryChecked !== 'boolean') errors.push(where + ': primaryChecked 는 true/false 여야 합니다');
    });
    findForbiddenKeys(sourcesDoc, 'sources', []).forEach((p) => errors.push(p + ': 개인정보·좌표 필드는 넣을 수 없습니다'));
    return { errors, ids };
  }

  function validate(indicatorsDoc, sourcesDoc, options) {
    const opts = options || {};
    const maxYear = opts.maxYear || new Date().getFullYear() + 1;
    const { errors, ids: sourceIds } = validateSources(sourcesDoc);

    if (!indicatorsDoc || !Array.isArray(indicatorsDoc.records)) {
      errors.push('indicators: "records" 배열이 없습니다');
      return errors;
    }
    const seen = new Set();
    indicatorsDoc.records.forEach((r, i) => {
      const where = 'records[' + i + ']' + (r && r.id ? ' (' + r.id + ')' : '');
      if (!r || typeof r.id !== 'string' || !/^[a-z0-9-]+$/.test(r.id)) {
        errors.push(where + ': id 는 소문자·숫자·하이픈이어야 합니다');
        return;
      }
      if (seen.has(r.id)) errors.push(where + ': id 가 중복됩니다');
      seen.add(r.id);
      if (typeof r.indicator !== 'string' || !/^[a-z0-9-]+$/.test(r.indicator)) {
        errors.push(where + ': indicator 는 소문자·숫자·하이픈이어야 합니다');
      }
      if (!CATEGORIES.includes(r.category)) errors.push(where + ': category 는 ' + CATEGORIES.join(', ') + ' 중 하나여야 합니다');
      if (typeof r.label !== 'string' || !r.label.trim()) errors.push(where + ': label 이 비어 있습니다');
      if (typeof r.unit !== 'string' || !r.unit.trim()) errors.push(where + ': unit 이 비어 있습니다');
      if (!Number.isInteger(r.year) || r.year < 1945 || r.year > maxYear) {
        errors.push(where + ': year 는 1945~' + maxYear + ' 사이 정수여야 합니다');
      }
      let present = 0;
      for (const side of SIDES) {
        const v = r[side];
        if (v === null) continue;
        if (!isPlainObject(v)) {
          errors.push(where + ': ' + side + ' 는 객체이거나 null 이어야 합니다');
          continue;
        }
        present++;
        if (typeof v.value !== 'number' || !Number.isFinite(v.value)) errors.push(where + ': ' + side + '.value 는 숫자여야 합니다');
        if (!sourceIds.has(v.source)) errors.push(where + ': ' + side + '.source "' + v.source + '" 가 sources.json 에 없습니다');
        if (v.year !== undefined && (!Number.isInteger(v.year) || v.year < 1945 || v.year > maxYear)) {
          errors.push(where + ': ' + side + '.year 가 올바르지 않습니다');
        }
      }
      if (present === 0) errors.push(where + ': south 와 north 가 둘 다 비어 있습니다');
    });
    findForbiddenKeys(indicatorsDoc, 'indicators', []).forEach((p) => errors.push(p + ': 개인정보·좌표 필드는 넣을 수 없습니다'));
    return errors;
  }

  function sideYear(record, side) {
    const v = record[side];
    return v && Number.isInteger(v.year) ? v.year : record.year;
  }

  // 남/북 배율과 차이. 단위가 % 이면 배율 대신 차이(%p)를 주 지표로 쓴다.
  function compare(record) {
    const s = record.south ? record.south.value : null;
    const n = record.north ? record.north.value : null;
    const out = { south: s, north: n, ratio: null, diff: null, primary: null, text: '한쪽 값 없음' };
    if (s === null || n === null) return out;
    out.diff = round(s - n, 4);
    if (n !== 0) out.ratio = round(s / n, 4);
    if (record.unit === '%') {
      out.primary = 'diff';
      out.text = '남−북 ' + signed(round(s - n, 2)) + '%p';
    } else if (out.ratio !== null) {
      out.primary = 'ratio';
      out.text = out.ratio >= 1
        ? '남한이 북한의 ' + formatNumber(round(out.ratio, 1)) + '배'
        : '북한이 남한의 ' + formatNumber(round(1 / out.ratio, 1)) + '배';
    }
    if (sideYear(record, 'south') !== sideYear(record, 'north')) {
      out.text += ' (기준 연도 다름)';
    }
    return out;
  }

  function round(x, digits) {
    const f = Math.pow(10, digits);
    return Math.round(x * f) / f;
  }

  function signed(x) {
    return (x > 0 ? '+' : '') + formatNumber(x);
  }

  function formatNumber(x) {
    if (x === null || x === undefined || !Number.isFinite(x)) return '—';
    const abs = Math.abs(x);
    const maxFrac = abs >= 1000 ? 1 : abs >= 1 ? 2 : 3;
    return x.toLocaleString('ko-KR', { maximumFractionDigits: maxFrac });
  }

  // 지표마다 가장 최근 연도의 레코드만 고른다. 같은 연도면 양쪽 값이 다 있는 쪽을 고른다.
  function latestByIndicator(records) {
    const best = new Map();
    for (const r of records) {
      const cur = best.get(r.indicator);
      const filled = (x) => (x.south ? 1 : 0) + (x.north ? 1 : 0);
      if (!cur || r.year > cur.year || (r.year === cur.year && filled(r) > filled(cur))) {
        best.set(r.indicator, r);
      }
    }
    return records.filter((r) => best.get(r.indicator) === r);
  }

  function filterRecords(records, criteria) {
    const c = criteria || {};
    const q = (c.query || '').trim().toLowerCase();
    return records.filter((r) => {
      if (c.category && c.category !== '전체' && !r.category.startsWith(c.category)) return false;
      if (c.year && r.year !== c.year) return false;
      if (c.bothSides && !(r.south && r.north)) return false;
      if (q) {
        const hay = [r.label, r.indicator, r.category, r.unit, r.notes || ''].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function seriesFor(records, indicator) {
    return records.filter((r) => r.indicator === indicator).slice().sort((a, b) => a.year - b.year);
  }

  function csvCell(v) {
    if (v === null || v === undefined) return '';
    const s = String(v);
    // 스프레드시트 수식 주입 방지
    const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? "'" + s : s;
    return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  }

  function toCSV(records, sourcesDoc) {
    const byId = new Map(((sourcesDoc && sourcesDoc.sources) || []).map((s) => [s.id, s]));
    const header = ['id', 'category', 'label', 'unit', 'year',
      'south_value', 'south_year', 'south_source', 'north_value', 'north_year', 'north_source', 'north_estimate', 'comparison'];
    const lines = [header.join(',')];
    for (const r of records) {
      const sSrc = r.south ? byId.get(r.south.source) : null;
      const nSrc = r.north ? byId.get(r.north.source) : null;
      const row = [
        r.id, r.category, r.label, r.unit, r.year,
        r.south ? r.south.value : '', r.south ? sideYear(r, 'south') : '', sSrc ? sSrc.publisher + ' 「' + sSrc.title + '」' : '',
        r.north ? r.north.value : '', r.north ? sideYear(r, 'north') : '', nSrc ? nSrc.publisher + ' 「' + nSrc.title + '」' : '',
        r.north && r.north.estimate ? 'yes' : '',
        compare(r).text
      ];
      lines.push(row.map(csvCell).join(','));
    }
    return lines.join('\n') + '\n';
  }

  // World Bank API v2 응답([meta, rows])에서 나라별 가장 최근 값을 뽑는다.
  function parseWorldBank(json) {
    if (!Array.isArray(json) || json.length < 2 || !Array.isArray(json[1])) {
      throw new Error('World Bank 응답 형식이 예상과 다릅니다');
    }
    const out = {};
    for (const row of json[1]) {
      if (!row || row.value === null || row.value === undefined) continue;
      const iso3 = row.countryiso3code || (row.country && row.country.id);
      const year = parseInt(row.date, 10);
      if (!iso3 || !Number.isInteger(year)) continue;
      if (!out[iso3] || year > out[iso3].year) {
        out[iso3] = { value: Number(row.value), year };
      }
    }
    return out;
  }

  // ---- CelesTrak SATCAT ----
  // 따옴표가 들어간 CSV 도 읽는 작은 파서. 첫 줄은 머리글.
  function parseCSV(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
        } else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    if (!rows.length) return [];
    const head = rows[0].map((h) => h.trim());
    return rows.slice(1).map((r) => {
      const o = {};
      head.forEach((h, i) => { o[h] = (r[i] || '').trim(); });
      return o;
    });
  }

  // SATCAT 행에서 소유 코드별로 궤도에 남아 있는(DECAY_DATE 가 빈) 물체 수만 센다.
  // 물체 이름·번호 같은 개별 목록은 돌려주지 않는다.
  function countSatcat(rows, owners) {
    const out = {};
    for (const o of owners) out[o] = { payloadsOnOrbit: 0, objectsOnOrbit: 0, payloadsTotal: 0, objectsTotal: 0 };
    for (const r of rows) {
      const c = out[r.OWNER];
      if (!c) continue;
      const onOrbit = !r.DECAY_DATE;
      const isPayload = r.OBJECT_TYPE === 'PAY';
      c.objectsTotal++;
      if (isPayload) c.payloadsTotal++;
      if (onOrbit) {
        c.objectsOnOrbit++;
        if (isPayload) c.payloadsOnOrbit++;
      }
    }
    return out;
  }

  // ---- 위성 영상 보기 (NASA GIBS WMS, EPSG:4326) ----
  // view = { lon, lat, span }  span 은 화면 가로 폭이 덮는 경도(도).
  function mapBbox(view, width, height) {
    const span = Math.min(40, Math.max(0.02, view.span));
    const hSpan = span * (height / width);
    const lat = Math.min(90 - hSpan / 2, Math.max(-90 + hSpan / 2, view.lat));
    return {
      west: round(view.lon - span / 2, 6), east: round(view.lon + span / 2, 6),
      south: round(lat - hSpan / 2, 6), north: round(lat + hSpan / 2, 6)
    };
  }

  // WMS 1.3.0 + EPSG:4326 은 축 순서가 위도,경도라서 BBOX 를 남,서,북,동 순서로 쓴다.
  function gibsUrl(endpoint, layer, bbox, width, height, date, { transparent = false } = {}) {
    const p = [
      ['SERVICE', 'WMS'], ['REQUEST', 'GetMap'], ['VERSION', '1.3.0'],
      ['LAYERS', layer.id], ['STYLES', ''], ['CRS', 'EPSG:4326'],
      ['BBOX', [bbox.south, bbox.west, bbox.north, bbox.east].join(',')],
      ['WIDTH', String(Math.round(width))], ['HEIGHT', String(Math.round(height))],
      ['FORMAT', layer.format || 'image/jpeg']
    ];
    if (layer.daily && date) p.push(['TIME', date]);
    if (transparent) p.push(['TRANSPARENT', 'TRUE']);
    return endpoint + '?' + p.map((kv) => kv[0] + '=' + encodeURIComponent(kv[1])).join('&');
  }

  // 화면(이미지) 위의 픽셀 위치. bbox 는 mapBbox 결과.
  function screenPoint(bbox, width, height, lon, lat) {
    return {
      x: round((lon - bbox.west) / (bbox.east - bbox.west) * width, 2),
      y: round((bbox.north - lat) / (bbox.north - bbox.south) * height, 2)
    };
  }

  // Keep the two country panels near their anchors unless their measured rectangles collide.
  function mapPanelPositions(width, height, panels) {
    const margin = 6, header = 34, gap = 8;
    const rects = panels.map(({ x, y, w, h }) => ({
      left: Math.max(margin, Math.min(width - w - margin, Math.round(x - w / 2))),
      top: Math.max(header, Math.min(height - h - margin, Math.round(y - h / 2))),
      w, h, x
    }));
    const [a, b] = rects;
    if (a && b &&
        a.left < b.left + b.w + gap && b.left < a.left + a.w + gap &&
        a.top < b.top + b.h + gap && b.top < a.top + a.h + gap) {
      // CSS caps each panel at half the space left after the margins and gap.
      const [left, right] = a.x <= b.x ? [a, b] : [b, a];
      left.left = margin;
      right.left = width - right.w - margin;
    }
    return rects.map(({ left, top }) => ({ left, top }));
  }

  // 지도 위 '요약'에 띄울 대표 지표
  const MAP_HEADLINE = ['population', 'gni-per-capita', 'trade-total', 'power-generation',
    'railway-length', 'mobile-subscriptions', 'space-payloads-on-orbit', 'military-personnel'];

  // 지도 위 패널용: 한쪽(south|north)의 최신 값 목록. 그쪽 값이 있는 레코드 중 가장 최근 것을 고른다.
  // category 가 '요약'이면 대표 지표만.
  function mapSummary(records, category, side, limit) {
    let rows = latestByIndicator(records.filter((r) => r[side]));
    if (!category || category === '요약') {
      rows = MAP_HEADLINE.map((ind) => rows.find((r) => r.indicator === ind)).filter(Boolean);
    } else {
      rows = filterRecords(rows, { category });
    }
    const out = [];
    for (const r of rows) {
      const v = r[side];
      if (!v) continue;
      out.push({ id: r.id, label: r.label, value: v.value, unit: r.unit, year: sideYear(r, side),
        estimate: !!v.estimate, source: v.source, comparison: compare(r).text });
      if (limit && out.length >= limit) break;
    }
    return out;
  }

  function validateMapConfig(cfg) {
    const errors = [];
    if (!cfg || !isHttpsUrl(cfg.endpoint)) errors.push('map: endpoint 는 https 주소여야 합니다');
    if (!cfg || typeof cfg.attribution !== 'string' || !cfg.attribution.trim()) errors.push('map: attribution 이 비어 있습니다');
    if (!cfg || !isHttpsUrl(cfg.termsUrl)) errors.push('map: termsUrl 은 https 주소여야 합니다');
    const layers = (cfg && cfg.layers) || [];
    if (!layers.length) errors.push('map: layers 가 비어 있습니다');
    layers.forEach((l, i) => {
      if (!l || typeof l.id !== 'string' || !/^[A-Za-z0-9_]+$/.test(l.id)) errors.push('map.layers[' + i + ']: id 형식이 올바르지 않습니다');
      if (!l || typeof l.title !== 'string' || !l.title.trim()) errors.push('map.layers[' + i + ']: title 이 비어 있습니다');
    });
    ((cfg && cfg.referenceLayers) || []).forEach((l, i) => {
      if (!l || typeof l.id !== 'string' || !/^[A-Za-z0-9_]+$/.test(l.id)) errors.push('map.referenceLayers[' + i + ']: id 형식이 올바르지 않습니다');
      if (!l || typeof l.title !== 'string' || !l.title.trim()) errors.push('map.referenceLayers[' + i + ']: title 이 비어 있습니다');
    });
    // 나라 이름표 자리(한 나라에 하나). 시설 위치가 아니다.
    const regions = (cfg && cfg.regions) || [];
    if (regions.length > 2) errors.push('map: regions 는 남한·북한 두 개까지만 둡니다');
    regions.forEach((r, i) => {
      const ok = r && (r.side === 'south' || r.side === 'north') && typeof r.title === 'string' &&
        [r.lon, r.lat].every((x) => typeof x === 'number' && Number.isFinite(x));
      if (!ok) errors.push('map.regions[' + i + ']: side(south|north), title, lon, lat 이 필요합니다');
    });
    const views = (cfg && cfg.views) || [];
    if (!views.length) errors.push('map: views 가 비어 있습니다');
    views.forEach((v, i) => {
      const ok = v && typeof v.title === 'string' && [v.lon, v.lat, v.span].every((x) => typeof x === 'number' && Number.isFinite(x));
      if (!ok) errors.push('map.views[' + i + ']: title, lon, lat, span 이 필요합니다');
    });
    // 보기 범위만 둔다. 시설·부대·사람 표시는 넣지 않는다(SCOPE.md).
    for (const k of ['markers', 'points', 'features', 'pins', 'overlays']) {
      if (cfg && cfg[k] !== undefined) errors.push('map: ' + k + ' 는 넣을 수 없습니다(표식 금지)');
    }
    return errors;
  }

  return {
    CATEGORIES,
    FORBIDDEN_KEYS,
    validate,
    validateSources,
    compare,
    formatNumber,
    latestByIndicator,
    filterRecords,
    seriesFor,
    toCSV,
    parseWorldBank,
    sideYear,
    parseCSV,
    countSatcat,
    mapBbox,
    gibsUrl,
    validateMapConfig,
    screenPoint,
    mapPanelPositions,
    mapSummary,
    MAP_HEADLINE
  };
}));
