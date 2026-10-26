# meals

meals는 학교 급식 정보를 날짜별로 조회할 수 있는 Web App입니다.

## 기능

- 날짜 네비게이션으로 날짜별 조식·중식·석식 메뉴 확인
- 캘린더 팝업으로 날짜 직접 선택
- 라이트 / 다크 모드 전환

## 기술 스택

- Vanilla JS (ES Modules)
- Vite
- Vercel (배포)

> 기존에 netlify로 배포했었으나 현재는 vercel로 변경되었습니다.

## 로컬 실행

```bash
npm install
npm run dev
```

## 급식 데이터 수집

`main.py`는 매월 [나이스 교육정보 개방 포털 API](https://open.neis.go.kr)에서 급식 데이터를 받아 `meal/YYYY-MM.json` 형식의 json 파일로 저장합니다.

`.env` 파일에 아래 환경 변수를 설정한 뒤 실행합니다.

```
BASE_URL=https://open.neis.go.kr/hub/mealServiceDietInfo
API_KEY=
```

```bash
python main.py
```

실행 시 `last.txt`에 기록된 마지막 월을 기준으로 다음 달 데이터를 가져옵니다. `last.txt`가 없으면 현재 월을 기준으로 자동 복구합니다.

## 급식 MCP 서버

`mcp/`에는 Cloudflare Workers용 원격 MCP 서버가 있습니다. `get_meals` 도구는 배포된 웹사이트의 `/meal/YYYY-MM.json`에서 지정한 날짜(`YYYY-MM-DD`)의 급식을 조회합니다. `get_timetable` 도구는 나이스 API에서 날짜·학년·반별 시간표를 조회하고, 정상 결과를 Cloudflare KV에 7일간 저장합니다.

시간표 캐시는 `mcp/wrangler.jsonc`에 연결된 `TIMETABLE_CACHE` KV 네임스페이스를 사용합니다. 다른 Cloudflare 계정으로 옮길 때는 그 계정에서 `cd mcp && npx wrangler kv namespace create TIMETABLE_CACHE`로 새 네임스페이스를 만들고 `id`를 바꿔주세요. 나이스 API 키는 Worker secret `NEIS_API_KEY`로 등록합니다. 로컬 개발 시에는 Git에서 제외된 `mcp/.dev.vars`에 `NEIS_API_KEY=...`를 적습니다.

```bash
npm --prefix mcp ci
npm run mcp:dev
```

로컬 MCP 주소는 `http://127.0.0.1:8787/mcp`입니다. 개발 서버를 실행한 상태에서 다른 터미널에서 `npm --prefix mcp test`로 조회를 확인할 수 있습니다.

Cloudflare 계정 이메일을 인증하고 로그인한 뒤, `cd mcp && npx wrangler deploy --secrets-file .dev.vars`로 처음 배포합니다. 이후 코드만 바꿨을 때는 `npm run mcp:deploy`를 사용합니다. MCP 주소는 `https://meals-mcp.meals-mcp.workers.dev/mcp`입니다. 원격 조회는 PowerShell에서 `$env:MCP_URL='https://meals-mcp.meals-mcp.workers.dev/mcp'; npm --prefix mcp test`로 확인할 수 있습니다. 이 서버는 인증이 없는 읽기 전용 공개 서버입니다. 급식 JSON이 웹사이트에 배포되면 Worker를 다시 배포하지 않아도 다음 조회부터 반영됩니다.

## ~~discord 봇 초대 링크~~

[meals bot](https://discord.com/oauth2/authorize?client_id=1497072615712493589&permissions=19456&integration_type=0&scope=bot)

디스코드 서버에 해당 봇을 초대한 뒤, 급식 / meal / 밥 키워드가 포함된 이름으로 채널을 생성해주세요. 특정 시간마다 해당 채널로 알림이 발송됩니다.

알림 발송 시간은 다음과 같습니다:
- 오전 6시 11분
- 오전 11시 11분
- 오후 4시 11분
- 오후 11시 11분

알림 발송은 github actions의 작업 스케줄러인 cron을 이용하기 때문에 시간 오차가 발생할 수 있습니다.

> 현재 해당 봇은 github actions의 너무 큰 시간 오차 이슈로 인해 비활성화되었습니다.

## 서비스 피드백 남기기

[google form](https://forms.gle/1KSBfJhxXfpVJZa96)
