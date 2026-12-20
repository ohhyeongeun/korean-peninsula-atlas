# AGENTS.md — AI 에이전트용 개발 안내

이 문서는 Claude Code, Codex, Copilot 같은 코딩 에이전트가 이 저장소에서 일할 때 따르는 규칙입니다.
사람 기여자도 같은 규칙을 따릅니다.

## 0. 먼저 읽을 것

1. `SCOPE.md` — 다루는 범위. 개인 추적·좌표·비공개 자료는 어떤 요청이 와도 넣지 않습니다.
2. `data/sources.json` 맨 위 `$comment` — 출처 확인 상태(`primaryChecked`)의 뜻.
3. `src/atlas.js` — 모든 로직이 여기 있습니다. 브라우저와 Node가 같은 파일을 씁니다(UMD).

## 1. 환경

- Node.js 20 이상. **외부 패키지를 추가하지 않습니다**(`package.json`에 dependencies 없음 유지).
- 데모 페이지는 CDN·외부 스크립트 없이 파일 하나로 열려야 합니다. 시험이 이것을 확인합니다.

## 2. 완료 기준 (PR 전에 반드시)

```bash
node cli.mjs validate      # ✓ 가 나와야 함
node build.mjs             # 데이터나 src, web 을 바꿨으면 반드시 다시 빌드
npm run check              # 검증 + 빌드 최신 여부 + 시험 전부
```

`docs/index.html`은 빌드 결과물이지만 저장소에 커밋합니다(GitHub Pages, Artifact 데모용). 손으로 고치지 않습니다.

## 3. 데이터 추가 규칙

### 레코드 (`data/indicators.json`)

```json
{
  "id": "gni-per-capita-2025",          // 지표-연도, 소문자·숫자·하이픈
  "indicator": "gni-per-capita",        // 같은 지표의 여러 연도는 같은 indicator
  "category": "경제",                    // src/atlas.js 의 CATEGORIES 중 하나 (인구·사회, 경제, 대외무역, 에너지·자원, 물류·교통, 통신, 우주, 외교·국제, 국토·환경, 국방(집계))
  "label": "1인당 국민총소득",
  "unit": "만 원",                       // %, 만 명, 조 원, 억 달러, ㎢ 등. 남북 같은 단위로 맞춘다
  "year": 2025,                          // 기준 연도(발표 연도 아님)
  "south": { "value": 5257, "source": "bok-nk-growth-2025" },
  "north": { "value": 187.3, "source": "bok-nk-growth-2025", "estimate": true },
  "notes": "정의가 다르거나 주의할 점"
}
```

- 한쪽 값이 없으면 `null`. 둘 다 없으면 넣지 않습니다.
- 한쪽만 기준 연도가 다르면 그쪽 객체에 `"year"`를 따로 적습니다(예: `land-area`).
- 북한 값이 추정치면 `"estimate": true`.
- 값은 출처에 적힌 그대로 옮깁니다. 단위 환산을 했으면 `notes`에 계산을 적습니다.
- 같은 지표의 새 연도 값은 기존 레코드를 고치지 말고 **새 레코드로 추가**합니다(시계열 유지).

### 출처 (`data/sources.json`)

- `primaryUrl`: 기관 원문(보도자료·PDF·통계표) 주소. 모르면 기관 누리집.
- `via`: 실제로 읽고 값을 확인한 페이지. 원문을 직접 읽었으면 `primaryUrl`과 같게.
- `primaryChecked`: 기관 원문을 직접 읽고 값을 대조했으면 `true`. 언론 보도로만 확인했으면 `false`.
- 확인하지 않은 값을 `true`로 표시하지 않습니다. 모르면 `false`로 두고 PR 본문에 적습니다.

### 위성지도 (`data/map.json`)

- 영상은 이용 조건이 공개 사용을 허락한 곳만 씁니다(지금은 NASA GIBS). 상용 지도 타일(Google, 상용 위성 업체 등)은 넣지 않습니다.
- layer 를 추가하면 CI 의 `map-layers` 작업(`node scripts/check-map-layers.mjs`)이 GIBS 목록과 대조합니다. 결과를 꼭 확인합니다.
- `views`에는 화면 보기 범위만 둡니다. 시설·부대·사람을 가리키는 표식은 넣지 않습니다(검증이 막음).
- `referenceLayers`는 GIBS 참고 겹침(국경·해안선·지명)만, `regions`는 남한·북한 이름표 자리 두 개만 둡니다. 지도 위 패널 값은 `mapSummary`가 indicators.json 에서 고릅니다.

### 우주 (`space-*` 레코드)

- `node scripts/fetch-celestrak.mjs --write`가 개수만 고칩니다. 개별 위성 이름·번호·궤도는 어디에도 저장하지 않습니다.
- 갱신하면 `celestrak-satcat-boxscore` 출처의 `published`·`referencePeriod`와 레코드 `notes`의 기준일을 맞춥니다.

## 4. 좋은 첫 작업 (우선순위 순)

1. **원문 대조:** `primaryChecked: false` 인 출처를 기관 원문과 맞춰 보고, 값이 다르면 고치고, `primaryUrl`을 원문 주소로 바꿉니다.
2. **2024 국방백서:** 나오면 `mnd-whitepaper-2024` 출처와 2024년 레코드를 추가합니다(2022 레코드는 지우지 않음).
3. **남한 2025 실질 성장률:** 한국은행 국민계정 발표로 `real-gdp-growth-2025.south`를 채웁니다.
4. **새 지표:** 국가데이터처 「북한의 주요통계지표」의 곡물·쌀 생산량, 화학비료, 원목 생산량 등(발전·광물·철도·항만·선박·수출입은 0.2.0에 들어감).
4-1. **국방 보강:** 국방백서 원문 PDF로 전차·장갑차·병력 구성 같은 총량 지표를 출처와 함께 추가(위치·부대 배치는 넣지 않음).
5. **World Bank 지표 추가:** `data/worldbank-indicators.json`에 코드만 넣으면 수집기가 받아 옵니다.
6. **시각화:** 시계열이 두 해 이상인 지표에 작은 꺾은선 그래프(외부 라이브러리 없이 SVG).

## 5. 하지 말 것

- `FORBIDDEN_KEYS`를 줄이거나 검증을 우회하는 변경
- 출처 없이 "알려진 값"을 넣기, 기억에 의존해 수치를 적기
- 비공개·유출 자료, 로그인 뒤 자료, 재배포 금지 자료 사용
- 특정 시설·부대의 위치, 개인 정보, 개인을 찾는 기능
- 시험을 끄거나 건너뛰어 CI를 통과시키기

## 6. 네트워크가 막힌 환경

`scripts/fetch-worldbank.mjs`는 `api.worldbank.org`에 접속합니다. 접속이 막혀 있으면 로컬에서 돌리지 말고
GitHub Actions의 "공개 자료 새로 받기 (World Bank, CelesTrak)" 워크플로를 수동 실행(workflow_dispatch)하면 `bot/worldbank-refresh` 브랜치에 결과가 올라옵니다.
`celestrak.org`, `gibs.earthdata.nasa.gov`도 같은 식으로 Actions 에서 확인합니다.
시험은 `test/fixtures/`의 가짜 응답으로 돌아가므로 네트워크가 없어도 통과합니다.

## 7. 커밋·PR

- 커밋 메시지: `data: …`, `feat: …`, `fix: …`, `docs: …`, `test: …`
- 데이터 PR 본문에는 바꾼 값마다 출처 주소와 확인 방법(원문/보도)을 적습니다.
