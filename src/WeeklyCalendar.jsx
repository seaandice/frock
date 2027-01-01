import {t,language} from './i18n.js'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icons'
import './WeeklyCalendar.css'

export const weeklyCalendarName = '每周日历.md'
const days = () => [t("周一", "Mon"), t("周二", "Tue"), t("周三", "Wed"), t("周四", "Thu"), t("周五", "Fri"), t("周六", "Sat"), t("周日", "Sun")]
const taskStart = '<!-- frock:weekly-tasks -->'
const taskEnd = '<!-- /frock:weekly-tasks -->'

function taskSection(text) {
  const start = [...text.matchAll(/^<!-- frock:weekly-tasks -->[ \t]*\r?$/gm)].at(-1)
  if (!start) return null
  const bodyStart = start.index + start[0].length
  const following = text.slice(bodyStart)
  const end = /^<!-- \/frock:weekly-tasks -->[ \t]*(?=\r?$)/m.exec(following)
  return end ? { start: start.index, end: bodyStart + end.index + end[0].length, body: following.slice(0, end.index) } : null
}

function readTasks(text) {
  const section = taskSection(text)
  const tasks = new Map()
  function add(date, title, done) {
    if (!title) return
    const entries = tasks.get(date) ?? []
    entries.push({ title, done })
    tasks.set(date, entries)
  }
  if (section) {
    let date = null
    for (const line of section.body.split(/\r?\n/)) {
      const heading = /^### (\d{4}-\d{2}-\d{2})\s*$/.exec(line)
      if (heading) date = heading[1]
      const item = /^- \[([ xX])\] (.+)$/.exec(line)
      if (item && date) add(date, item[2], item[1] !== ' ')
    }
  } else {
    // Carry forward notes entered in the original weekly Markdown tables.
    for (const line of text.split(/\r?\n/)) {
      const row = /^\|\s*周[一二三四五六日]\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|((?:\\.|[^|])*)\|((?:\\.|[^|])*)\|\s*$/.exec(line)
      if (!row) continue
      const [, date, plan, completed] = row
      const todo = plan.trim().replaceAll('\\|', '|')
      const done = completed.trim().replaceAll('\\|', '|')
      if (todo !== done) add(date, todo, false)
      add(date, done, true)
    }
  }
  return tasks
}

function writeTasks(text, tasks) {
  const section = taskSection(text)
  const blocks = [...tasks.keys()].sort().flatMap(date => {
    const entries = tasks.get(date)
    return entries.length ? [
      `### ${date}`, '', ...entries.map(task => `- [${task.done ? 'x' : ' '}] ${task.title}`), '',
    ] : []
  })
  const next = [taskStart, '', ...blocks, taskEnd].join('\n')
  return section ? text.slice(0, section.start) + next + text.slice(section.end) :
    text + (text.endsWith('\n') ? '\n' : '\n\n') + next + '\n'
}

function offsetDate(date, daysToAdd) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)
  next.setDate(next.getDate() + daysToAdd)
  return next
}

function mondayOf(date) {
  return offsetDate(date, -((date.getDay() + 6) % 7))
}

function dateKey(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

function dateLabel(date, withYear = false) {
  if (language() === 'en') return date.toLocaleDateString('en-US', {month:'short',day:'numeric',year:withYear?'numeric':undefined})
  return `${withYear ? `${date.getFullYear()}年` : ''}${date.getMonth() + 1}月${date.getDate()}日`
}

const eventHeight = 18

function arrangeTimedTasks(tasks, timelineHeight) {
  const positions = []
  let group = []
  let laneEnds = []
  function finishGroup() {
    for (const event of group) positions.push({ ...event, columns: laneEnds.length })
    group = []
    laneEnds = []
  }
  const timed = tasks.flatMap(task => {
    const [hour, minute] = task.time.split(':').map(Number)
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return []
    const start = hour * 60 + minute
    const offset = start * timelineHeight / 1440
    const above = offset + eventHeight > timelineHeight
    return [{ task, start, above, labelTop: above ? offset - eventHeight : offset }]
  }).sort((a, b) => a.labelTop - b.labelTop)
  for (const event of timed) {
    if (laneEnds.every(end => end <= event.labelTop)) finishGroup()
    let lane = laneEnds.findIndex(end => end <= event.labelTop)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = event.labelTop + eventHeight
    group.push({ ...event, lane })
  }
  finishGroup()
  return positions
}

export default function WeeklyCalendar({ text, onChange, readOnly, cardTasks, onOpenCard, navigationBlocked }) {
  const [monday, setMonday] = useState(() => mondayOf(new Date()))
  const [editing, setEditing] = useState(null)
  const [timelineHeight, setTimelineHeight] = useState(400)
  const scale = useRef(null)
  useLayoutEffect(() => {
    const element = scale.current
    const measure = () => setTimelineHeight(element.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const byDate = useMemo(() => readTasks(text), [text])
  const cardsByDate = useMemo(() => {
    const grouped = new Map()
    for (const task of cardTasks) {
      const entries = grouped.get(task.date) ?? []
      entries.push(task)
      grouped.set(task.date, entries)
    }
    for (const entries of grouped.values()) entries.sort((a, b) => a.time.localeCompare(b.time))
    return grouped
  }, [cardTasks])
  const today = dateKey(new Date())
  const sunday = offsetDate(monday, 6)
  const isCurrentWeek = dateKey(monday) <= today && today <= dateKey(sunday)

  function updateDay(date, tasks) {
    const next = new Map(byDate)
    if (tasks.length) next.set(date, tasks)
    else next.delete(date)
    onChange(writeTasks(text, next))
  }

  function finishTask() {
    if (!editing) return
    const { date, index, value } = editing
    const title = value.trim()
    setEditing(null)
    if (readOnly || !title) return
    const tasks = byDate.get(date) ?? []
    if (index === null) updateDay(date, [...tasks, { title, done: false }])
    else if (tasks[index]?.title !== title) {
      updateDay(date, tasks.map((task, taskIndex) => taskIndex === index ? { ...task, title } : task))
    }
  }

  function taskForm(day) {
    return <form className="week-task-form" onSubmit={event => {
      event.preventDefault()
      if (!event.nativeEvent.isComposing) finishTask()
    }} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) finishTask()
    }}>
      <input aria-label={`${day}${t("任务名称", " Task name")}`} placeholder={t("任务名称", "Task name")} value={editing.value} autoFocus readOnly={readOnly}
        onChange={event => setEditing({ ...editing, value: event.target.value })}
        onKeyDown={event => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            setEditing(null)
          }
        }} />
      <button type="submit" title={t("确认任务", "Confirm task")} aria-label={t("确认任务", "Confirm task")} disabled={readOnly}>
        <Icon name="check" size={14} />
      </button>
    </form>
  }

  return <section className="weekly-calendar" aria-label={t("每周日历", "Weekly calendar")}>
    <header className="week-toolbar">
      <div className="week-navigation" role="group" aria-label={t("切换周", "Change week")}>
        <button type="button" aria-label={t("上一周", "Previous week")} title={t("上一周", "Previous week")} onClick={() => setMonday(previous => offsetDate(previous, -7))}>
          <Icon name="chevronLeft" size={17} />
        </button>
        <button type="button" aria-label={t("回到本周", "Go to this week")} aria-current={isCurrentWeek ? 'date' : undefined}
          onClick={() => setMonday(mondayOf(new Date()))}>{t("本周", "This week")}</button>
        <button type="button" aria-label={t("下一周", "Next week")} title={t("下一周", "Next week")} onClick={() => setMonday(previous => offsetDate(previous, 7))}>
          <Icon name="chevronRight" size={17} />
        </button>
      </div>
      <h2>{dateLabel(monday, true)}－{dateLabel(sunday, sunday.getFullYear() !== monday.getFullYear())}</h2>
    </header>
    <div className="week-grid" style={{ '--event-height': `${eventHeight}px` }}>
      <div className="week-time-corner" style={{ gridArea: '1 / 1' }} />
      <div className="week-time-corner week-untimed-label" style={{ gridArea: '2 / 1' }}>{t("未排时", "Unscheduled")}</div>
      <div ref={scale} className="week-time-scale" aria-label={t("全天时间刻度", "24-hour scale")}>
        {Array.from({ length: 25 }, (_, hour) => <span key={hour}
          style={{ '--position': `${hour / 24 * 100}%` }}>{String(hour).padStart(2, '0')}:00</span>)}
      </div>
      {days().map((day, index) => {
        const date = offsetDate(monday, index)
        const key = dateKey(date)
        const tasks = byDate.get(key) ?? []
        const current = key === today
        return <section key={key} className={`week-day${current ? ' is-today' : ''}`} style={{ '--day-column': index + 2 }} aria-label={`${day} ${key}`}>
          <header className="week-day-header">
            <div><span>{day}</span><time dateTime={key} aria-current={current ? 'date' : undefined}>{date.getDate()}</time></div>
            <button type="button" title={`${t("添加", "Add ")}${day}${t("任务", " Task")}`} aria-label={`${t("添加", "Add ")}${day}${t("任务", " Task")}`} disabled={readOnly}
              onClick={() => setEditing({ date: key, index: null, value: '' })}><Icon name="plus" size={16} /></button>
          </header>
          <div className="week-day-timeline">
          {arrangeTimedTasks(cardsByDate.get(key) ?? [], timelineHeight).map(({ task, start, above, lane, columns }) => <div key={JSON.stringify([task.absolute, task.nodeId])}
            className="week-event-slot" data-above={above || undefined}
            style={{ '--position': `${start / 1440 * 100}%`, '--lane': lane, '--columns': columns }}>
            <button
            type="button" className="week-card-task" disabled={navigationBlocked}
            aria-label={`${t("打开任务卡片 ", "Open task card ")}${task.time} ${task.title}`}
            title={navigationBlocked ? t("保存日历修改后即可跳转", "Save calendar changes to jump to the card") : `${task.time} ${task.title}${task.path ? ` · ${task.path}` : ''}`} onClick={() => onOpenCard(task)}>
            <time dateTime={task.time}>{task.time}</time><span>{task.title}</span><Icon name="external" size={12} />
            </button>
          </div>)}
          </div>
          <div className="week-day-untimed">
          {editing?.date === key && editing.index === null && taskForm(day)}
          <ul className="week-task-list">
            {tasks.map((task, taskIndex) => <li key={taskIndex} className={`week-task${task.done ? ' done' : ''}`}>
              {editing?.date === key && editing.index === taskIndex ? taskForm(day) : <>
                <input type="checkbox" checked={task.done} disabled={readOnly} aria-label={`${t("完成任务 ", "Complete task ")}${task.title}`}
                  onChange={event => updateDay(key, tasks.map((item, i) => i === taskIndex ? { ...item, done: event.target.checked } : item))} />
                <button type="button" className="week-task-title" disabled={readOnly} title={task.title}
                  onClick={() => setEditing({ date: key, index: taskIndex, value: task.title })}>{task.title}</button>
                <button type="button" className="week-task-delete" disabled={readOnly} aria-label={`${t("删除任务 ", "Delete task ")}${task.title}`}
                  title={t("删除任务", "Delete task")} onClick={() => updateDay(key, tasks.filter((_, i) => i !== taskIndex))}>
                  <Icon name="trash" size={13} />
                </button>
              </>}
            </li>)}
          </ul>
          </div>
        </section>
      })}
    </div>
  </section>
}
