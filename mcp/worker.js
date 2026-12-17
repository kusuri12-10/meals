import { getMeals, getTimetable } from './school-data.js'
import { handleDiscord, sendAlerts } from './discord.js'
import { handleTimetable } from './timetable-api.js'
import { createMcpHandler } from 'agents/mcp/server'
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

function createServer(env) {
  const server = new McpServer({ name: 'meals', version: '1.0.0' })

  server.registerTool('get_meals', {
    description: '대덕소프트웨어마이스터고등학교의 날짜별 조식, 중식, 석식 메뉴를 조회합니다.',
    inputSchema: { date: z.string().describe('조회할 날짜 (YYYY-MM-DD)') },
  }, async ({ date }) => {
    return getMeals(date)
  })

  server.registerTool('get_timetable', {
    description: '대덕소프트웨어마이스터고등학교의 날짜·학년·반별 시간표를 조회합니다.',
    inputSchema: {
      date: z.string().describe('조회할 날짜 (YYYY-MM-DD)'),
      grade: z.number().int().min(1).max(3).describe('학년 (1~3)'),
      className: z.number().int().min(1).max(20).describe('반 번호'),
    },
  }, async ({ date, grade, className }) => {
    return getTimetable(env, { date, grade, className })
  })

  return server
}

export default {
  async scheduled(controller, env) {
    await sendAlerts(controller, env)
  },
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname === '/api/timetable') return handleTimetable(request, env)
    if (new URL(request.url).pathname === '/discord') return handleDiscord(request, env, ctx)
    if (new URL(request.url).pathname !== '/mcp') return new Response('Not found', { status: 404 })
    return createMcpHandler(() => createServer(env))(request, env, ctx)
  },
}
