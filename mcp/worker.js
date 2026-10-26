import { createMcpHandler } from 'agents/mcp/server'
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

const CACHE_TTL = 7 * 24 * 60 * 60

function validateDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) ||
      new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
    throw new Error('날짜는 유효한 YYYY-MM-DD 형식이어야 합니다.')
  }
}

function createServer(env) {
  const server = new McpServer({ name: 'meals', version: '1.0.0' })

  server.registerTool('get_meals', {
    description: '대덕소프트웨어마이스터고등학교의 날짜별 조식, 중식, 석식 메뉴를 조회합니다.',
    inputSchema: { date: z.string().describe('조회할 날짜 (YYYY-MM-DD)') },
  }, async ({ date }) => {
    validateDate(date)

    const response = await fetch(`https://meals-info.vercel.app/meal/${date.slice(0, 7)}.json`)
    if (response.status === 404) {
      return { content: [{ type: 'text', text: `${date.slice(0, 7)} 급식 데이터가 없습니다.` }] }
    }
    if (!response.ok) throw new Error(`급식 데이터를 읽지 못했습니다: ${response.status}`)

    const data = await response.json()
    const rows = data?.mealServiceDietInfo?.[1]?.row ?? []
    const meals = rows.filter(row => row.MLSV_YMD === date.replaceAll('-', '')).map(row => ({
      type: row.MMEAL_SC_NM,
      menu: row.DDISH_NM.split('<br/>').map(item => item.replace(/\([0-9.]+\)/g, '').trim()).filter(Boolean),
      calories: Math.round(parseFloat(row.CAL_INFO.replace(/[^0-9.]/g, ''))),
    }))
    return { content: [{ type: 'text', text: JSON.stringify({ date, meals }) }] }
  })

  server.registerTool('get_timetable', {
    description: '대덕소프트웨어마이스터고등학교의 날짜·학년·반별 시간표를 조회합니다.',
    inputSchema: {
      date: z.string().describe('조회할 날짜 (YYYY-MM-DD)'),
      grade: z.number().int().min(1).max(3).describe('학년 (1~3)'),
      className: z.number().int().min(1).max(20).describe('반 번호'),
    },
  }, async ({ date, grade, className }) => {
    validateDate(date)
    if (!env.NEIS_API_KEY) throw new Error('NEIS_API_KEY가 설정되지 않았습니다.')
    const key = `timetable:${date}:${grade}:${className}`
    let cached
    try {
      cached = await env.TIMETABLE_CACHE.get(key)
    } catch (error) {
      console.error('시간표 캐시 조회 실패:', error)
    }
    if (cached) return { content: [{ type: 'text', text: cached }] }

    const params = new URLSearchParams({
      KEY: env.NEIS_API_KEY,
      Type: 'json',
      pSize: '100',
      ATPT_OFCDC_SC_CODE: 'G10',
      SD_SCHUL_CODE: '7430310',
      GRADE: String(grade),
      CLASS_NM: String(className),
      ALL_TI_YMD: date.replaceAll('-', ''),
    })
    const response = await fetch(`https://open.neis.go.kr/hub/hisTimetable?${params}`)
    if (!response.ok) throw new Error(`나이스 시간표 조회에 실패했습니다: ${response.status}`)

    const data = await response.json()
    if (data.RESULT?.CODE && data.RESULT.CODE !== 'INFO-200') {
      throw new Error(`나이스 시간표 오류: ${data.RESULT.CODE}`)
    }
    const status = data.hisTimetable?.[0]?.head?.[1]?.RESULT?.CODE
    if (status && status !== 'INFO-000') throw new Error(`나이스 시간표 오류: ${status}`)
    const rows = data.hisTimetable?.[1]?.row ?? []
    const timetable = rows.map(row => ({ period: Number(row.PERIO), subject: row.ITRT_CNTNT }))
      .sort((a, b) => a.period - b.period)
    const result = JSON.stringify({ date, grade, class: className, timetable })
    if (rows.length) {
      try {
        await env.TIMETABLE_CACHE.put(key, result, { expirationTtl: CACHE_TTL })
      } catch (error) {
        console.error('시간표 캐시 저장 실패:', error)
      }
    }
    return { content: [{ type: 'text', text: result }] }
  })

  return server
}

export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname !== '/mcp') return new Response('Not found', { status: 404 })
    return createMcpHandler(() => createServer(env))(request, env, ctx)
  },
}
