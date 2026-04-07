/**
 * GET /api/news/sources
 *
 * 로그인한 사용자의 뉴스에서 언론사별 기사 수를 반환합니다.
 * 언론사 필터 UI를 구성할 때 사용합니다.
 *
 * 쿼리 파라미터
 * ────────────────────────────
 * dateFrom    ISO 8601  (선택)
 * dateTo      ISO 8601  (선택)
 * datePreset  string    '1d' | '3d' | '7d' | '30d' | '90d'
 * keywordIds  string    콤마 구분 UUID 목록 (선택)
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { resolveDatePreset } from '@/lib/searchParams'
import type { DatePreset, SourceCount } from '@/types'

export const dynamic = 'force-dynamic'

const VALID_PRESETS = ['1d', '3d', '7d', '30d', '90d']

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const sp = new URL(request.url).searchParams

  // 날짜 범위 결정 (parseSearchParams와 동일한 로직)
  const preset = sp.get('datePreset')
  let dateFrom = sp.get('dateFrom') ?? null
  let dateTo = sp.get('dateTo') ?? null

  if (preset && VALID_PRESETS.includes(preset) && !dateFrom && !dateTo) {
    const resolved = resolveDatePreset(preset as DatePreset)
    dateFrom = resolved.dateFrom
    dateTo = resolved.dateTo
  }

  const keywordIds = (sp.get('keywordIds') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  const { data, error } = await supabase.rpc('get_news_sources', {
    p_user_id:     user.id,
    p_date_from:   dateFrom,
    p_date_to:     dateTo,
    p_keyword_ids: keywordIds,
  })

  if (error) {
    console.error('[sources] RPC 오류:', error)
    return NextResponse.json({ error: 'Failed to fetch sources' }, { status: 500 })
  }

  return NextResponse.json(
    { sources: (data ?? []) as SourceCount[] },
    { headers: { 'Cache-Control': 'private, max-age=60, stale-while-revalidate=120' } },
  )
}
