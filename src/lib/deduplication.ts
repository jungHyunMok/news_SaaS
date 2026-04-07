/**
 * 중복 뉴스 제거 유틸리티
 *
 * 1단계 - 제목 해시 : 정규화된 제목의 SHA-256 해시 (완전 일치 검사)
 * 2단계 - 유사도 검사 : Trigram Jaccard 유사도 (JS 사전 필터)
 *                      최종 판별은 pg_trgm GIN 인덱스를 사용하는
 *                      PostgreSQL check_similar_news() RPC에서 수행
 */

import { createHash } from 'crypto'

// ─── 상수 ────────────────────────────────────────────────────────────────────

/** 유사도 임계값 (0~1). 이 값 이상이면 중복으로 처리합니다. */
export const SIMILARITY_THRESHOLD = 0.82

/** 유사도 비교 대상 기간 (최근 N일 이내 뉴스만 비교) */
export const SIMILARITY_LOOKBACK_DAYS = 7

// ─── 제목 정규화 ─────────────────────────────────────────────────────────────

/**
 * 해시 및 유사도 비교에 사용하는 제목 정규화 함수.
 * - 소문자 변환
 * - 공백 문자(줄바꿈, NBSP, 제로폭 공백 등) 통일
 * - 한글·영숫자 외 특수문자 제거
 */
export function normalizeTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u200b\u00a0\s]+/g, ' ')          // 공백 문자 통일
    .replace(/[^\w\s가-힣ㄱ-ㅎㅏ-ㅣ]/g, '')      // 특수문자 제거 (한글·영숫자 유지)
    .trim()
}

// ─── 해시 (1단계) ────────────────────────────────────────────────────────────

/**
 * 정규화된 제목의 SHA-256 해시값을 반환합니다.
 * 완전 중복 기사를 빠르게 걸러내는 지문으로 사용합니다.
 */
export function hashTitle(title: string): string {
  return createHash('sha256').update(normalizeTitle(title)).digest('hex')
}

// ─── Trigram 유틸리티 (2단계 - JS 사전 필터) ────────────────────────────────

/**
 * 문자열의 모든 3글자 trigram 집합을 만듭니다.
 * pg_trgm과 동일한 방식으로 앞뒤에 공백 2개를 패딩합니다.
 */
function buildTrigrams(s: string): Set<string> {
  const padded = `  ${s}  `
  const trigrams = new Set<string>()
  for (let i = 0; i < padded.length - 2; i++) {
    trigrams.add(padded.slice(i, i + 3))
  }
  return trigrams
}

/**
 * 두 문자열의 trigram Jaccard 유사도를 계산합니다.
 * PostgreSQL의 similarity() 함수와 동일한 방식이며, 결과값 범위는 0~1입니다.
 */
export function trigramSimilarity(a: string, b: string): number {
  const ta = buildTrigrams(normalizeTitle(a))
  const tb = buildTrigrams(normalizeTitle(b))

  let intersection = 0
  for (const t of ta) {
    if (tb.has(t)) intersection++
  }

  const union = ta.size + tb.size - intersection
  return union === 0 ? 1 : intersection / union
}

/**
 * JS 사전 필터: 후보 제목 목록에서 기존 제목과 너무 유사한 항목의 인덱스를 반환합니다.
 *
 * O(후보 수 × 기존 수)로 동작하므로 DB 조회 전 빠른 사전 필터로만 사용합니다.
 * 최종 중복 판별은 PostgreSQL에서 수행합니다.
 */
export function findSimilarIndices(
  candidates: string[],
  existing: string[],
  threshold = SIMILARITY_THRESHOLD,
): Set<number> {
  const duplicateIndices = new Set<number>()

  for (let i = 0; i < candidates.length; i++) {
    for (const existingTitle of existing) {
      if (trigramSimilarity(candidates[i], existingTitle) >= threshold) {
        duplicateIndices.add(i)
        break
      }
    }
  }

  return duplicateIndices
}

// ─── DB 배치 중복 제거 (Supabase RPC 호출) ──────────────────────────────────

import type { SupabaseClient } from '@supabase/supabase-js'
import type { NormalizedNewsItem, DeduplicationResult } from '@/types'

export interface DeduplicationReport {
  unique: NormalizedNewsItem[]
  duplicates: Array<NormalizedNewsItem & { dup_reason: string }>
  stats: {
    total: number
    duplicates_hash: number
    duplicates_sim: number
    unique: number
  }
}

/**
 * 정규화된 뉴스 배치에 대한 전체 중복 제거 파이프라인.
 *
 * 1. 각 항목의 title_hash 계산
 * 2. PostgreSQL check_similar_news() RPC 호출:
 *    a. 해시 완전 일치 검사 (인덱스로 O(1) 조회)
 *    b. 최근 N일 뉴스와 trigram 유사도 검사 (GIN 인덱스 사용)
 * 3. 고유 항목과 통계 반환
 */
export async function deduplicateBatch(
  items: NormalizedNewsItem[],
  userId: string,
  adminClient: SupabaseClient,
): Promise<DeduplicationReport> {
  if (items.length === 0) {
    return {
      unique: [],
      duplicates: [],
      stats: { total: 0, duplicates_hash: 0, duplicates_sim: 0, unique: 0 },
    }
  }

  const titles = items.map((item) => normalizeTitle(item.title))
  const hashes = items.map((item) => item.title_hash)

  // PostgreSQL RPC 호출 — GIN 인덱스 기반 최종 중복 판별
  const { data: results, error } = await adminClient.rpc('check_similar_news', {
    p_user_id: userId,
    p_titles: titles,
    p_hashes: hashes,
    p_sim_threshold: SIMILARITY_THRESHOLD,
    p_lookback_days: SIMILARITY_LOOKBACK_DAYS,
  }) as { data: DeduplicationResult[] | null; error: unknown }

  if (error) {
    // RPC 실패 시 해시 단독 중복 제거로 폴백 (naver_link UNIQUE 제약이 최종 보호막)
    console.warn('[dedup] check_similar_news RPC 호출 실패, 해시 단독 중복 제거로 전환:', error)
    return hashOnlyFallback(items)
  }

  const dupMap = new Map<number, DeduplicationResult>()
  for (const row of results ?? []) {
    if (row.is_duplicate) dupMap.set(row.idx, row)
  }

  const unique: NormalizedNewsItem[] = []
  const duplicates: Array<NormalizedNewsItem & { dup_reason: string }> = []
  let duplicates_hash = 0
  let duplicates_sim = 0

  items.forEach((item, idx) => {
    const dup = dupMap.get(idx)
    if (dup) {
      duplicates.push({ ...item, dup_reason: dup.dup_reason })
      if (dup.dup_reason === 'hash') duplicates_hash++
      else duplicates_sim++
    } else {
      unique.push(item)
    }
  })

  return {
    unique,
    duplicates,
    stats: {
      total: items.length,
      duplicates_hash,
      duplicates_sim,
      unique: unique.length,
    },
  }
}

/** RPC를 사용할 수 없을 때의 폴백: 해시 일치만으로 중복 제거 */
function hashOnlyFallback(items: NormalizedNewsItem[]): DeduplicationReport {
  const seen = new Set<string>()
  const unique: NormalizedNewsItem[] = []
  const duplicates: Array<NormalizedNewsItem & { dup_reason: string }> = []

  for (const item of items) {
    if (seen.has(item.title_hash)) {
      duplicates.push({ ...item, dup_reason: 'hash' })
    } else {
      seen.add(item.title_hash)
      unique.push(item)
    }
  }

  return {
    unique,
    duplicates,
    stats: {
      total: items.length,
      duplicates_hash: duplicates.length,
      duplicates_sim: 0,
      unique: unique.length,
    },
  }
}
