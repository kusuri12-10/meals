import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handleTimetable } from './timetable-api.js'

const request = query => new Request(`https://test/api/timetable?${query}`)
const query = 'date=2026-12-17&grade=1&className=2'

test('웹 시간표는 캐시된 데이터를 반환하고 HTTP 캐시를 허용', async () => {
  const data = { date: '2026-12-17', grade: 1, class: 2, timetable: [{ period: 1, subject: '국어' }] }
  const response = await handleTimetable(request(query), {
    NEIS_API_KEY: 'test', TIMETABLE_CACHE: { async get(key) {
      assert.equal(key, 'timetable:2026-12-17:1:2')
      return JSON.stringify(data)
    } },
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), data)
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*')
  assert.match(response.headers.get('Cache-Control'), /public, max-age=300/)
})

test('잘못된 날짜와 학급은 조회 전 거부하고 캐시하지 않음', async () => {
  for (const value of ['date=2026-02-30&grade=1&className=1', 'date=2026-12-17&grade=1&className=5']) {
    const response = await handleTimetable(request(value), {})
    assert.equal(response.status, 400)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
  }
})

test('빈 시간표는 HTTP 캐시하지 않음', async () => {
  const response = await handleTimetable(request(query), {
    NEIS_API_KEY: 'test', TIMETABLE_CACHE: { async get() { return JSON.stringify({ timetable: [] }) } },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
})
