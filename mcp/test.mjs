import assert from 'node:assert/strict'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

const client = new Client({ name: 'meals-test', version: '1.0.0' })
await client.connect(new StreamableHTTPClientTransport(new URL(process.env.MCP_URL ?? 'http://127.0.0.1:8787/mcp')))

try {
  const tools = await client.listTools()
  assert(tools.tools.some(tool => tool.name === 'get_meals'))

  const found = await client.callTool({ name: 'get_meals', arguments: { date: '2026-09-01' } })
  const data = JSON.parse(found.content[0].text)
  assert.deepEqual(data.meals.map(meal => meal.type), ['조식', '중식', '석식'])
  assert(data.meals[0].menu.includes('흑미밥'))

  const missing = await client.callTool({ name: 'get_meals', arguments: { date: '2099-01-01' } })
  assert.match(missing.content[0].text, /급식 데이터가 없습니다/)

  const invalid = await client.callTool({ name: 'get_meals', arguments: { date: '2026-02-30' } })
  assert.equal(invalid.isError, true)

  const timetableArgs = { date: '2026-10-26', grade: 2, className: 4 }
  const timetable = await client.callTool({ name: 'get_timetable', arguments: timetableArgs })
  const timetableData = JSON.parse(timetable.content[0].text)
  assert.equal(timetableData.timetable[0].period, 1)
  assert(timetableData.timetable.length >= 5)
  const cachedTimetable = await client.callTool({ name: 'get_timetable', arguments: timetableArgs })
  assert.deepEqual(cachedTimetable, timetable)
  console.log('MCP 급식·시간표 조회 확인 완료')
} finally {
  await client.close()
}
