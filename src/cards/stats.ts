import type { ProfileData } from '../index.ts'
import {
  CARD_PADDING_X,
  CARD_WIDTH,
  FONT_SIZE,
  TITLE_BASELINE_Y,
  cardFrame,
  formatNumber,
  separator,
  svgText,
} from '../theme.ts'

const CARD_TITLE = 'stats'
const ROWS_START_Y = TITLE_BASELINE_Y + 12
const ROW_HEIGHT = 36
const ROW_HEIGHT_WITH_NOTE = 50
const ROW_VALUE_BASELINE = 22
const ROW_NOTE_BASELINE = 38
const CARD_BOTTOM_PADDING = 8
const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

type StatRow = {
  label: string
  value: string
  note?: string
}

export function renderStats(data: ProfileData): string {
  const github = data.github
  if (!github) return renderUnavailable()

  const rows = buildRows({ github })
  const contentWidth = CARD_WIDTH.HALF - CARD_PADDING_X * 2
  const body: string[] = []

  let rowTop = ROWS_START_Y

  for (const [index, row] of rows.entries()) {
    if (index > 0) body.push(separator({ y: rowTop, width: contentWidth }))
    body.push(renderRow({ row, top: rowTop, width: CARD_WIDTH.HALF }))
    rowTop += row.note ? ROW_HEIGHT_WITH_NOTE : ROW_HEIGHT
  }

  return cardFrame({
    width: CARD_WIDTH.HALF,
    height: rowTop + CARD_BOTTOM_PADDING,
    title: CARD_TITLE,
    meta: `@${github.login}`,
    ariaLabel: buildAriaLabel({ rows }),
    body: body.join('\n'),
  })
}

function buildRows(options: {
  github: NonNullable<ProfileData['github']>
}): StatRow[] {
  const { github } = options

  const busiest = busiestDay({ github })

  return [
    {
      label: 'contributions',
      value: formatNumber(github.totalContributionsAllTime, {
        compact: true,
      }),
      note: 'all time · incl. private work',
    },
    ...(busiest
      ? [
          {
            label: 'busiest day',
            value: formatNumber(busiest.count),
            note: `past year · ${formatIsoDate(busiest.date)}`,
          },
        ]
      : []),
    {
      label: 'repositories',
      value: formatNumber(github.totalRepoCount),
      note: repoNote({ github }),
    },
    {
      label: 'followers',
      value: formatNumber(github.followers),
    },
  ]
}

function busiestDay(options: {
  github: NonNullable<ProfileData['github']>
}): { date: string; count: number } | null {
  const peak = options.github.dailyCounts.reduce<{
    date: string
    count: number
  } | null>((best, day) => (day.count > (best?.count ?? 0) ? day : best), null)
  return peak ? { date: peak.date, count: peak.count } : null
}

function formatIsoDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${MONTH_LABELS[Number(month) - 1] ?? ''} ${Number(day)}, ${year}`
}

function renderRow(options: {
  row: StatRow
  top: number
  width: number
}): string {
  const { row, top, width } = options
  const baseline = top + ROW_VALUE_BASELINE
  const valueRight = width - CARD_PADDING_X
  const parts = [
    svgText({
      content: row.label,
      x: CARD_PADDING_X,
      y: baseline,
      size: FONT_SIZE.body,
      letterSpacing: 0.2,
    }),
    svgText({
      content: row.value,
      x: valueRight,
      y: baseline,
      fill: 'value',
      size: FONT_SIZE.value,
      font: 'mono',
      weight: 600,
      anchor: 'end',
    }),
  ]

  if (row.note) {
    parts.push(
      svgText({
        content: row.note,
        x: CARD_PADDING_X,
        y: top + ROW_NOTE_BASELINE,
        size: FONT_SIZE.label,
        font: 'mono',
        opacity: 0.7,
      }),
    )
  }

  return parts.join('\n')
}

function repoNote(options: {
  github: NonNullable<ProfileData['github']>
}): string {
  const { github } = options
  const privateCount = Math.max(github.repoCount - github.publicRepoCount, 0)
  return [
    `${formatNumber(github.publicRepoCount)} public`,
    `${formatNumber(privateCount)} private`,
    `${formatNumber(github.layerbaseRepoCount)} org`,
  ].join(' · ')
}

function buildAriaLabel(options: { rows: StatRow[] }): string {
  const { rows } = options
  const summary = rows.map((row) => `${row.label} ${row.value}`).join(', ')
  return `GitHub stats: ${summary}`
}

function renderUnavailable(): string {
  return cardFrame({
    width: CARD_WIDTH.HALF,
    height: ROWS_START_Y + ROW_HEIGHT + CARD_BOTTOM_PADDING,
    title: CARD_TITLE,
    ariaLabel: 'GitHub stats unavailable',
    body: svgText({
      content: 'github data unavailable',
      x: CARD_PADDING_X,
      y: ROWS_START_Y + ROW_VALUE_BASELINE,
      size: FONT_SIZE.body,
      font: 'mono',
      opacity: 0.8,
    }),
  })
}
