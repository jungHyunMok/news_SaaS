/**
 * 검색 쿼리 파라미터 파싱 및 유효성 검사.
 * API 라우트를 깔끔하게 유지하기 위해 이 파일에서 중앙 관리합니다.
 */

import type { SearchParams, SortBy, DatePreset } from '@/types'

// ─── 제약 조건 ───────────────────────────────────────────────────────────────

export const MAX_LIMIT = 100
export const DEFAULT_LIMIT = 20
export const MAX_SOURCES = 50
export const MAX_KEYWORD_IDS = 50
const VALID_SORTS: SortBy[] = ['date_desc', 'date_asc', 'relevance']
const VALID_PRESETS: DatePreset[] = ['1d', '3d', '7d', '30d', '90d']

// ─── 날짜 프리셋 변환 ────────────────────────────────────────────────────────

const PRESET_DAYS: Record<DatePreset, number> = {
  '1d': 1,
  '3d': 3,
  '7d': 7,
  '30d': 30,
  '90d': 90,
}

export function resolveDatePreset(preset: DatePreset): { dateFrom: string; dateTo: string } {
  const now = new Date()
  const from = new Date(now)
  from.setDate(from.getDate() - PRESET_DAYS[preset])
  return {
    dateFrom: from.toISOString(),
    dateTo: now.toISOString(),
  }
}

// ─── 에러 클래스 ─────────────────────────────────────────────────────────────

export class SearchParamError extends Error {
  constructor(
    public readonly field: string,
    message: string,
  ) {
    super(message)
    this.name = 'SearchParamError'
  }
}

// ─── 파서 ────────────────────────────────────────────────────────────────────

/**
 * URLSearchParams를 파싱해서 유효성 검사된 SearchParams 객체로 반환합니다.
 * 유효하지 않은 값이 있으면 SearchParamError를 던집니다.
 */
export function parseSearchParams(sp: URLSearchParams): SearchParams {
  // ── 검색어 ───────────────────────────────────────────────────────────────
  const query = (sp.get('query') ?? '').trim()
  if (query.length > 500) {
    throw new SearchParamError('query', 'query must be ≤ 500 characters')
  }

  // ── 언론사 필터 (콤마 구분 또는 파라미터 반복 허용) ──────────────────────
  const rawSources = [
    ...sp.getAll('source'),
    ...(sp.get('sources') ?? '').split(',').filter(Boolean),
  ]
  const sources = [...new Set(rawSources.map((s) => s.trim()).filter(Boolean))]
  if (sources.length > MAX_SOURCES) {
    throw new SearchParamError('sources', `sources must be ≤ ${MAX_SOURCES} items`)
  }

  // ── 키워드 ID 필터 ────────────────────────────────────────────────────────
  const rawKwIds = [
    ...sp.getAll('keywordId'),
    ...(sp.get('keywordIds') ?? '').split(',').filter(Boolean),
  ]
  const keywordIds = [...new Set(rawKwIds.map((s) => s.trim()).filter(Boolean))]
  if (keywordIds.length > MAX_KEYWORD_IDS) {
    throw new SearchParamError('keywordIds', `keywordIds must be ≤ ${MAX_KEYWORD_IDS} items`)
  }

  // ── 날짜 프리셋 ───────────────────────────────────────────────────────────
  const presetRaw = sp.get('datePreset')
  const datePreset =
    presetRaw && VALID_PRESETS.includes(presetRaw as DatePreset)
      ? (presetRaw as DatePreset)
      : null

  // ── 직접 날짜 범위 지정 (프리셋보다 우선) ────────────────────────────────
  let dateFrom: string | null = sp.get('dateFrom')
  let dateTo: string | null = sp.get('dateTo')

  if (dateFrom && isNaN(Date.parse(dateFrom))) {
    throw new SearchParamError('dateFrom', 'dateFrom must be a valid ISO 8601 date string')
  }
  if (dateTo && isNaN(Date.parse(dateTo))) {
    throw new SearchParamError('dateTo', 'dateTo must be a valid ISO 8601 date string')
  }

  // 날짜 직접 지정이 없을 때만 프리셋 적용
  if (datePreset && !dateFrom && !dateTo) {
    const resolved = resolveDatePreset(datePreset)
    dateFrom = resolved.dateFrom
    dateTo = resolved.dateTo
  }

  // dateFrom이 dateTo보다 이후면 오류
  if (dateFrom && dateTo && new Date(dateFrom) > new Date(dateTo)) {
    throw new SearchParamError('dateFrom', 'dateFrom must be before dateTo')
  }

  // ── 불리언 플래그 ─────────────────────────────────────────────────────────
  function parseBool(key: string): boolean | null {
    const v = sp.get(key)
    if (v === null) return null
    if (v === 'true') return true
    if (v === 'false') return false
    throw new SearchParamError(key, `${key} must be 'true' or 'false'`)
  }

  const isBookmarked = parseBool('isBookmarked')
  const isRead = parseBool('isRead')

  // ── 정렬 방식 ─────────────────────────────────────────────────────────────
  const sortRaw = sp.get('sort') ?? sp.get('sortBy') ?? 'date_desc'
  if (!VALID_SORTS.includes(sortRaw as SortBy)) {
    throw new SearchParamError(
      'sort',
      `sort must be one of: ${VALID_SORTS.join(', ')}`,
    )
  }
  // 검색어가 없는데 'relevance'를 요청하면 'date_desc'로 대체
  const sortBy: SortBy =
    sortRaw === 'relevance' && !query ? 'date_desc' : (sortRaw as SortBy)

  // ── 페이지네이션 ──────────────────────────────────────────────────────────
  const pageRaw = Number(sp.get('page') ?? '1')
  const limitRaw = Number(sp.get('limit') ?? String(DEFAULT_LIMIT))

  if (!Number.isInteger(pageRaw) || pageRaw < 1) {
    throw new SearchParamError('page', 'page must be a positive integer')
  }
  if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > MAX_LIMIT) {
    throw new SearchParamError('limit', `limit must be between 1 and ${MAX_LIMIT}`)
  }

  return {
    query,
    sources,
    keywordIds,
    dateFrom,
    dateTo,
    datePreset,
    isBookmarked,
    isRead,
    sortBy,
    page: pageRaw,
    limit: limitRaw,
  }
}

// ─── RPC 인자 변환 ───────────────────────────────────────────────────────────

/** SearchParams를 search_news() RPC가 요구하는 형태로 변환합니다. */
export function toRpcArgs(params: SearchParams, userId: string) {
  const offset = (params.page - 1) * params.limit

  return {
    p_user_id:       userId,
    p_query:         params.query,
    p_sources:       params.sources,
    p_keyword_ids:   params.keywordIds,
    p_date_from:     params.dateFrom  ?? null,
    p_date_to:       params.dateTo    ?? null,
    p_is_bookmarked: params.isBookmarked,
    p_is_read:       params.isRead,
    p_sort_by:       params.sortBy,
    p_limit:         params.limit,
    p_offset:        offset,
  }
}
