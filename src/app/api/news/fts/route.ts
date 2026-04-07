/**
 * GET /api/news/fts
 *
 * 저장된 뉴스에 대한 PostgreSQL 전문 검색(Full Text Search) API.
 *
 * 쿼리 파라미터
 * ──────────────────────────────────────────────────────────
 * query        string    검색어 (websearch 구문 지원: "exact" +필수 -제외)
 * sources      string    언론사 필터 (콤마 구분 or 반복 파라미터)
 * keywordIds   string    키워드 UUID 필터 (콤마 구분)
 * datePreset   string    '1d' | '3d' | '7d' | '30d' | '90d'
 * dateFrom     string    ISO 8601 (datePreset 보다 우선)
 * dateTo       string    ISO 8601
 * isBookmarked boolean   'true' | 'false'
 * isRead       boolean   'true' | 'false'
 * sort         string    'date_desc'(기본) | 'date_asc' | 'relevance'
 * page         number    기본 1
 * limit        number    기본 20, 최대 100
 *
 * 응답 형식
 * ──────────────────────────────────────────────────────────
 * {
 *   items:           NewsSearchItem[]
 *   pagination:      SearchPagination
 *   sources:         SourceCount[]      (필터 UI용 언론사 목록)
 *   applied_filters: object
 *   query_info:      { raw_query, mode, duration_ms }
 * }
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import {
  parseSearchParams,
  toRpcArgs,
  SearchParamError,
} from '@/lib/searchParams'
import type {
  NewsSearchItem,
  SearchResponse,
  SourceCount,
} from '@/types'

export const dynamic = 'force-dynamic'

// ─── search_news() RPC가 반환하는 행 타입 ────────────────────────────────────
interface SearchNewsRow {
  id: string
  naver_link: string
  original_link: string | null
  title: string
  title_hash: string | null
  description: string | null
  pub_date: string
  source: string | null
  keyword_id: string | null
  user_id: string | null
  is_read: boolean
  is_bookmarked: boolean
  sentiment: 'positive' | 'negative' | 'neutral' | null
  created_at: string
  snippet: string | null
  rank: number
  total_count: number        // PostgreSQL BIGINT → JS number로 반환됨
}

export async function GET(request: NextRequest) {
  const t0 = Date.now()

  // ── 인증 확인 ─────────────────────────────────────────────────────────────
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // ── 쿼리 파라미터 파싱 및 유효성 검사 ────────────────────────────────────
  let params
  try {
    params = parseSearchParams(new URL(request.url).searchParams)
  } catch (err) {
    if (err instanceof SearchParamError) {
      return NextResponse.json(
        { error: err.message, field: err.field },
        { status: 400 },
      )
    }
    throw err
  }

  // ── 검색 + 언론사 목록 병렬 조회 ─────────────────────────────────────────
  const rpcArgs = toRpcArgs(params, user.id)

  const [searchResult, sourcesResult] = await Promise.all([
    // PostgreSQL RPC로 메인 검색 실행
    supabase.rpc('search_news', rpcArgs),

    // 필터 드롭다운용 언론사 목록 조회
    supabase.rpc('get_news_sources', {
      p_user_id:     user.id,
      p_date_from:   params.dateFrom  ?? null,
      p_date_to:     params.dateTo    ?? null,
      p_keyword_ids: params.keywordIds,
    }),
  ])

  if (searchResult.error) {
    console.error('[fts] search_news RPC 오류:', searchResult.error)
    return NextResponse.json(
      { error: 'Search failed', detail: searchResult.error.message },
      { status: 500 },
    )
  }

  // ── 응답 데이터 구성 ──────────────────────────────────────────────────────
  const rows = (searchResult.data ?? []) as SearchNewsRow[]
  const totalCount = rows[0]?.total_count ?? 0
  const totalPages = Math.ceil(totalCount / params.limit)

  const items: NewsSearchItem[] = rows.map(({ total_count: _, ...row }) => ({
    ...row,
    rank: row.rank ?? 0,
    snippet: row.snippet ?? null,
  }))

  const sources: SourceCount[] = ((sourcesResult.data ?? []) as SourceCount[])

  // 검색 모드 결정 (query_info 용)
  const queryMode =
    params.query === ''
      ? 'none'
      : params.query.length < 2
        ? 'ilike'
        : 'fts'

  const response: SearchResponse = {
    items,
    pagination: {
      page:        params.page,
      limit:       params.limit,
      total:       Number(totalCount),
      total_pages: totalPages,
      has_next:    params.page < totalPages,
      has_prev:    params.page > 1,
      offset:      (params.page - 1) * params.limit,
    },
    sources,
    applied_filters: {
      query:       params.query,
      sources:     params.sources,
      keywordIds:  params.keywordIds,
      dateFrom:    params.dateFrom,
      dateTo:      params.dateTo,
      datePreset:  params.datePreset,
      isBookmarked: params.isBookmarked,
      isRead:      params.isRead,
      sortBy:      params.sortBy,
    },
    query_info: {
      raw_query:   params.query,
      mode:        queryMode,
      duration_ms: Date.now() - t0,
    },
  }

  return NextResponse.json(response, {
    headers: {
      // 30초간 캐시 허용 (오래된 결과도 60초까지 허용)
      'Cache-Control': 'private, max-age=30, stale-while-revalidate=60',
    },
  })
}
