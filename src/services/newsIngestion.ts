/**
 * 뉴스 수집 서비스
 *
 * 키워드별 처리 파이프라인:
 *   1. 네이버 뉴스 API에서 최대 maxPages 페이지 수집
 *   2. 항목 정규화 (HTML 제거, title_hash 계산)
 *   3. 중복 제거 (해시 + trigram 유사도, PostgreSQL 사용)
 *   4. 고유 항목 일괄 저장
 *   5. keyword.last_checked_at 갱신
 *   6. 임계값 초과 시 이메일 알림 발송
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { searchNaverNews, normalizeNaverItem } from '@/services/naverNews'
import { deduplicateBatch } from '@/lib/deduplication'
import { loadMediaSources, upsertUnknownSources } from '@/lib/mediaSources'
import { sendAlertEmail } from '@/services/email'
import type { Keyword, News, IngestionStats, NormalizedNewsItem } from '@/types'

// ─── 설정 ─────────────────────────────────────────────────────────────────

/**
 * 네이버 API 페이지당 항목 수 (최대 100)
 * Vercel 환경변수: CRON_ITEMS_PER_PAGE (기본값: 100)
 */
const ITEMS_PER_PAGE = Math.min(100, Math.max(1, parseInt(process.env.CRON_ITEMS_PER_PAGE ?? '100', 10)))

/**
 * 키워드당 한 번에 가져올 페이지 수.
 * 1페이지 × 100개 = 크론 1회 실행당 키워드별 최대 100건.
 * 네이버 API 일일 한도(25,000건)를 고려해 늘릴 때 주의하세요.
 * Vercel 환경변수: CRON_MAX_PAGES (기본값: 1)
 */
const MAX_PAGES = Math.max(1, parseInt(process.env.CRON_MAX_PAGES ?? '1', 10))

// ─── 타입 ─────────────────────────────────────────────────────────────────

interface KeywordWithUser extends Keyword {
  users: {
    id: string
    email: string
    email_alerts_enabled: boolean
  } | null
}

// ─── 키워드별 수집 ─────────────────────────────────────────────────────────

/**
 * 단일 키워드에 대한 뉴스를 수집합니다.
 * 부분 실패가 발생해도 IngestionStats를 반환합니다.
 */
export async function ingestKeyword(
  keyword: KeywordWithUser,
  adminClient: SupabaseClient,
): Promise<IngestionStats> {
  const stats: IngestionStats = {
    keyword: keyword.keyword,
    fetched: 0,
    duplicates_hash: 0,
    duplicates_sim: 0,
    inserted: 0,
    errors: [],
  }

  // ── 미디어 소스 로드 (캐시 사용) ────────────────────────────────────────
  const sources = await loadMediaSources(adminClient)

  // ── 1단계: 네이버에서 뉴스 수집 ─────────────────────────────────────────
  const rawItems: NormalizedNewsItem[] = []

  for (let page = 0; page < MAX_PAGES; page++) {
    try {
      const result = await searchNaverNews({
        query: keyword.keyword,
        display: ITEMS_PER_PAGE,
        start: page * ITEMS_PER_PAGE + 1,
        sort: 'date',
      })

      const normalized = result.items.map((item) =>
        normalizeNaverItem(item, keyword.id, keyword.user_id, sources),
      )
      rawItems.push(...normalized)

      // 가져올 수 있는 결과가 더 없으면 조기 종료
      if (result.items.length < ITEMS_PER_PAGE) break
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      stats.errors.push(`Naver API page ${page + 1}: ${msg}`)
      break
    }
  }

  stats.fetched = rawItems.length

  if (rawItems.length === 0) return stats

  // ── 1-b단계: media_sources에 없는 도메인 자동 INSERT ────────────────────
  const unknownDomains = [
    ...new Set(
      rawItems
        .filter((item) => item.original_link)
        .map((item) => {
          try {
            return new URL(item.original_link!).hostname.replace(/^www\./, '')
          } catch {
            return null
          }
        })
        .filter((h): h is string => {
          if (!h) return false
          // 이미 알고 있는 도메인은 제외
          return !Object.keys(sources.hostnames).some((known) => h.includes(known))
        }),
    ),
  ]

  await upsertUnknownSources(unknownDomains, adminClient)

  // ── 2단계: 중복 제거 ────────────────────────────────────────────────────
  let uniqueItems: NormalizedNewsItem[]

  try {
    const report = await deduplicateBatch(rawItems, keyword.user_id, adminClient)
    uniqueItems = report.unique
    stats.duplicates_hash = report.stats.duplicates_hash
    stats.duplicates_sim = report.stats.duplicates_sim
  } catch (err) {
    // 중복 제거 실패 시 전체 항목으로 진행 (수집 자체는 멈추지 않음)
    const msg = err instanceof Error ? err.message : String(err)
    stats.errors.push(`Dedup failed (proceeding without dedup): ${msg}`)
    uniqueItems = rawItems
  }

  if (uniqueItems.length === 0) return stats

  // ── 3단계: 일괄 저장 ────────────────────────────────────────────────────
  try {
    /**
     * naver_link 충돌 시 무시(ignoreDuplicates)하는 upsert를 사용합니다.
     * 중복 제거를 통과한 항목이라도 동시 실행되는 크론 잡 사이 경쟁 조건으로
     * 중복이 생길 수 있는데, 이를 조용히 건너뜁니다.
     */
    const { data: inserted, error: insertError } = await adminClient
      .from('news')
      .upsert(uniqueItems, {
        onConflict: 'naver_link',
        ignoreDuplicates: true,
      })
      .select('id')

    if (insertError) throw insertError
    stats.inserted = inserted?.length ?? 0
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    stats.errors.push(`Insert failed: ${msg}`)
    return stats
  }

  // ── 4단계: keyword.last_checked_at 갱신 ─────────────────────────────────
  await adminClient
    .from('keywords')
    .update({ last_checked_at: new Date().toISOString() })
    .eq('id', keyword.id)

  // ── 5단계: 이메일 알림 발송 ──────────────────────────────────────────────
  if (
    stats.inserted >= keyword.alert_threshold &&
    keyword.users?.email_alerts_enabled &&
    keyword.users?.email
  ) {
    try {
      // 이메일 본문에 넣을 최신 뉴스 조회
      const { data: alertNews } = await adminClient
        .from('news')
        .select('*')
        .eq('keyword_id', keyword.id)
        .eq('user_id', keyword.user_id)
        .order('pub_date', { ascending: false })
        .limit(10)

      const { data: alert } = await adminClient
        .from('alerts')
        .insert({
          user_id: keyword.user_id,
          keyword_id: keyword.id,
          news_count: stats.inserted,
          alert_type: 'email',
        })
        .select()
        .single()

      if (alert) {
        await sendAlertEmail({
          to: keyword.users.email,
          keyword,
          newsItems: (alertNews || []) as News[],
        })
        await adminClient
          .from('alerts')
          .update({ is_sent: true, sent_at: new Date().toISOString() })
          .eq('id', alert.id)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      stats.errors.push(`Alert email failed: ${msg}`)
    }
  }

  return stats
}
