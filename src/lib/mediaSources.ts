/**
 * 미디어 소스 로더 (서버 전용)
 *
 * `media_sources` DB 테이블에서 hostname/subdomain → 언론사명 매핑을 불러와
 * 5분간 메모리에 캐시합니다.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

export interface MediaSourcesMap {
  hostnames: Record<string, string>
  subdomains: Record<string, string>
}

const EMPTY_MAP: MediaSourcesMap = { hostnames: {}, subdomains: {} }

let cache: MediaSourcesMap | null = null
let cacheExpiresAt = 0
const CACHE_TTL_MS = 5 * 60 * 1000 // 캐시 유효시간: 5분

export async function loadMediaSources(adminClient: SupabaseClient): Promise<MediaSourcesMap> {
  // 캐시가 유효하면 DB 조회 없이 바로 반환
  if (cache && Date.now() < cacheExpiresAt) return cache

  const { data, error } = await adminClient
    .from('media_sources')
    .select('domain, match_type, publisher_name')

  if (error || !data) {
    console.warn('[mediaSources] DB에서 미디어 소스를 불러오는 데 실패했습니다:', error)
    return cache ?? EMPTY_MAP
  }

  const hostnames: Record<string, string> = {}
  const subdomains: Record<string, string> = {}

  for (const row of data) {
    if (row.match_type === 'hostname') {
      hostnames[row.domain] = row.publisher_name
    } else {
      subdomains[row.domain] = row.publisher_name
    }
  }

  cache = { hostnames, subdomains }
  cacheExpiresAt = Date.now() + CACHE_TTL_MS
  return cache
}

/** 인메모리 캐시를 초기화합니다 (DB 변경 후 호출) */
export function invalidateMediaSourcesCache(): void {
  cache = null
  cacheExpiresAt = 0
}

/**
 * media_sources 테이블에 없는 도메인을 자동으로 INSERT합니다.
 * ignoreDuplicates 옵션으로 동시 실행 시 중복 삽입을 방지합니다.
 * publisher_name은 도메인명으로 초기 저장되며, 나중에 수동으로 수정할 수 있습니다.
 */
export async function upsertUnknownSources(
  domains: string[],
  adminClient: SupabaseClient,
): Promise<void> {
  if (domains.length === 0) return

  const rows = domains.map((domain) => ({
    domain,
    match_type: 'hostname',
    publisher_name: domain, // 초기값은 도메인명, 추후 수동 수정 가능
  }))

  const { error } = await adminClient
    .from('media_sources')
    .upsert(rows, { onConflict: 'domain', ignoreDuplicates: true })

  if (error) {
    console.warn('[mediaSources] 알 수 없는 소스 저장에 실패했습니다:', error)
    return
  }

  // DB에 새 데이터가 추가됐으므로 캐시 초기화
  invalidateMediaSourcesCache()
}
