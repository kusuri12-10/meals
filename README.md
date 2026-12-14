# meals

대덕소프트웨어마이스터고등학교의 급식과 시간표를 조회하는 서비스입니다.

[급식 웹사이트](https://meals-info.vercel.app/) · [Discord 서버에 추가](https://discord.com/oauth2/authorize?client_id=1579407574820847728&integration_type=0&scope=bot%20applications.commands&permissions=19456) · [개인 앱으로 추가](https://discord.com/oauth2/authorize?client_id=1579407574820847728&integration_type=1&scope=applications.commands)

초대 링크에서 서버 또는 개인 계정을 선택해 추가한 뒤 `/급식`을 입력하세요. 서버 알림을 받으려면 서버에 추가해야 합니다.

## 명령어

- `/급식 [식사] [날짜]`: 조식·중식·석식 조회
- 급식 날짜에는 `오늘`, `내일`도 입력할 수 있습니다. 예: `/급식 식사:중식 날짜:내일`
- `/시간표 학년반 [날짜]`: 1-1부터 3-4까지 시간표 조회

날짜는 `YYYY-MM-DD` 형식이며 생략하면 오늘입니다. 식사를 생략하면 한국 시간 기준 08:30 전 조식, 13:30 전 중식, 18:40 전 석식, 이후에는 오늘 조식을 보여줍니다. 이 기준은 식사 시작 시간이 아닙니다.

## 급식 알림

서버 관리 권한이 있는 사람이 `/알림 설정 채널`로 알림 받을 채널을 지정합니다. `/알림 상태`로 확인하고 `/알림 해제`로 끌 수 있습니다.

- 중식: 매일 **11:30**
- 석식: 매일 **16:30**

모든 시간은 한국 시간입니다. 주말에도 동일하며 급식이 없으면 보내지 않습니다. 개인 앱은 조회 명령어만 지원하고 DM 알림은 보내지 않습니다.

## MCP 연결

MCP를 지원하는 앱에 `https://meals-mcp.kusuri12.workers.dev/mcp`를 등록하면 급식과 시간표를 조회할 수 있습니다.

[피드백 보내기](https://forms.gle/1KSBfJhxXfpVJZa96)
