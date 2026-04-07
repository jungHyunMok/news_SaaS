import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
import { createAdminClient } from '@/lib/supabase/admin'
import { searchNaverNews, normalizeNaverItem } from '@/services/naverNews'
import { searchGoogleNews, normalizeGoogleItem } from '@/services/googleNews'
import { loadMediaSources } from '@/lib/mediaSources'
import type { NormalizedNewsItem } from '@/types'

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const query = searchParams.get('query')
    const sort = (searchParams.get('sort') || 'date') as 'date' | 'sim'
    const keywordId = searchParams.get('keywordId') || undefined

    if (!query?.trim()) {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 })
    }

    // ── 미디어 소스 로드 + 네이버·구글 동시 수집 ─────────────────────────
    const adminClient = createAdminClient()
    const [sources, naverResult, googleItems] = await Promise.all([
      loadMediaSources(adminClient),
      searchNaverNews({ query, display: 20, sort }).catch((err) => {
        console.error('[search] 네이버 수집 실패:', err)
        return null
      }),
      searchGoogleNews(query, 20).catch((err) => {
        console.error('[search] 구글 수집 실패:', err)
        return null
      }),
    ])

    // ── 결과 정규화 ──────────────────────────────────────────────────────
    const allItems: NormalizedNewsItem[] = []

    if (naverResult) {
      allItems.push(
        ...naverResult.items.map((item) =>
          normalizeNaverItem(item, keywordId, user.id, sources),
        ),
      )
    }

    if (googleItems) {
      allItems.push(
        ...googleItems.map((item) =>
          normalizeGoogleItem(item, keywordId, user.id),
        ),
      )
    }

    // ── 병합된 결과를 pub_date 내림차순 정렬 ────────────────────────────
    allItems.sort((a, b) => new Date(b.pub_date).getTime() - new Date(a.pub_date).getTime())

    // ── 배치 내 title_hash 기준 중복 제거 ────────────────────────────────
    const seenHashes = new Set<string>()
    const rawItems = allItems.filter((item) => {
      if (seenHashes.has(item.title_hash)) return false
      seenHashes.add(item.title_hash)
      return true
    })

    if (rawItems.length === 0) {
      return NextResponse.json({ items: [], total: 0 })
    }

    // ── DB에 이미 있는 title_hash 확인 ───────────────────────────────────
    // upsert 충돌을 방지하고, 기존 기사는 저장된 naver_link로 조회하기 위함
    const titleHashes = rawItems.map((i) => i.title_hash).filter(Boolean)
    const { data: existingRows } = await adminClient
      .from('news')
      .select('naver_link, title_hash')
      .in('title_hash', titleHashes)

    // title_hash → 저장된 naver_link 매핑 (해시 중복 기사 처리용)
    const hashToStoredLink = new Map<string, string>(
      existingRows?.map((r) => [r.title_hash, r.naver_link]) ?? [],
    )

    // ── DB에 없는 신규 기사만 INSERT ─────────────────────────────────────
    const toInsert = rawItems.filter((i) => !hashToStoredLink.has(i.title_hash))
    if (toInsert.length > 0) {
      const { error: saveError } = await adminClient
        .from('news')
        .upsert(toInsert, { onConflict: 'naver_link', ignoreDuplicates: true })
      if (saveError) {
        console.error('[search] 저장 오류:', saveError)
      }
    }

    // ── 조회할 링크 목록 수집 (신규 + 기존 저장 링크) ─────────────────────
    // 해시 중복 기사는 저장된 naver_link를 사용해야 DB에서 찾을 수 있음
    const fetchLinks = [...new Set(
      rawItems.map((i) => hashToStoredLink.get(i.title_hash) ?? i.naver_link),
    )]

    const { data: newsItems, error: fetchError } = await adminClient
      .from('news')
      .select('*')
      .in('naver_link', fetchLinks)
      .order('pub_date', { ascending: false })

    if (fetchError) {
      console.error('[search] 조회 오류:', fetchError)
    }

    return NextResponse.json({
      items: newsItems ?? [],
      total: (naverResult?.total ?? 0) + (googleItems?.length ?? 0),
    })
  } catch (error) {
    console.error('[search] 오류:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 },
    )
  }
}
