import { commands } from './discord.js'

const { DISCORD_APPLICATION_ID, DISCORD_BOT_TOKEN } = process.env
if (!/^\d+$/.test(DISCORD_APPLICATION_ID ?? '') || !DISCORD_BOT_TOKEN) {
  throw new Error('DISCORD_APPLICATION_ID와 DISCORD_BOT_TOKEN을 설정해주세요.')
}
const response = await fetch(`https://discord.com/api/v10/applications/${DISCORD_APPLICATION_ID}/commands`, {
  method: 'PUT',
  headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(commands),
})
if (!response.ok) throw new Error(`명령어 등록 실패 (${response.status})`)
console.log('급식·시간표·알림 글로벌 명령어 등록 완료')
