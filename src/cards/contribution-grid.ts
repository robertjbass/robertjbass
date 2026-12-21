import type { ProfileData } from '../index.ts'
import {
  BODY_START_Y,
  CARD_PADDING_X,
  CARD_WIDTH,
  CONTRIBUTION_CELL_RADIUS,
  CONTRIBUTION_COLORS,
  FONT_SIZE,
  cardFrame,
  formatNumber,
  svgText,
} from '../theme.ts'

const PITCH = 14
const SIZE = 12
const GRID_TOP = BODY_START_Y + 10
const GRID_LEFT = CARD_PADDING_X + 40
const LEGEND_TOP = GRID_TOP + 8 * PITCH
const MONTH = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
})

function square({
  x,
  y,
  fill,
}: {
  x: number
  y: number
  fill: string
}): string {
  return `<rect x="${x}" y="${y}" width="${SIZE}" height="${SIZE}" rx="${CONTRIBUTION_CELL_RADIUS}" fill="${fill}" />`
}

export function renderContributionGrid(data: ProfileData): string {
  const days = data.github?.dailyCounts.slice(-365) ?? []
  const first = days[0]
  const frame = { width: CARD_WIDTH.FULL, title: 'contribution calendar' }
  if (!first) {
    return cardFrame({
      ...frame,
      height: 80,
      body: svgText({
        content: 'GitHub contribution data unavailable',
        x: CARD_PADDING_X,
        y: BODY_START_Y,
      }),
    })
  }

  const offset = new Date(first.date).getUTCDay()
  const body = ['Mon', 'Wed', 'Fri'].map((content, index) =>
    svgText({
      content,
      x: CARD_PADDING_X,
      y: GRID_TOP + (2 * index + 1) * PITCH + 10,
      size: FONT_SIZE.label,
    }),
  )

  let total = 0
  for (const [index, day] of days.entries()) {
    const date = new Date(day.date)
    const column = Math.floor((offset + index) / 7)
    const x = GRID_LEFT + column * PITCH
    const y = GRID_TOP + date.getUTCDay() * PITCH
    if (date.getUTCDate() === 1 && column < 52) {
      body.push(
        svgText({
          content: MONTH.format(date),
          x,
          y: BODY_START_Y,
          size: FONT_SIZE.label,
        }),
      )
    }
    body.push(square({ x, y, fill: CONTRIBUTION_COLORS[day.level] }))
    total += day.count
  }

  const colors = Object.values(CONTRIBUTION_COLORS)
  const legendX = CARD_WIDTH.FULL - CARD_PADDING_X - 40 - colors.length * PITCH
  const label = { y: LEGEND_TOP + 10, size: FONT_SIZE.label }
  body.push(
    svgText({ ...label, content: 'Less', x: legendX - 8, anchor: 'end' }),
    ...colors.map((fill, index) =>
      square({ x: legendX + index * PITCH, y: LEGEND_TOP, fill }),
    ),
    svgText({
      ...label,
      content: 'More',
      x: legendX + colors.length * PITCH + 6,
    }),
  )

  const summary = `${formatNumber(total)} contributions in the last ${days.length} days`
  return cardFrame({
    ...frame,
    height: LEGEND_TOP + SIZE + CARD_PADDING_X,
    meta: summary,
    ariaLabel: `GitHub contribution calendar, ${summary}`,
    body: body.join('\n'),
  })
}
