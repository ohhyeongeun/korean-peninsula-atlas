# 한반도 국가정보 아틀라스 (Korean Peninsula Atlas)

남북한의 **국가 단위 공개 통계**를 한곳에 모아, 값마다 **출처와 기준 연도**를 붙여 나란히 비교하는 오픈소스 OSINT 도구입니다.
외부 패키지 없이 Node.js 하나로 돌아가고, 데모 페이지는 파일 하나(`docs/index.html`)로 열립니다.

> 북한 수치는 대부분 한국은행·국가데이터처·UN 등의 **추정치**입니다. 카드마다 "북 추정치" 표시가 붙습니다.

## 무엇을 하나요

- **비교:** 인구·출산율·기대수명, 국민총소득·성장률·산업 구조, 수출입, 에너지·자원(발전설비·발전량·석탄·철광석·조강·시멘트), 물류(철도·항만·선박), 통신(이동전화 가입), 우주(궤도 위 위성 수), 외교(수교국·국제기구), 국토 면적·산림, 국방(집계) 지표를 남북으로 나란히 보여 줍니다.
- **한반도 위성지도:** NASA GIBS가 공개한 위성 영상(날짜별 실제 색, 구름 없는 합성, 밤의 불빛)을 끌어서 옮기고 확대해 볼 수 있습니다. 영상 위에 남한·북한 지표 패널(요약 또는 분류별 최신값과 기준 연도)과 국경·해안선, 지명을 겹쳐 볼 수 있습니다. 시설·부대·사람 표식은 얹지 않습니다.
- **출처 추적:** 모든 값은 `data/sources.json`의 출처 하나를 가리킵니다. 원문과 아직 대조하지 않은 출처는 "원문 대조 전"으로 표시하고, 확인에 쓴 보도 주소를 남깁니다.
- **올바른 비교 방식:** 일반 지표는 배율(남한이 북한의 N배), `%` 지표는 차이(%p)로 비교합니다. 남북 기준 연도나 정의가 다르면 그렇게 표시합니다.
- **자동 수집:** `scripts/fetch-worldbank.mjs`가 World Bank API에서 남북 지표를, `scripts/fetch-celestrak.mjs`가 CelesTrak 목록에서 남북 소유 궤도 물체 수를 받아 옵니다(GitHub Actions에서 매달 실행). 우주 자료는 개수만 남기고 개별 위성 목록은 저장하지 않습니다.
- **내보내기:** CLI와 데모 페이지에서 CSV로 내려받을 수 있습니다.

## 바로 써 보기

```bash
node cli.mjs validate          # 데이터 검증
node cli.mjs list              # 지표마다 최신값 비교
node cli.mjs list 에너지       # 분류별 (인구·사회, 경제, 대외무역, 에너지·자원, 물류·교통, 통신, 우주, 외교·국제, 국토·환경, 국방(집계))
node cli.mjs series gni-per-capita
node cli.mjs csv > atlas.csv
node build.mjs                 # docs/index.html 다시 만들기
npm test                       # 자동 시험 (node --test)
```

데모는 `docs/index.html`을 브라우저로 열면 됩니다. 위성지도는 인터넷에서 NASA 영상을 불러오므로, 바깥 이미지를 막는 미리보기 화면(Claude 안 미리보기 등)에서는 안내 문구만 보이고 GitHub Pages나 내려받은 파일에서는 보입니다. GitHub Pages를 켤 때는 **Settings → Pages → Branch: main, 폴더: /docs**를 고르면 됩니다.

## 지금 들어 있는 자료

| 출처 | 발표 | 기준 | 상태 |
|---|---|---|---|
| 국가데이터처 「2025 북한의 주요통계지표」 | 2025-12-23 | 2024년 | 원문 확인 |
| 한국은행 「2025년 북한 경제성장률 추정 결과」 | 2026-07-31 | 2025년 | 보도로 확인, 원문 대조 전 |
| 국토교통부 지적통계 | 2026-03-30 | 2025년 말 | 보도로 확인, 원문 대조 전 |
| UNdata 북한 국가 개요 | 2024 | 항목별 | 원문 확인 |
| 국방부 「2022 국방백서」 | 2023-02-16 | 2022년 | 보도로 확인, 원문 대조 전 |
| World Bank WDI API | 자동 | 지표별 최신 | 자동 수집 |
| World Bank 이동전화 가입(100명당) | 2025 | 2022년 | 재배포본(FRED)으로 확인 |
| CelesTrak SATCAT Boxscore | 2026-12-19 | 2026-12-19 | 원문 확인, 매달 자동 갱신 |
| 국가데이터처 북한통계 석탄 매장량 분석 | 표기 없음 | 북한 발표(2002 무렵) | 원문 확인, 북한 자체 발표 값 |
| NASA GIBS 위성 영상 | 실시간 | 날짜별 | 공개 영상, 출처 표기 |

처음 기여하기 좋은 일: "원문 대조 전" 출처를 기관 원문(보도자료·PDF)과 맞춰 보고 `primaryChecked`를 `true`로 바꾸는 것입니다. 자세한 방법은 [AGENTS.md](AGENTS.md)에 있어요.

## 다루는 범위

국가 단위로 집계된 공개 통계만 다룹니다. 특정 개인을 추적하거나 개인정보를 모으는 기능, 특정 시설·부대의 위치·좌표는 넣지 않습니다. 검증 단계에서 좌표·개인정보 필드를 자동으로 막습니다. 자세한 내용은 [SCOPE.md](SCOPE.md)를 보세요.

## 구조

```text
data/indicators.json          남북 비교 레코드 (값마다 source, year)
data/sources.json             출처 목록 (발표 기관, 발표일, 원문 주소, 확인 상태)
data/worldbank-indicators.json  자동 수집할 World Bank 지표 목록
data/map.json                 위성지도 설정 (NASA GIBS 주소, 영상 종류, 보기 범위)
src/atlas.js                  검증·비교·필터·CSV 순수 로직 (브라우저·Node 공용)
cli.mjs                       명령줄 도구
build.mjs, web/template.html  데모 페이지 빌드 → docs/index.html
scripts/fetch-worldbank.mjs   World Bank API 수집기
scripts/fetch-celestrak.mjs   CelesTrak 궤도 물체 수 집계기 (개수만)
scripts/check-map-layers.mjs  위성 영상 layer id 확인 (CI)
test/                         node --test 자동 시험
.github/workflows/            CI, 매달 World Bank·CelesTrak 갱신
```

## AI 에이전트로 이어서 개발하기

Claude Code, Codex, Copilot 같은 에이전트에게 이 저장소를 열어 주고 [AGENTS.md](AGENTS.md)를 먼저 읽게 하면 됩니다. 규칙·작업 순서·완료 기준이 거기 다 있어요.

## 라이선스

코드는 [MIT](LICENSE)입니다. 수치는 각 출처 기관의 공개 자료이며, 재배포할 때는 출처를 함께 밝혀 주세요.
위성 영상은 NASA GIBS 공개 영상이며 화면에 NASA가 요청한 출처 문구를 표시합니다.
