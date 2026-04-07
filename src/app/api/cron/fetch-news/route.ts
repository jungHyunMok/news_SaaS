/**
 * 크론 작업: /api/cron/fetch-news
 *
 * 실행 주기 : 10분마다  —  vercel.json schedule: "*/10 * * * *"
 * 인증     : CRON_SECRET 환경변수를 사용한 Bearer 토큰
 *            (Vercel이 크론 작업 실행 시 Authorization 헤더를 자동으로 설정)
 *
 * 처리 파이프라인 (키워드별):
 *   네이버 API 수집 → 정규화 → 중복 제거 (해시 + trigram) → DB 저장 → 이메일 알림
 */

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { ingestKeyword } from '@/services/newsIngestion'
import type { CronJobResult, Keyword } from '@/types'

export const maxDuration = 60   // Vercel Serverless 최대 실행 시간 (초)
export const dynamic = 'force-dynamic'

interface KeywordWithUser extends Keyword {
  users: {
    id: string
    email: string
    email_alerts_enabled: boolean
  } | null
}

export async function GET(request: NextRequest) {
  // ── 크론 활성화 여부 확인 ─────────────────────────────────────────────────
  // Vercel 환경변수 CRON_ENABLED=false 로 설정하면 실행 없이 즉시 반환
  if (process.env.CRON_ENABLED === 'false') {
    return NextResponse.json({ message: 'Cron disabled via CRON_ENABLED env', skipped: true })
  }

  // ── 인증 확인 ────────────────────────────────────────────────────────────
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const startedAt = Date.now()
  const adminClient = createAdminClient()

  // ── 활성 키워드 불러오기 ──────────────────────────────────────────────────
  const { data: keywords, error: kwError } = await adminClient
    .from('keywords')
    .select('*, users(id, email, email_alerts_enabled)')
    .eq('is_active', true)
    .order('last_checked_at', { ascending: true, nullsFirst: true })

  if (kwError) {
    console.error('[cron] 키워드 불러오기 실패:', kwError)
    return NextResponse.json({ error: 'Failed to load keywords' }, { status: 500 })
  }

  if (!keywords?.length) {
    return NextResponse.json({ message: 'No active keywords', processed_at: new Date().toISOString() })
  }

  // ── 키워드 순차 처리 (네이버 API 속도 제한 준수) ─────────────────────────
  const ingestionStats = []

  for (const keyword of keywords as KeywordWithUser[]) {
    const stats = await ingestKeyword(keyword, adminClient)
    ingestionStats.push(stats)

    if (stats.errors.length > 0) {
      console.error(`[cron] 키워드 "${keyword.keyword}" 처리 중 오류:`, stats.errors)
    } else {
      console.log(
        `[cron] "${keyword.keyword}" — ` +
        `fetched=${stats.fetched} ` +
        `dup_hash=${stats.duplicates_hash} ` +
        `dup_sim=${stats.duplicates_sim} ` +
        `inserted=${stats.inserted}`,
      )
    }
  }

  // ── 전체 집계 ─────────────────────────────────────────────────────────────
  const result: CronJobResult = {
    processed_keywords: ingestionStats.length,
    total_fetched: ingestionStats.reduce((s, r) => s + r.fetched, 0),
    total_duplicates: ingestionStats.reduce(
      (s, r) => s + r.duplicates_hash + r.duplicates_sim,
      0,
    ),
    total_inserted: ingestionStats.reduce((s, r) => s + r.inserted, 0),
    stats: ingestionStats,
    processed_at: new Date().toISOString(),
    duration_ms: Date.now() - startedAt,
  }

  console.log(
    `[cron] 완료 — keywords=${result.processed_keywords} ` +
    `fetched=${result.total_fetched} ` +
    `duplicates=${result.total_duplicates} ` +
    `inserted=${result.total_inserted} ` +
    `(${result.duration_ms}ms)`,
  )

  return NextResponse.json(result)
}
