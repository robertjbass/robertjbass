import type { ProfileData } from '../index.ts'
import type { YearActivity } from '../fetch/yearly.ts'
import {
  CARD_PADDING_X,
  CARD_WIDTH,
  COLORS,
  FONT_SIZE,
  cardFrame,
  formatNumber,
  separator,
  svgText,
} from '../theme.ts'

const CARD_TITLE = 'Commits and pull requests by year'
const FOOTNOTE =
  'Counted with GitHub search across public and private repos. Commits count default branches only.'

const WIDTH = CARD_WIDTH.FULL
const CONTENT_WIDTH = WIDTH - CARD_PADDING_X * 2
const RIGHT_EDGE = WIDTH - CARD_PADDING_X

const TITLE_BASELINE_Y = 36
const TITLE_SIZE = 16
const SUBTITLE_BASELINE_Y = 58
const LEGEND_SWATCH_SIZE = 10
const LEGEND_LABEL_GAP_X = 15
const LEGEND_ITEM_GAP_X = 20
const UI_ADVANCE_RATIO = 0.57

const CHART_TOP_Y = 84
const CHART_HEIGHT = 150
const BASELINE_Y = CHART_TOP_Y + CHART_HEIGHT
const BAR_WIDTH = 22
const BAR_PAIR_GAP = 6
const BAR_RADIUS = 2
const MIN_BAR_HEIGHT = 2
const YEAR_BASELINE_OFFSET_Y = 22
const COMMITS_BASELINE_OFFSET_Y = 42
const PRS_BASELINE_OFFSET_Y = 58
const FOOTNOTE_OFFSET_Y = 88
const BOTTOM_PADDING_Y = 18
const COMPACT_FROM = 10_000

const SERIES = [
  { key: 'commits', label: 'Commits', color: COLORS.value, opacity: 0.9 },
  {
    key: 'pullRequests',
    label: 'Pull requests',
    color: COLORS.accentAlt,
    opacity: 1,
  },
] as const

export function renderYearlyActivity(data: ProfileData): string {
  const years = trimLeadingEmptyYears(data.yearly?.years ?? [])
  if (years.length === 0) return renderUnavailable()

  const latest = years.at(-1)
  const peak = Math.max(
    1,
    ...years.flatMap((entry) => [entry.commits, entry.pullRequests]),
  )
  const columnWidth = CONTENT_WIDTH / years.length

  const body = [
    svgText({
      content: CARD_TITLE,
      x: CARD_PADDING_X,
      y: TITLE_BASELINE_Y,
      fill: 'value',
      size: TITLE_SIZE,
      weight: 600,
    }),
    latest
      ? svgText({
          content: `${formatNumber(latest.commits)} commits and ${formatNumber(latest.pullRequests)} pull requests in ${latest.year}`,
          x: CARD_PADDING_X,
          y: SUBTITLE_BASELINE_Y,
          size: FONT_SIZE.body,
        })
      : '',
    renderLegend(),
    separator({ y: BASELINE_Y + 0.5, width: CONTENT_WIDTH, opacity: 0.25 }),
    ...years.map((entry, index) =>
      renderYear({
        entry,
        centerX: CARD_PADDING_X + columnWidth * index + columnWidth / 2,
        peak,
      }),
    ),
    svgText({
      content: FOOTNOTE,
      x: CARD_PADDING_X,
      y: BASELINE_Y + FOOTNOTE_OFFSET_Y,
      size: FONT_SIZE.label,
      opacity: 0.55,
    }),
  ]
    .filter(Boolean)
    .join('\n')

  return cardFrame({
    width: WIDTH,
    height: BASELINE_Y + FOOTNOTE_OFFSET_Y + BOTTOM_PADDING_Y,
    body,
    ariaLabel: `${CARD_TITLE}: ${years
      .map(
        (entry) =>
          `${entry.year} ${entry.commits} commits and ${entry.pullRequests} pull requests`,
      )
      .join('; ')}`,
  })
}

function trimLeadingEmptyYears(years: YearActivity[]): YearActivity[] {
  const first = years.findIndex(
    (entry) => entry.commits > 0 || entry.pullRequests > 0,
  )
  return first === -1 ? [] : years.slice(first)
}

function renderLegend(): string {
  const widths = SERIES.map(
    (series) =>
      LEGEND_LABEL_GAP_X +
      series.label.length * FONT_SIZE.label * UI_ADVANCE_RATIO,
  )
  let x =
    RIGHT_EDGE -
    widths.reduce((total, width) => total + width, 0) -
    LEGEND_ITEM_GAP_X * (SERIES.length - 1)

  return SERIES.map((series, index) => {
    const swatch = `<rect x="${round(x)}" y="${TITLE_BASELINE_Y - LEGEND_SWATCH_SIZE + 1}" width="${LEGEND_SWATCH_SIZE}" height="${LEGEND_SWATCH_SIZE}" rx="2" fill="${series.color}" opacity="${series.opacity}" />`
    const label = svgText({
      content: series.label,
      x: round(x + LEGEND_LABEL_GAP_X),
      y: TITLE_BASELINE_Y,
      size: FONT_SIZE.label,
    })
    x += (widths[index] ?? 0) + LEGEND_ITEM_GAP_X
    return `${swatch}\n${label}`
  }).join('\n')
}

function renderYear(options: {
  entry: YearActivity
  centerX: number
  peak: number
}): string {
  const { entry, centerX, peak } = options
  const scale = CHART_HEIGHT / peak
  const pairWidth = BAR_WIDTH * 2 + BAR_PAIR_GAP

  const bars = SERIES.map((series, index) => {
    const value = entry[series.key]
    if (value <= 0) return ''
    const height = Math.max(value * scale, MIN_BAR_HEIGHT)
    const x = centerX - pairWidth / 2 + index * (BAR_WIDTH + BAR_PAIR_GAP)
    return `<rect x="${round(x)}" y="${round(BASELINE_Y - height)}" width="${BAR_WIDTH}" height="${round(height)}" rx="${BAR_RADIUS}" fill="${series.color}" opacity="${series.opacity}" />`
  })

  return [
    ...bars,
    svgText({
      content: String(entry.year),
      x: centerX,
      y: BASELINE_Y + YEAR_BASELINE_OFFSET_Y,
      fill: 'value',
      size: FONT_SIZE.summary,
      weight: 600,
      anchor: 'middle',
    }),
    svgText({
      content: `${formatCount(entry.commits)} commits`,
      x: centerX,
      y: BASELINE_Y + COMMITS_BASELINE_OFFSET_Y,
      size: FONT_SIZE.label,
      font: 'mono',
      anchor: 'middle',
    }),
    svgText({
      content: `${formatCount(entry.pullRequests)} PRs`,
      x: centerX,
      y: BASELINE_Y + PRS_BASELINE_OFFSET_Y,
      fill: 'accentAlt',
      size: FONT_SIZE.label,
      font: 'mono',
      anchor: 'middle',
    }),
  ]
    .filter(Boolean)
    .join('\n')
}

function formatCount(value: number): string {
  return formatNumber(value, { compact: value >= COMPACT_FROM })
}

function renderUnavailable(): string {
  return cardFrame({
    width: WIDTH,
    height: 72,
    ariaLabel: `${CARD_TITLE}: unavailable`,
    body: [
      svgText({
        content: CARD_TITLE,
        x: CARD_PADDING_X,
        y: TITLE_BASELINE_Y,
        fill: 'value',
        size: TITLE_SIZE,
        weight: 600,
      }),
      svgText({
        content: 'GitHub search unavailable - counts return on the next run',
        x: CARD_PADDING_X,
        y: SUBTITLE_BASELINE_Y,
        size: FONT_SIZE.body,
        font: 'mono',
        opacity: 0.8,
      }),
    ].join('\n'),
  })
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
