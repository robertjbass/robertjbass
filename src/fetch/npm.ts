const DOWNLOADS_RANGE_URL = 'https://api.npmjs.org/downloads/range'
const VELOCITY_WINDOW_DAYS = 90
/** The range endpoint silently clamps anything wider than 18 months. */
const RANGE_CHUNK_DAYS = 540
/** Bulk (comma-separated) range queries reject anything wider than a year. */
const BULK_CHUNK_DAYS = 365
/** Last data CI published, reused when npm refuses a live fetch. */
const PUBLISHED_DATA_URL =
  'https://raw.githubusercontent.com/robertjbass/robertjbass/output/profile-data.json'
/** npm has no download counts before this day. */
const EARLIEST_DOWNLOAD_DAY = '2015-01-10'
/** Two empty chunks back to back means the package predates nothing further. */
const EMPTY_CHUNK_LIMIT = 2
const MS_PER_DAY = 86_400_000
const RATE_LIMIT_RETRIES = 4
const RATE_LIMIT_BASE_DELAY_MS = 2_000

const PACKAGES = [
  'spindb',
  'hostdb',
  'layerbase',
  'ask-chat',
  'lpgp',
  'nodepm-ui',
  'payload-client-query',
  'dotport',
  'redis-view',
  'dbsdk',
  '@layerbase/secrets',
]

export type NpmPackageDownloads = {
  name: string
  allTime: number
  last90Days: number
  /** Mean downloads per day across the 90-day window. */
  dailyAverage: number
  /** Straight-line 12-month projection from the 90-day window. */
  projectedYear: number
}

export type NpmData = {
  packages: NpmPackageDownloads[]
  totalAllTime: number
  totalLast90Days: number
  totalDailyAverage: number
  totalProjectedYear: number
  windowDays: number
}

export async function fetchNpmData(): Promise<NpmData> {
  try {
    return await fetchLiveNpmData()
  } catch (error: unknown) {
    const published = await loadPublishedNpmData()
    if (!published) throw error
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(`npm: live fetch failed (${reason}); reusing published totals`)
    return published
  }
}

async function fetchLiveNpmData(): Promise<NpmData> {
  const today = toIsoDay(new Date())
  const windowStart = shiftDay({
    day: today,
    days: -(VELOCITY_WINDOW_DAYS - 1),
  })

  const bulkNames = PACKAGES.filter((name) => !name.startsWith('@'))
  const histories =
    bulkNames.length > 1
      ? await fetchBulkHistories({ names: bulkNames, today })
      : new Map<string, DailyDownload[]>()
  for (const name of PACKAGES) {
    if (histories.has(name)) continue
    histories.set(name, await fetchPackageHistory({ name, today }))
  }

  const packages = PACKAGES.map((name) => {
    const history = histories.get(name) ?? []
    const last90Days = sumDownloads(
      history.filter((entry) => entry.day >= windowStart),
    )
    const dailyAverage = last90Days / VELOCITY_WINDOW_DAYS

    return {
      name,
      allTime: sumDownloads(history),
      last90Days,
      dailyAverage: Math.round(dailyAverage * 10) / 10,
      projectedYear: Math.round(dailyAverage * 365),
    }
  })

  const sorted = [...packages].sort(
    (left, right) => right.allTime - left.allTime,
  )
  const totalLast90Days = sorted.reduce(
    (total, entry) => total + entry.last90Days,
    0,
  )
  const totalDailyAverage = totalLast90Days / VELOCITY_WINDOW_DAYS

  return {
    packages: sorted,
    totalAllTime: sorted.reduce((total, entry) => total + entry.allTime, 0),
    totalLast90Days,
    totalDailyAverage: Math.round(totalDailyAverage * 10) / 10,
    totalProjectedYear: Math.round(totalDailyAverage * 365),
    windowDays: VELOCITY_WINDOW_DAYS,
  }
}

type DailyDownload = {
  day: string
  downloads: number
}

/**
 * One request per year for every unscoped package at once. npm's bulk
 * endpoint does not accept scoped names; those go through
 * `fetchPackageHistory`.
 */
async function fetchBulkHistories(options: {
  names: string[]
  today: string
}): Promise<Map<string, DailyDownload[]>> {
  const { names, today } = options
  const histories = new Map<string, DailyDownload[]>(
    names.map((name) => [name, []]),
  )
  let end = today
  let emptyChunks = 0

  while (end >= EARLIEST_DOWNLOAD_DAY && emptyChunks < EMPTY_CHUNK_LIMIT) {
    const start = maxDay(
      EARLIEST_DOWNLOAD_DAY,
      shiftDay({ day: end, days: -(BULK_CHUNK_DAYS - 1) }),
    )
    const url = `${DOWNLOADS_RANGE_URL}/${start}:${end}/${names.join(',')}`
    const response = await fetchWithBackoff(url)
    if (!response.ok) {
      throw new Error(
        `npm bulk downloads ${response.status} for ${start}:${end}. Re-run later; the published totals are reused meanwhile.`,
      )
    }

    const payload = (await response.json()) as Record<
      string,
      { downloads?: DailyDownload[] } | null
    >
    let chunkTotal = 0
    for (const name of names) {
      const downloads = payload[name]?.downloads ?? []
      histories.get(name)?.push(...downloads)
      chunkTotal += sumDownloads(downloads)
    }
    emptyChunks = chunkTotal === 0 ? emptyChunks + 1 : 0

    if (start === EARLIEST_DOWNLOAD_DAY) break
    end = shiftDay({ day: start, days: -1 })
  }

  return histories
}

async function loadPublishedNpmData(): Promise<NpmData | null> {
  try {
    const response = await fetch(PUBLISHED_DATA_URL, {
      headers: { 'user-agent': 'robertjbass-profile' },
    })
    if (!response.ok) return null
    const published = (await response.json()) as { npm?: NpmData | null }
    return published.npm ?? null
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(`npm: published data unavailable (${reason})`)
    return null
  }
}

async function fetchPackageHistory(options: {
  name: string
  today: string
}): Promise<DailyDownload[]> {
  const { name, today } = options
  const history: DailyDownload[] = []
  let end = today
  let emptyChunks = 0

  while (end >= EARLIEST_DOWNLOAD_DAY && emptyChunks < EMPTY_CHUNK_LIMIT) {
    const start = maxDay(
      EARLIEST_DOWNLOAD_DAY,
      shiftDay({ day: end, days: -(RANGE_CHUNK_DAYS - 1) }),
    )
    const chunk = await fetchDownloadRange({ name, start, end })
    history.push(...chunk)
    emptyChunks = sumDownloads(chunk) === 0 ? emptyChunks + 1 : 0

    if (start === EARLIEST_DOWNLOAD_DAY) break
    end = shiftDay({ day: start, days: -1 })
  }

  return history
}

async function fetchDownloadRange(options: {
  name: string
  start: string
  end: string
}): Promise<DailyDownload[]> {
  const { name, start, end } = options
  const url = `${DOWNLOADS_RANGE_URL}/${start}:${end}/${name}`

  const response = await fetchWithBackoff(url)

  if (response.status === 404) return []
  if (response.status === 429) {
    throw new Error(
      `npm downloads still rate limited for ${name} after ${RATE_LIMIT_RETRIES} retries. Re-run later or trim PACKAGES in src/fetch/npm.ts.`,
    )
  }
  if (!response.ok) {
    throw new Error(
      `npm downloads ${response.status} for ${name}. Verify the package name is published: https://www.npmjs.com/package/${name}`,
    )
  }

  const payload = (await response.json()) as {
    downloads?: DailyDownload[]
    error?: string
  }
  if (payload.error) {
    throw new Error(
      `npm downloads rejected ${start}:${end} for ${name} - ${payload.error}.`,
    )
  }

  return payload.downloads ?? []
}

async function fetchWithBackoff(url: string): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, {
      headers: { 'user-agent': 'robertjbass-profile' },
    })
    if (response.status !== 429 || attempt >= RATE_LIMIT_RETRIES) {
      return response
    }

    const retryAfterSeconds = Number(response.headers.get('retry-after'))
    const delayMs =
      Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? retryAfterSeconds * 1000
        : RATE_LIMIT_BASE_DELAY_MS * 2 ** attempt
    await new Promise((resolve) => setTimeout(resolve, delayMs))
  }
}

function sumDownloads(entries: DailyDownload[]): number {
  return entries.reduce((total, entry) => total + entry.downloads, 0)
}

function toIsoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function shiftDay(options: { day: string; days: number }): string {
  const { day, days } = options
  return toIsoDay(new Date(Date.parse(`${day}T00:00:00Z`) + days * MS_PER_DAY))
}

function maxDay(left: string, right: string): string {
  return left > right ? left : right
}
