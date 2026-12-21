import type { ProfileData } from '../index.ts'
import {
  CARD_PADDING_X,
  CARD_WIDTH,
  COLORS,
  FONT_SIZE,
  cardFrame,
  escapeXml,
  formatNumber,
  svgText,
} from '../theme.ts'

const NAME = 'Bob Bass'
const ROLES = ['Engineering @ Efficient App', 'Founder @ Layerbase']
const LOCATION = '🦬🗽 WNY → 🌉 SF → 🤠 ATX'

const WIDTH = CARD_WIDTH.FULL
const CONTENT_WIDTH = WIDTH - CARD_PADDING_X * 2
const RIGHT_EDGE = WIDTH - CARD_PADDING_X

const STATUS_DOT_X = CARD_PADDING_X + 6
const STATUS_DOT_Y = 31
const STATUS_DOT_RADIUS = 5
const STATUS_BASELINE_Y = 36
const STATUS_TEXT_X = CARD_PADDING_X + 20
const NAME_BASELINE_Y = 84
const NAME_SIZE = 34
const ROLES_BASELINE_Y = 110
const ROLE_GAP_X = 12

const WINDOW_DAYS = 90
const UPTIME_WINDOW_DAYS = 365
const ROWS_TOP_Y = 152
const ROW_PITCH = 66
const BAR_OFFSET_Y = 10
const BAR_HEIGHT = 22
const BAR_GAP = 2
const BAR_WIDTH = (CONTENT_WIDTH - BAR_GAP * (WINDOW_DAYS - 1)) / WINDOW_DAYS
const BAR_RADIUS = 1.5
const EMPTY_BAR_OPACITY = 0.08
const PENDING_BAR_OPACITY = 0.2
const AXIS_GAP_Y = 18
const BOTTOM_PADDING_Y = 20
const PULSE_DURATION = '2.6s'
const MS_PER_DAY = 86_400_000

type Row = {
  label: string
  detail: string
  metric: string
  metricColor?: string
  /** Day to value; null when the slice failed to load. */
  series: Map<string, number> | null
  /** Commits read as uptime: green for a day with work, red for a miss. */
  health?: boolean
}

export function renderStatusHeader(data: ProfileData): string {
  const today = resolveToday(data)
  const window = buildWindow({ today, days: WINDOW_DAYS })
  const streakDays = data.github?.currentStreakDays ?? 0
  const operational = data.github ? streakDays > 0 : true
  const rows = buildRows(data)

  const axisBaselineY =
    ROWS_TOP_Y +
    (rows.length - 1) * ROW_PITCH +
    BAR_OFFSET_Y +
    BAR_HEIGHT +
    AXIS_GAP_Y

  const body = [
    renderStatusDot({ operational }),
    svgText({
      content: operational ? 'All systems operational' : 'Commit streak reset',
      x: STATUS_TEXT_X,
      y: STATUS_BASELINE_Y,
      fill: operational ? 'healthy' : 'down',
      size: FONT_SIZE.summary,
      weight: 600,
    }),
    svgText({
      content: escapeXml(LOCATION),
      x: RIGHT_EDGE,
      y: STATUS_BASELINE_Y,
      size: FONT_SIZE.body,
      anchor: 'end',
      raw: true,
    }),
    svgText({
      content: NAME,
      x: CARD_PADDING_X,
      y: NAME_BASELINE_Y,
      fill: 'accent',
      size: NAME_SIZE,
      font: 'mono',
      weight: 700,
    }),
    renderRoles(),
    ...rows.map((row, index) =>
      renderRow({ row, top: ROWS_TOP_Y + index * ROW_PITCH, window, today }),
    ),
    svgText({
      content: `${WINDOW_DAYS} days ago`,
      x: CARD_PADDING_X,
      y: axisBaselineY,
      size: FONT_SIZE.label,
      font: 'mono',
      opacity: 0.5,
    }),
    svgText({
      content: 'today',
      x: RIGHT_EDGE,
      y: axisBaselineY,
      size: FONT_SIZE.label,
      font: 'mono',
      anchor: 'end',
      opacity: 0.5,
    }),
  ].join('\n')

  return cardFrame({
    width: WIDTH,
    height: axisBaselineY + BOTTOM_PADDING_Y,
    body,
    ariaLabel: buildAriaLabel({ operational, rows }),
  })
}

function buildRows(data: ProfileData): Row[] {
  const { github, npm, ossPrs } = data

  const commitRow: Row = github
    ? {
        label: 'Commits',
        detail: streakDetail({
          streakDays: github.currentStreakDays,
          recordDays: github.longestStreakDays,
        }),
        metric: `${formatUptime(github.dailyCounts)} uptime`,
        metricColor: COLORS.healthy,
        series: new Map(github.dailyCounts.map((day) => [day.date, day.count])),
        health: true,
      }
    : unavailableRow('Commits')

  const npmRow: Row = npm
    ? {
        label: 'npm downloads',
        detail: `${formatNumber(npm.totalAllTime, { compact: true })} all time`,
        metric: `${formatNumber(Math.round(npm.totalDailyAverage))} a day`,
        series: npm.daily
          ? new Map(npm.daily.map((day) => [day.day, day.downloads]))
          : null,
      }
    : unavailableRow('npm downloads')

  const mergedInWindow =
    ossPrs?.dailyMerged?.reduce((total, day) => total + day.count, 0) ?? null
  const prRow: Row = ossPrs
    ? {
        label: 'Merged pull requests',
        detail: `${formatNumber(ossPrs.totalMergedPrs)} across ${formatNumber(ossPrs.repoCount)} repos`,
        metric:
          mergedInWindow === null
            ? ''
            : `${formatNumber(mergedInWindow)} in ${WINDOW_DAYS} days`,
        series: ossPrs.dailyMerged
          ? new Map(ossPrs.dailyMerged.map((day) => [day.day, day.count]))
          : null,
      }
    : unavailableRow('Merged pull requests')

  return [commitRow, npmRow, prRow]
}

function unavailableRow(label: string): Row {
  return {
    label,
    detail: 'data unavailable on the last run',
    metric: '',
    series: null,
  }
}

function streakDetail(options: {
  streakDays: number
  recordDays: number
}): string {
  const { streakDays, recordDays } = options
  if (streakDays <= 0) return 'streak reset'
  const streak = `${formatNumber(streakDays)}-day streak`
  return streakDays >= recordDays ? `${streak}, all-time record` : streak
}

/** Share of measured days in the trailing year with at least one contribution. */
function formatUptime(dailyCounts: { date: string; count: number }[]): string {
  const recent = dailyCounts.slice(-UPTIME_WINDOW_DAYS)
  const today = recent.at(-1)
  const measured = today && today.count === 0 ? recent.slice(0, -1) : recent
  if (measured.length === 0) return 'n/a'
  const up = measured.filter((day) => day.count > 0).length
  return `${((up / measured.length) * 100).toFixed(2)}%`
}

function renderStatusDot(options: { operational: boolean }): string {
  if (!options.operational) {
    return `<circle cx="${STATUS_DOT_X}" cy="${STATUS_DOT_Y}" r="${STATUS_DOT_RADIUS}" fill="${COLORS.down}" />`
  }

  const ring = [
    `<animate attributeName="r" values="${STATUS_DOT_RADIUS};${STATUS_DOT_RADIUS + 7}" dur="${PULSE_DURATION}" repeatCount="indefinite" />`,
    `<animate attributeName="opacity" values="0.45;0" dur="${PULSE_DURATION}" repeatCount="indefinite" />`,
  ].join('')

  return [
    `<circle cx="${STATUS_DOT_X}" cy="${STATUS_DOT_Y}" r="${STATUS_DOT_RADIUS}" fill="none" stroke="${COLORS.healthy}" stroke-width="1" opacity="0">${ring}</circle>`,
    `<circle cx="${STATUS_DOT_X}" cy="${STATUS_DOT_Y}" r="${STATUS_DOT_RADIUS}" fill="${COLORS.healthy}" />`,
  ].join('\n')
}

function renderRoles(): string {
  const spans = ROLES.map((role, index) => {
    const tspan = `<tspan${index === 0 ? '' : ` dx="${ROLE_GAP_X}"`} fill="${COLORS.value}">${escapeXml(role)}</tspan>`
    return index === 0
      ? tspan
      : `<tspan dx="${ROLE_GAP_X}" opacity="0.35">/</tspan>${tspan}`
  })

  return svgText({
    content: spans.join(''),
    x: CARD_PADDING_X,
    y: ROLES_BASELINE_Y,
    size: FONT_SIZE.summary,
    raw: true,
  })
}

function renderRow(options: {
  row: Row
  top: number
  window: string[]
  today: string
}): string {
  const { row, top, window, today } = options
  const label = [
    `<tspan fill="${COLORS.value}" font-weight="600">${escapeXml(row.label)}</tspan>`,
    `<tspan dx="10" opacity="0.75">${escapeXml(row.detail)}</tspan>`,
  ].join('')

  return [
    svgText({
      content: label,
      x: CARD_PADDING_X,
      y: top,
      size: FONT_SIZE.summary,
      raw: true,
    }),
    row.metric
      ? svgText({
          content: row.metric,
          x: RIGHT_EDGE,
          y: top,
          fill: row.metricColor ?? COLORS.value,
          size: FONT_SIZE.body,
          font: 'mono',
          anchor: 'end',
        })
      : '',
    renderBars({ row, top: top + BAR_OFFSET_Y, window, today }),
  ]
    .filter(Boolean)
    .join('\n')
}

function renderBars(options: {
  row: Row
  top: number
  window: string[]
  today: string
}): string {
  const { row, top, window, today } = options
  const values = window.map((day) => row.series?.get(day) ?? 0)
  const peak = Math.max(1, ...values)

  return window
    .map((day, index) => {
      const value = values[index] ?? 0
      const { fill, opacity } = barStyle({ row, day, value, peak, today })
      const x = CARD_PADDING_X + index * (BAR_WIDTH + BAR_GAP)
      return `<rect x="${round(x)}" y="${top}" width="${round(BAR_WIDTH)}" height="${BAR_HEIGHT}" rx="${BAR_RADIUS}" fill="${fill}" opacity="${opacity}" />`
    })
    .join('')
}

function barStyle(options: {
  row: Row
  day: string
  value: number
  peak: number
  today: string
}): { fill: string; opacity: number } {
  const { row, day, value, peak, today } = options
  const share = Math.sqrt(value / peak)

  if (!row.series) return { fill: COLORS.value, opacity: EMPTY_BAR_OPACITY }

  if (row.health) {
    if (value > 0) {
      return { fill: COLORS.healthy, opacity: round(0.5 + 0.5 * share) }
    }
    if (day === today || !row.series.has(day)) {
      return { fill: COLORS.value, opacity: PENDING_BAR_OPACITY }
    }
    return { fill: COLORS.down, opacity: 0.85 }
  }

  if (value <= 0) return { fill: COLORS.value, opacity: EMPTY_BAR_OPACITY }
  return { fill: COLORS.value, opacity: round(0.28 + 0.62 * share) }
}

function resolveToday(data: ProfileData): string {
  return data.github?.dailyCounts.at(-1)?.date ?? data.generatedAt.slice(0, 10)
}

function buildWindow(options: { today: string; days: number }): string[] {
  const { today, days } = options
  const end = Date.parse(`${today}T00:00:00Z`)
  return Array.from({ length: days }, (_, index) =>
    new Date(end - (days - 1 - index) * MS_PER_DAY).toISOString().slice(0, 10),
  )
}

function buildAriaLabel(options: {
  operational: boolean
  rows: Row[]
}): string {
  const { operational, rows } = options
  const status = operational ? 'all systems operational' : 'commit streak reset'
  const summary = rows
    .map((row) => [row.label, row.detail, row.metric].filter(Boolean).join(' '))
    .join('; ')
  return `${NAME}, ${ROLES.join(' and ')}. Status: ${status}. ${summary}`
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
