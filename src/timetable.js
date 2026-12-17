import { ICONS } from './icons.js'
import { toDateStr } from './helpers.js'

const API = 'https://meals-mcp.kusuri12.workers.dev/api/timetable'

export function initTimetable() {
  document.getElementById('ttPrev').innerHTML = ICONS.chevL
  document.getElementById('ttNext').innerHTML = ICONS.chevR
  const meals = document.getElementById('mealsPage')
  const page = document.getElementById('timetablePage')
  const classroom = document.getElementById('ttClass')
  classroom.innerHTML = Array.from({ length: 12 }, (_, i) => {
    const value = `${Math.floor(i / 4) + 1}-${i % 4 + 1}`
    return `<option value="${value}">${value}</option>`
  }).join('')
  const today = new Date()
  const monday = date => {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    result.setDate(result.getDate() - (result.getDay() + 6) % 7)
    return result
  }
  let start = monday(today)
  try {
    const saved = JSON.parse(localStorage.getItem('meals:timetable-class'))
    if (saved && /^[1-3]$/.test(saved.grade) && /^[1-4]$/.test(saved.classroom)) {
      classroom.value = `${saved.grade}-${saved.classroom}`
    }
  } catch { /* Use the first class when storage is unavailable. */ }
  let controller
  async function render() {
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    const days = Array.from({ length: 5 }, (_, i) => {
      const date = new Date(start)
      date.setDate(date.getDate() + i)
      return date
    })
    const label = date => `${date.getMonth() + 1}월 ${date.getDate()}일`
    document.getElementById('ttWeek').textContent = `${label(days[0])} ~ ${label(days[4])}`
    const active = date => date.toDateString() === today.toDateString() ? 'tt-current' : ''
    const table = document.getElementById('ttTable')
    const status = document.getElementById('ttStatus')
    status.textContent = ''
    table.setAttribute('aria-busy', 'true')
    table.innerHTML = `
      <thead><tr>${days.map((date, i) => `<th scope="col" class="${active(date)}"><span>${['월', '화', '수', '목', '금'][i]}(${date.getDate()})</span></th>`).join('')}</tr></thead>
      <tbody>${Array.from({ length: 7 }, () => `<tr>${days.map(date => `<td class="${active(date)}"></td>`).join('')}</tr>`).join('')}</tbody>`
    const [grade, className] = classroom.value.split('-')
    try {
      const results = await Promise.all(days.map(async date => {
        const params = new URLSearchParams({ date: toDateStr(date), grade, className })
        const response = await fetch(`${API}?${params}`, { signal })
        if (!response.ok) throw new Error('시간표 조회 실패')
        const data = await response.json()
        if (!Array.isArray(data.timetable)) throw new Error('시간표 응답 오류')
        return data.timetable
      }))
      if (signal.aborted) return
      const periods = Math.max(7, ...results.flat().map(row => Number.isInteger(row.period) && row.period <= 20 ? row.period : 0))
      const body = table.querySelector('tbody')
      body.replaceChildren()
      for (let period = 1; period <= periods; period++) {
        const tr = document.createElement('tr')
        days.forEach((date, day) => {
          const td = document.createElement('td')
          td.className = active(date)
          td.textContent = results[day].filter(row => row.period === period).map(row => row.subject).join(' / ')
          tr.appendChild(td)
        })
        body.appendChild(tr)
      }
      if (results.every(rows => rows.length === 0)) status.textContent = '등록된 시간표가 없습니다.'
    } catch (error) {
      if (!signal.aborted) status.textContent = '시간표를 불러오지 못했어요. 다시 시도해 주세요.'
    } finally {
      if (!signal.aborted) table.setAttribute('aria-busy', 'false')
    }
  }
  function route() {
    const timetable = location.hash === '#timetable'
    meals.hidden = timetable
    page.hidden = !timetable
    if (!timetable) controller?.abort()
    document.body.classList.toggle('view-timetable', timetable)
    for (const [id, selected] of [['mealsLink', !timetable], ['timetableLink', timetable]]) {
      const link = document.getElementById(id)
      if (selected) link.setAttribute('aria-current', 'page')
      else link.removeAttribute('aria-current')
    }
    document.getElementById('calendarPopup')?.remove()
    document.title = timetable ? 'meals | 시간표' : 'meals'
    if (timetable) render()
  }
  window.addEventListener('hashchange', route)
  classroom.addEventListener('change', () => {
    const [grade, classNumber] = classroom.value.split('-')
    try { localStorage.setItem('meals:timetable-class', JSON.stringify({ grade, classroom: classNumber })) } catch { /* Selection still works without storage. */ }
    render()
  })
  for (const [id, offset] of [['ttPrev', -7], ['ttNext', 7]]) document.getElementById(id).addEventListener('click', () => {
    start.setDate(start.getDate() + offset)
    render()
  })
  route()
}
