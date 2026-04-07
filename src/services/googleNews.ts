/**
 * Google 뉴스 RSS 서비스
 *
 * Google 뉴스 RSS 피드를 통해 뉴스를 수집합니다:
 * https://news.google.com/rss/search?q={query}&hl=ko&gl=KR&ceid=KR:ko
 */

import { NormalizedNewsItem } from '@/types'
import { stripHtml } from '@/lib/utils'
import { hashTitle } from '@/lib/deduplication'

const GOOGLE_NEWS_RSS_URL = 'https://news.google.com/rss/search'

export interface GoogleRSSItem {
  title: string
  link: string
  pubDate: string
  description: string
  sourceName: string
}

// ─── XML 파싱 유틸리티 ────────────────────────────────────────────────────────

function extractTag(xml: string, tag: string): string {
  // CDATA 형식: <tag><![CDATA[content]]></tag>
  const cdata = xml.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, 'i'))
  if (cdata) return cdata[1].trim()
  // 일반 텍스트 형식: <tag>content</tag>
  const plain = xml.match(new RegExp(`<${tag}[^>]*>([^<]*)<\\/${tag}>`, 'i'))
  if (plain) return plain[1].trim()
  return ''
}

function decodeEntities(str: string): string {
  return str
    .replace(/&nbsp;/g, ' ')
    .replace(/&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\s+/g, ' ')
    .trim()
}

function parseRSSItems(xml: string): GoogleRSSItem[] {
  const items: GoogleRSSItem[] = []
  const matches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g)

  for (const match of matches) {
    const item = match[1]

    // 제목은 "기사 제목 - 언론사명" 형식인 경우가 많음
    const rawTitle = decodeEntities(extractTag(item, 'title'))
    const sourceName = decodeEntities(extractTag(item, 'source'))

    // 언론사명이 제목 끝에 붙어 있으면 제거
    const title = sourceName && rawTitle.endsWith(` - ${sourceName}`)
      ? rawTitle.slice(0, -(` - ${sourceName}`).length).trim()
      : rawTitle

    const link = extractTag(item, 'link') || extractTag(item, 'guid')
    const pubDate = extractTag(item, 'pubDate')
    const rawDesc = decodeEntities(extractTag(item, 'description'))
    const description = stripHtml(rawDesc)

    if (title && link) {
      items.push({ title, link, pubDate, description, sourceName })
    }
  }

  return items
}

// ─── 외부 공개 함수 ───────────────────────────────────────────────────────────

export async function searchGoogleNews(
  query: string,
  display = 20,
): Promise<GoogleRSSItem[]> {
  const url = new URL(GOOGLE_NEWS_RSS_URL)
  url.searchParams.set('q', query)
  url.searchParams.set('hl', 'ko')
  url.searchParams.set('gl', 'KR')
  url.searchParams.set('ceid', 'KR:ko')

  const response = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; NewsBot/1.0)',
      'Accept': 'application/rss+xml, application/xml, text/xml',
    },
    next: { revalidate: 300 },
  })

  if (!response.ok) {
    throw new Error(`Google News RSS error: ${response.status}`)
  }

  const xml = await response.text()
  return parseRSSItems(xml)
    .sort((a, b) => {
      const ta = a.pubDate ? new Date(a.pubDate).getTime() : 0
      const tb = b.pubDate ? new Date(b.pubDate).getTime() : 0
      return tb - ta
    })
    .slice(0, display)
}

export function normalizeGoogleItem(
  item: GoogleRSSItem,
  keywordId?: string,
  userId?: string,
): NormalizedNewsItem {
  return {
    naver_link: item.link,         // Google 리다이렉트 URL (고유 식별자로 사용)
    original_link: null,
    title: item.title,
    title_hash: hashTitle(item.title),
    description: item.description || null,
    pub_date: item.pubDate ? new Date(item.pubDate).toISOString() : new Date().toISOString(),
    source: item.sourceName || null,
    keyword_id: keywordId || null,
    user_id: userId || null,
  }
}
