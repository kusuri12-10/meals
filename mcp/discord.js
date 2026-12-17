import { getMeals, getTimetable } from './school-data.js'

const API = 'https://discord.com/api/v10'
const meals = ['조식', '중식', '석식']
const choice = value => ({ name: value, value })
const dateOption = { type: 3, name: '날짜', description: 'YYYY-MM-DD (생략하면 KST 오늘)' }
export const commands = [
  { name: '급식', description: '대덕소마고 급식 조회', integration_types: [0, 1], contexts: [0, 1, 2], options: [
    { type: 3, name: '식사', description: '생략하면 현재 KST 시간에 따라 선택', choices: meals.map(choice) },
    { ...dateOption, description: 'YYYY-MM-DD, 오늘, 내일 (생략하면 KST 오늘)' },
  ] },
  { name: '시간표', description: '대덕소마고 시간표 조회', integration_types: [0, 1], contexts: [0, 1, 2], options: [
    { type: 3, name: '학년반', description: '학년-반', required: true,
      choices: Array.from({ length: 12 }, (_, i) => choice(`${Math.floor(i / 4) + 1}-${i % 4 + 1}`)) }, dateOption,
  ] },
  { name: '알림', description: '서버 급식 알림 설정', integration_types: [0], contexts: [0], default_member_permissions: '32', options: [
    { type: 1, name: '설정', description: '매일 11:30 중식, 16:30 석식 알림', options: [
      { type: 7, name: '채널', description: '알림을 보낼 텍스트 채널', required: true, channel_types: [0] },
    ] },
    { type: 1, name: '해제', description: '알림 해제' },
    { type: 1, name: '상태', description: '현재 알림 채널 확인' },
  ] },
]

export function kstNow(now = Date.now()) {
  const iso = new Date(now + 9 * 60 * 60 * 1000).toISOString()
  const minute = Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16))
  return { date: iso.slice(0, 10), meal: minute < 510 ? '조식' : minute < 810 ? '중식' : minute < 1120 ? '석식' : '조식' }
}

async function discord(path, env, method = 'GET', body) {
  const response = await fetch(`${API}${path}`, {
    method, headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`Discord API 오류 (${response.status})`)
  return response.status === 204 ? null : response.json()
}

async function mealMessage(date, type) {
  const result = await getMeals(date)
  const text = result.content[0].text
  if (!text.startsWith('{')) return null
  const meal = JSON.parse(text).meals.find(meal => meal.type === type)
  if (!meal) return null
  return { content: '', embeds: [{
    title: `🍽️ ${date} ${type}`,
    description: meal.menu.join('\n').slice(0, 4096),
    color: 0x0BC2F5,
    footer: { text: `🔥 ${meal.calories} kcal` },
  }] }
}

export async function runCommand(interaction, env) {
  const options = Object.fromEntries((interaction.data.options ?? []).map(option => [option.name, option.value]))
  const timestamp = Date.now()
  const now = kstNow(timestamp)
  let date = options.날짜 ?? now.date
  if (interaction.data.name === '급식') {
    if (date === '오늘') date = now.date
    if (date === '내일') date = kstNow(timestamp + 24 * 60 * 60 * 1000).date
    const type = options.식사 ?? now.meal
    if (!meals.includes(type)) throw new Error('식사 선택이 올바르지 않습니다.')
    return await mealMessage(date, type) ?? `${date} ${type} 급식이 없습니다.`
  }
  if (interaction.data.name === '시간표') {
    if (!/^[1-3]-[1-4]$/.test(options.학년반)) throw new Error('학년반 선택이 올바르지 않습니다.')
    const [grade, className] = options.학년반.split('-').map(Number)
    const result = JSON.parse((await getTimetable(env, { date, grade, className })).content[0].text)
    return { content: '', embeds: [{
      title: `📚 ${date} ${options.학년반} 시간표`,
      description: (result.timetable.map(row => `${row.period}교시: ${row.subject}`).join('\n') || '시간표가 없습니다.').slice(0, 4096),
      color: 0x0BC2F5,
    }] }
  }
  if (interaction.data.name !== '알림') throw new Error('지원하지 않는 명령어입니다.')
  if (!interaction.guild_id || !(BigInt(interaction.member?.permissions ?? 0) & (32n | 8n))) {
    throw new Error('서버 관리 권한이 필요합니다.')
  }
  const sub = interaction.data.options?.[0]
  if (sub?.name === '설정') {
    const channelId = sub.options?.find(option => option.name === '채널')?.value
    if (!/^\d+$/.test(channelId)) throw new Error('채널을 선택해주세요.')
    const channel = await discord(`/channels/${channelId}`, env)
    if (channel.guild_id !== interaction.guild_id || channel.type !== 0) throw new Error('이 서버의 텍스트 채널을 선택해주세요.')
    // Sending a confirmation also verifies the bot's effective channel permissions.
    await discord(`/channels/${channelId}/messages`, env, 'POST', {
      content: '급식 알림 채널로 설정합니다. 매일 KST 11:30 중식 · 16:30 석식 (급식이 있을 때만)', allowed_mentions: { parse: [] },
    })
    await env.DISCORD_DB.prepare('INSERT INTO channels (guild_id, channel_id) VALUES (?, ?) ON CONFLICT(guild_id) DO UPDATE SET channel_id = excluded.channel_id')
      .bind(interaction.guild_id, channelId).run()
    return `알림 채널을 <#${channelId}>로 설정했습니다.`
  }
  if (sub?.name === '해제') {
    await env.DISCORD_DB.prepare('DELETE FROM channels WHERE guild_id = ?').bind(interaction.guild_id).run()
    return '급식 알림을 해제했습니다.'
  }
  if (sub?.name !== '상태') throw new Error('지원하지 않는 알림 명령어입니다.')
  const row = await env.DISCORD_DB.prepare('SELECT channel_id FROM channels WHERE guild_id = ?').bind(interaction.guild_id).first()
  return row ? `알림 채널: <#${row.channel_id}>\nKST 11:30 중식 · 16:30 석식` : '알림 채널이 설정되지 않았습니다.'
}

export async function handleDiscord(request, env, ctx) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const body = await request.text()
  const signature = request.headers.get('X-Signature-Ed25519') ?? ''
  const timestamp = request.headers.get('X-Signature-Timestamp') ?? ''
  const hex = value => Uint8Array.from(value.match(/../g) ?? [], byte => parseInt(byte, 16))
  try {
    if (!/^[a-f\d]{128}$/i.test(signature) || !/^[a-f\d]{64}$/i.test(env.DISCORD_PUBLIC_KEY ?? '') || !/^\d+$/.test(timestamp)) throw new Error('Invalid signature')
    const key = await crypto.subtle.importKey('raw', hex(env.DISCORD_PUBLIC_KEY), 'Ed25519', false, ['verify'])
    if (!await crypto.subtle.verify('Ed25519', key, hex(signature), new TextEncoder().encode(timestamp + body))) throw new Error('Invalid signature')
  } catch {
    return new Response('Invalid signature', { status: 401 })
  }
  let interaction
  try { interaction = JSON.parse(body) } catch { return new Response('Invalid JSON', { status: 400 }) }
  if (interaction.type === 1) return Response.json({ type: 1 })
  if (interaction.type !== 2) return new Response('Unsupported interaction', { status: 400 })
  ctx.waitUntil((async () => {
    let content
    try { content = await runCommand(interaction, env) } catch (error) {
      console.error('Discord command failed:', error.message)
      content = `처리에 실패했습니다: ${error.message}`
    }
    await discord(`/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`, env, 'PATCH', {
      ...(typeof content === 'string' ? { content: content.slice(0, 2000), embeds: [] } : content),
      allowed_mentions: { parse: [] },
    })
  })())
  return Response.json({ type: 5, data: interaction.data.name === '알림' ? { flags: 64 } : {} })
}

export async function sendAlerts(controller, env) {
  const { date } = kstNow(controller.scheduledTime)
  const type = controller.cron === '30 2 * * *' ? '중식' : controller.cron === '30 7 * * *' ? '석식' : null
  if (!type) return
  const content = await mealMessage(date, type)
  if (!content) return
  const { results } = await env.DISCORD_DB.prepare('SELECT guild_id, channel_id FROM channels').all()
  for (const row of results) {
    const key = `${date}:${type}:${row.guild_id}`
    const claim = await env.DISCORD_DB.prepare('INSERT OR IGNORE INTO deliveries (id) VALUES (?)').bind(key).run()
    if (!claim.meta.changes) continue
    try {
      await discord(`/channels/${row.channel_id}/messages`, env, 'POST', { ...content, allowed_mentions: { parse: [] } })
    } catch (error) {
      // shortcut: uncertain network outcomes keep the claim to avoid duplicate messages; inspect Worker logs for missed alerts.
      console.error(`급식 알림 실패 (${row.guild_id}):`, error.message)
    }
  }
  await env.DISCORD_DB.prepare("DELETE FROM deliveries WHERE substr(id, 1, 10) < ?").bind(new Date(controller.scheduledTime - 30 * 86400000).toISOString().slice(0, 10)).run()
}
