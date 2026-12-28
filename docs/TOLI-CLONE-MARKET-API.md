# 톨이 팀 복제 서버 — 시세 API 및 환경변수 안내

적용 범위: Railway `toli-team-clone-02` / GitHub `toli-team-clone-02-20261228` **전용**.
원본 `hfm-cfd.co.kr` 서버에는 적용하지 마세요.

## CFD 거래 종목
- 코인(복구): BTCUSDT, ETHUSDT, SOLUSDT, XRPUSDT, BNBUSDT, DOGEUSDT
- 금: XAUUSD (GOLD)
- NASDAQ (NQ): 신규 거래 비활성화, 종목 선택 UI에서 제거

## API 1 — 코인: Binance 공개 Spot 시장 데이터 (필수, 별도 키 불필요)
공식 가이드: https://github.com/binance/binance-spot-api-docs/blob/master/faqs/market_data_only.md
기본 주소: https://data-api.binance.vision
사용 경로:
- `/api/v3/ticker/24hr`: 현재가·24시간 변동률 (서버 `/api/crypto/markets`)
- `/api/v3/ticker/price?symbol=BTCUSDT`: CFD 주문 진입 기준가
- `/api/v3/klines?symbol=BTCUSDT&interval=1m`: 과거 차트와 회차별 캔들
- `/api/v3/aggTrades?symbol=BTCUSDT&endTime=...`: 종료 시각 기준 거래가 검증/정산

**BINANCE_API_KEY 필요 없음.** 해당 도메인에서 공개 조회만 수행하며 외부 실주문 API는 사용하지 않습니다.
각 API 실패 시 가짜 시세로 대체하지 않고 주문 차단/정산 재시도 정책을 유지하세요.

## API 2 — GOLD: Twelve Data (GOLD 거래 사용 시 필수)
사이트: https://twelvedata.com/commodities
공식 API: https://api.twelvedata.com
Railway 웹서비스(toli-web)에 환경변수 `TWELVE_DATA_API_KEY` 설정.
현재 소스 `src/lib/metal-feed.ts`는 이 키로 금 시세와 캔들을 가져옵니다.
골드 거래 활성화를 원하면 `KM_METALS_TRADING_ENABLED=true`도 필요합니다.
요금제와 데이터 사용권(XAU/USD 실시간 제공, 히스토리와 API 호출량)을 확인하세요.

## Railway 환경변수
공통: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `NODE_ENV=production`.
- 웹(toli-web): `KM_SERVICE_MODE=web`, `KM_NASDAQ_CFD_TRADING_ENABLED=false`, `MASSIVE_FUTURES_PAID=false`
- 관리자(toli-admin): `KM_SERVICE_MODE=admin`, `KM_NASDAQ_CFD_TRADING_ENABLED=false`, `MASSIVE_FUTURES_PAID=false`
- 이전 환경의 API 토큰, 인증 비밀번호, 텔레그램 봇 비밀키는 *값을 복사하지 않음*.
- API 키와 관리 비밀번호를 GitHub에 커밋하거나 채팅에 보내지 말고 Railway Variables에서 직접 등록.
- 정산 워커: 필요 시 `KM_CFD_SETTLEMENT_WORKER_ENABLED=true` 및 강력한 `CRON_SECRET`을 웹서비스에 설정한 후 테스트. 설정되지 않은 상태에서는 자동 정산 주기를 보장할 수 없음.

## 검증 항목
- `/api/crypto/markets`: 6종목 가격 및 변동률
- `/api/crypto/candles?symbol=ETHUSDT&interval=1m`: ETH 차트
- `/cfd`: 6개 코인 + GOLD 표시, NASDAQ 미표시
- `/api/cfd/round-results?symbol=SOLUSDT&duration=3`: SOL 회차 결과
- 실제 주문 및 자동 정산은 별도 검증 필요 (기존 DB 데이터 복사 없음).


## 2026-12-28 운영 보완 및 남은 외부 연동
- 독립 Railway 관리자 서비스에 `KM_ADMIN_INITIAL_PASSWORD` 설정. 최초 `admin` 로그인 시 관리자 계정이 생성됩니다. 공개 문서나 Git에 비밀번호를 적지 마세요.
- `KM_CFD_SETTLEMENT_WORKER_ENABLED=true` 및 `CRON_SECRET` 적용, 4초 주기 워커 실행을 로그로 확인.
- IP 차단 테이블은 웹/관리자 시작 과정에서 새 DB에 자동 생성됨. 원본 DB 데이터는 복사하지 않음.
- 가입 추천 링크와 파트너 로그인 리다이렉트는 신규 복제 사이트 주소를 사용.
- 텔레그램은 새 봇을 별도로 만들거나 사용할 봇을 명시적으로 확인해야 합니다. 관리자 서비스에 `HFM_TELEGRAM_BOT_TOKEN`, `HFM_TELEGRAM_WEBHOOK_SECRET`, `HFM_TELEGRAM_BOT_USERNAME`을 함께 설정해야 웹훅이 연결됩니다. **원본 운영 봇의 토큰을 복사하지 마세요:** Telegram 봇당 webhook URL은 하나이므로 원본 알림이 중단될 수 있습니다.
- 국내주식 등락 순위 API는 일별 종가 스냅샷이며 실시간 순위가 아닙니다. `asOf`, `stale`, `latestSnapshotAgeDays` 필드를 확인하세요. 실시간 KIS 순위는 KIS 앱 키/시크릿과 사용권이 있어야 합니다.
- `KIS_APP_KEY`, `KIS_APP_SECRET`, `KM_STOCK_QUOTE_PROVIDER=KIS`는 계약 및 키가 준비된 경우에만 등록하세요.
- 실제 회원 가입·매매·정산·입출금 알림의 계정 기반 검증은 별도의 테스트 계정, 인증, 모의 잔고 및 이벤트가 필요합니다. 운영 자산을 임의로 만들거나 외부 주문을 발생시키지 마세요.
