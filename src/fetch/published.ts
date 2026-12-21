const PUBLISHED_DATA_URL =
  'https://raw.githubusercontent.com/robertjbass/robertjbass/output/profile-data.json'

let publishedRequest: Promise<Record<string, unknown> | null> | null = null

/**
 * One slice of the last `profile-data.json` CI published, or null when the
 * branch is unreachable or the slice was never written. Fetchers use it to
 * carry data forward when a live source refuses, and to skip refetching
 * history that no longer changes.
 */
export async function loadPublishedSlice<T>(slice: string): Promise<T | null> {
  publishedRequest ??= fetchPublished()
  const published = await publishedRequest
  return (published?.[slice] as T | null | undefined) ?? null
}

async function fetchPublished(): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(PUBLISHED_DATA_URL, {
      headers: { 'user-agent': 'robertjbass-profile' },
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    return (await response.json()) as Record<string, unknown>
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error)
    console.warn(`published data unavailable (${reason})`)
    return null
  }
}
