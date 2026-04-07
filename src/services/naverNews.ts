import { NaverNewsItem, NaverNewsResponse, NormalizedNewsItem } from '@/types'
import { stripHtml } from '@/lib/utils'
import { hashTitle } from '@/lib/deduplication'
import type { MediaSourcesMap } from '@/lib/mediaSources'

const NAVER_API_URL = 'https://openapi.naver.com/v1/search/news.json'

export interface SearchNewsParams {
  query: string
  display?: number
  start?: number
  sort?: 'date' | 'sim'
}

export async function searchNaverNews(params: SearchNewsParams): Promise<NaverNewsResponse> {
  const { query, display = 10, start = 1, sort = 'date' } = params

  const url = new URL(NAVER_API_URL)
  url.searchParams.set('query', query)
  url.searchParams.set('display', String(display))
  url.searchParams.set('start', String(start))
  url.searchParams.set('sort', sort)

  const response = await fetch(url.toString(), {
    headers: {
      'X-Naver-Client-Id': process.env.NAVER_CLIENT_ID!,
      'X-Naver-Client-Secret': process.env.NAVER_CLIENT_SECRET!,
    },
    next: { revalidate: 300 },
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error((error as { errorMessage?: string }).errorMessage || `Naver API error: ${response.status}`)
  }

  const data: NaverNewsResponse = await response.json()

  // 제목과 설명에 포함된 HTML 태그 제거
  data.items = data.items.map((item) => ({
    ...item,
    title: stripHtml(item.title),
    description: stripHtml(item.description),
  }))

  return data
}

export function normalizeNaverItem(
  item: NaverNewsItem,
  keywordId?: string,
  userId?: string,
  sources?: MediaSourcesMap,
): NormalizedNewsItem {
  return {
    naver_link: item.link,
    original_link: item.originallink || null,
    title: item.title,
    title_hash: hashTitle(item.title),
    description: item.description || null,
    pub_date: new Date(item.pubDate).toISOString(),
    source: item.originallink ? getSourceFromOriginalLink(item.originallink, sources) : null,
    keyword_id: keywordId || null,
    user_id: userId || null,
  }
}

export function getSourceFromOriginalLink(url: string, sources?: MediaSourcesMap): string {
  try {
    const hostname = new URL(url).hostname.replace('www.', '')

    if (sources) {
      // hostname 맵에서 일치하는 언론사명 검색
      for (const [domain, name] of Object.entries(sources.hostnames)) {
        if (hostname.includes(domain)) return name
      }
      // subdomain 맵에서 검색 (앞부분 기준)
      const subdomain = hostname.split('.')[0]
      return sources.subdomains[subdomain] ?? subdomain
    }

    // 소스 맵이 없을 경우 subdomain 원문 반환
    return hostname.split('.')[0]
  } catch {
    return 'Unknown'
  }
}
