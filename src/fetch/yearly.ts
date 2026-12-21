import { getGithubToken } from './github.ts'
import { loadPublishedSlice } from './published.ts'

const SEARCH_URL = 'https://api.github.com/search'
const LOGIN = 'robertjbass'
const FIRST_YEAR = 2016
/** Years this recent are refetched every run; older ones come from the last publish. */
const LIVE_YEARS = 2
/** Search allows 30 requests a minute; other fetchers share that budget. */
const SEARCH_PAUSE_MS = 3_000
const RATE_LIMIT_RETRIES = 2
const RATE_LIMIT_FALLBACK_DELAY_MS = 60_000

export type YearActivity = {
  year: number
  commits: number
  pullRequests: number
}

export type YearlyActivityData = {
  years: YearActivity[]
}

/**
 * Commits and pull requests authored per calendar year, counted with GitHub
 * search so private repos the token can read are included. Commit search
 * only indexes default branches.
 */
export async function fetchYearlyActivity(): Promise<YearlyActivityData> {
  const published = await loadPublishedSlice<YearlyActivityData>('yearly')
  try {
    return await fetchLiveYears(published)
  } catch (error: unknown) {
    if (!published) throw error
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(
      `yearly: live fetch failed (${reason}); reusing published counts`,
    )
    return published
  }
}

async function fetchLiveYears(
  published: YearlyActivityData | null,
): Promise<YearlyActivityData> {
  const currentYear = new Date().getUTCFullYear()
  const cached = new Map(
    (published?.years ?? []).map((entry) => [entry.year, entry]),
  )

  const years: YearActivity[] = []
  for (let year = FIRST_YEAR; year <= currentYear; year += 1) {
    const reuse = cached.get(year)
    if (reuse && year <= currentYear - LIVE_YEARS) {
      years.push(reuse)
      continue
    }
    years.push(await fetchYear(year))
  }

  return { years }
}

async function fetchYear(year: number): Promise<YearActivity> {
  const range = `${year}-01-01..${year}-12-31`
  const commits = await searchCount({
    endpoint: 'commits',
    query: `author:${LOGIN} committer-date:${range}`,
  })
  const pullRequests = await searchCount({
    endpoint: 'issues',
    query: `is:pr author:${LOGIN} created:${range}`,
  })
  return { year, commits, pullRequests }
}

async function searchCount(options: {
  endpoint: 'commits' | 'issues'
  query: string
}): Promise<number> {
  const { endpoint, query } = options
  const url = new URL(`${SEARCH_URL}/${endpoint}`)
  url.searchParams.set('q', query)
  url.searchParams.set('per_page', '1')

  for (let attempt = 0; ; attempt += 1) {
    await pause(SEARCH_PAUSE_MS)
    const response = await fetch(url, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `bearer ${getGithubToken()}`,
        'user-agent': 'robertjbass-profile',
      },
    })

    if (response.ok) {
      const payload = (await response.json()) as { total_count: number }
      return payload.total_count
    }

    const limited = response.status === 403 || response.status === 429
    if (!limited || attempt >= RATE_LIMIT_RETRIES) {
      const detail = await response.text()
      throw new Error(
        `GitHub ${endpoint} search ${response.status} for "${query}": ${detail.slice(0, 200)}. Re-run later; past years are reused from the last publish.`,
      )
    }

    const retryAfterSeconds = Number(response.headers.get('retry-after'))
    await pause(
      Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
        ? retryAfterSeconds * 1000
        : RATE_LIMIT_FALLBACK_DELAY_MS,
    )
  }
}

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}
