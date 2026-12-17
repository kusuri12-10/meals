import { getTimetable } from './school-data.js'

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store',
}

export async function handleTimetable(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'GET') return Response.json({ error: '허용되지 않는 요청입니다.' }, { status: 405, headers })
  const params = new URL(request.url).searchParams
  const date = params.get('date')
  const grade = Number(params.get('grade'))
  const className = Number(params.get('className'))
  if (!Number.isInteger(grade) || grade < 1 || grade > 3 || !Number.isInteger(className) || className < 1 || className > 4 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) ||
      new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    return Response.json({ error: '날짜 또는 학급이 올바르지 않습니다.' }, { status: 400, headers })
  }
  try {
    const result = await getTimetable(env, { date, grade, className })
    const data = JSON.parse(result.content[0].text)
    return Response.json(data, { headers: {
      ...headers,
      'Cache-Control': data.timetable.length ? 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600' : 'no-store',
    } })
  } catch (error) {
    console.error('웹 시간표 조회 실패:', error.message)
    return Response.json({ error: '시간표를 불러오지 못했습니다.' }, { status: 502, headers })
  }
}
