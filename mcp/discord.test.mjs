import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commands, kstNow, runCommand, handleDiscord, sendAlerts } from './discord.js'

test('KST 식사 경계와 날짜 변경 (석식 이후에도 날짜는 오늘)', () => {
  for (const [time, meal] of [['08:29', '조식'], ['08:30', '중식'], ['13:29', '중식'], ['13:30', '석식'], ['18:39', '석식'], ['18:40', '조식']]) {
    assert.deepEqual(kstNow(Date.parse(`2026-12-07T${time}:00+09:00`)), { date: '2026-12-07', meal })
  }
  assert.equal(kstNow(Date.parse('2026-12-07T15:00:00Z')).date, '2026-12-08')
})

test('명령어 선택지와 설치 범위', () => {
  assert.equal(commands[1].options[0].choices.length, 12)
  assert.deepEqual(commands[0].integration_types, [0, 1])
  assert.deepEqual(commands[2].integration_types, [0])
})

test('급식 날짜의 오늘·내일을 KST로 처리하고 월말·연말을 넘김', async t => {
  const original = globalThis.fetch
  let timestamp
  t.mock.method(Date, 'now', () => timestamp)
  globalThis.fetch = async () => Response.json({ mealServiceDietInfo: [{}, { row: [] }] })
  try {
    for (const [time, today, tomorrow] of [
      ['2026-12-14T14:59:00Z', '2026-12-14', '2026-12-15'],
      ['2026-12-14T15:00:00Z', '2026-12-15', '2026-12-16'],
      ['2026-12-31T14:59:00Z', '2026-12-31', '2027-01-01'],
      ['2028-02-28T14:59:00Z', '2028-02-28', '2028-02-29'],
    ]) {
      timestamp = Date.parse(time)
      for (const [input, expected] of [['오늘', today], ['내일', tomorrow], [undefined, today], ['2026-01-01', '2026-01-01']]) {
        const options = [{ name: '식사', value: '중식' }]
        if (input !== undefined) options.push({ name: '날짜', value: input })
        assert.equal(await runCommand({ data: { name: '급식', options } }, {}), `${expected} 중식 급식이 없습니다.`)
      }
    }
    await assert.rejects(runCommand({ data: { name: '급식', options: [{ name: '날짜', value: '모레' }] } }, {}), /날짜/)
  } finally { globalThis.fetch = original }
})

test('잘못된 날짜·학년반 및 권한 없는 설정 거부', async () => {
  const call = (name, options) => runCommand({ data: { name, options } }, {})
  await assert.rejects(call('급식', [{ name: '날짜', value: '2026-02-30' }]), /날짜/)
  await assert.rejects(call('시간표', [{ name: '학년반', value: '3-5' }]), /학년반/)
  await assert.rejects(call('알림', [{ name: '설정' }]), /권한/)
})

test('Discord 서명 검증, PING 응답, 변조 차단', async () => {
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])
  const key = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('hex')
  const body = JSON.stringify({ type: 1 })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = Buffer.from(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(timestamp + body))).toString('hex')
  const make = text => new Request('https://test/discord', { method: 'POST', body: text, headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': signature } })
  assert.deepEqual(await (await handleDiscord(make(body), { DISCORD_PUBLIC_KEY: key }, {})).json(), { type: 1 })
  assert.equal((await handleDiscord(make(body + ' '), { DISCORD_PUBLIC_KEY: key }, {})).status, 401)
})

test('급식 명령어의 지연 응답에 카드 전달', async () => {
  const original = globalThis.fetch
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])
  const key = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('hex')
  const body = JSON.stringify({ type: 2, application_id: '1', token: 'test', data: { name: '급식', options: [
    { name: '날짜', value: '2026-12-07' }, { name: '식사', value: '석식' },
  ] } })
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = Buffer.from(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode(timestamp + body))).toString('hex')
  let pending
  let sent
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('vercel.app')) return Response.json({ mealServiceDietInfo: [{}, { row: [
      { MLSV_YMD: '20261207', MMEAL_SC_NM: '석식', DDISH_NM: '백미밥', CAL_INFO: '1029 kcal' },
    ] }] })
    sent = JSON.parse(init.body)
    return Response.json({ id: '2' })
  }
  try {
    const response = await handleDiscord(new Request('https://test/discord', { method: 'POST', body,
      headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': signature },
    }), { DISCORD_PUBLIC_KEY: key }, { waitUntil(task) { pending = task } })
    assert.equal((await response.json()).type, 5)
    await pending
    assert.equal(sent.content, '')
    assert.equal(sent.embeds[0].color, 0x0BC2F5)
    assert.equal(sent.embeds[0].description, '백미밥')
    assert.deepEqual(sent.allowed_mentions, { parse: [] })
  } finally { globalThis.fetch = original }
})

test('급식 조회·주말 알림·중복 방지·급식 없으면 미발송', async () => {
  const original = globalThis.fetch
  const sent = []
  const claims = new Set()
  let available = true
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('vercel.app')) return Response.json({ mealServiceDietInfo: [{}, { row: available ? [
      { MLSV_YMD: '20261206', MMEAL_SC_NM: '중식', DDISH_NM: '밥(1.2.)<br/>국', CAL_INFO: '700 kcal' },
    ] : [] }] })
    sent.push(JSON.parse(init.body))
    return Response.json({ id: '123' })
  }
  const env = { DISCORD_DB: { prepare(sql) {
    let args
    return { bind(...values) { args = values; return this },
      async all() { return { results: [{ guild_id: '1', channel_id: '2' }] } },
      async run() {
        if (!sql.startsWith('INSERT')) return {}
        const changes = claims.has(args[0]) ? 0 : 1
        claims.add(args[0])
        return { meta: { changes } }
      } }
  } } }
  try {
    const content = await runCommand({ data: { name: '급식', options: [{ name: '날짜', value: '2026-12-06' }, { name: '식사', value: '중식' }] } }, env)
    assert.deepEqual(content, { content: '', embeds: [{
      title: '🍽️ 2026-12-06 중식', description: '밥\n국', color: 0x0BC2F5,
      footer: { text: '🔥 700 kcal' },
    }] })
    const event = { cron: '30 2 * * *', scheduledTime: Date.parse('2026-12-06T02:30:00Z') }
    await sendAlerts(event, env)
    await sendAlerts(event, env)
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].embeds, content.embeds)
    assert.deepEqual(sent[0].allowed_mentions, { parse: [] })
    available = false
    assert.match(await runCommand({ data: { name: '급식', options: [{ name: '날짜', value: '2026-12-06' }, { name: '식사', value: '중식' }] } }, env), /급식이 없습니다/)
    await sendAlerts({ ...event, scheduledTime: Date.parse('2026-12-07T02:30:00Z') }, env)
    assert.equal(sent.length, 1)
  } finally { globalThis.fetch = original }
})

test('관리자 채널 설정·상태·해제 및 다른 서버 채널 차단', async () => {
  const original = globalThis.fetch
  let stored = null
  let guild = '1'
  const env = { DISCORD_DB: { prepare(sql) {
    let args
    return { bind(...values) { args = values; return this },
      async run() { stored = sql.startsWith('INSERT') ? { channel_id: args[1] } : null },
      async first() { return stored } }
  } } }
  globalThis.fetch = async (url, init) => Response.json(init.method === 'GET' ? { guild_id: guild, type: 0 } : { id: '3' })
  const call = name => runCommand({ guild_id: '1', member: { permissions: '32' }, data: {
    name: '알림', options: [{ name, options: [{ name: '채널', value: '2' }] }],
  } }, env)
  try {
    assert.match(await call('설정'), /<#2>/)
    assert.match(await call('상태'), /<#2>/)
    await call('해제')
    assert.match(await call('상태'), /설정되지/)
    guild = '9'
    await assert.rejects(call('설정'), /이 서버/)
    assert.equal(stored, null)
  } finally { globalThis.fetch = original }
})

test('시간표 조회는 학년반 전달 및 캐시 재사용', async () => {
  const original = globalThis.fetch
  let cached
  let calls = 0
  const env = { NEIS_API_KEY: 'test', TIMETABLE_CACHE: {
    async get() { return cached }, async put(key, value) { cached = value },
  } }
  globalThis.fetch = async url => {
    calls++
    assert.equal(new URL(url).searchParams.get('GRADE'), '3')
    assert.equal(new URL(url).searchParams.get('CLASS_NM'), '4')
    return Response.json({ hisTimetable: [{ head: [{}, { RESULT: { CODE: 'INFO-000' } }] }, { row: [
      { PERIO: '2', ITRT_CNTNT: '수학' }, { PERIO: '1', ITRT_CNTNT: '국어' },
    ] }] })
  }
  try {
    const interaction = { data: { name: '시간표', options: [{ name: '학년반', value: '3-4' }, { name: '날짜', value: '2026-12-07' }] } }
    assert.deepEqual(await runCommand(interaction, env), { content: '', embeds: [{
      title: '📚 2026-12-07 3-4 시간표', description: '1교시: 국어\n2교시: 수학', color: 0x0BC2F5,
    }] })
    await runCommand(interaction, env)
    assert.equal(calls, 1)
  } finally { globalThis.fetch = original }
})
