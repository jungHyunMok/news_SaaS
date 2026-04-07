'use client'
import { useState, useCallback } from 'react'
import { User } from '@supabase/supabase-js'
import { Keyword, News, DashboardStats } from '@/types'
import { Tag, Newspaper, FileText } from 'lucide-react'
import { cn } from '@/lib/utils'
import Topbar from '@/components/layout/Topbar'
import MetricCards from '@/components/dashboard/MetricCards'
import SearchToolbar from '@/components/dashboard/SearchToolbar'
import KeywordPanel from '@/components/keywords/KeywordPanel'
import NewsList from '@/components/news/NewsList'
import NewsDetail from '@/components/news/NewsDetail'

interface Props {
  user: User
  initialKeywords: Keyword[]
  initialStats: DashboardStats
}

// 모바일 하단 탭 패널
type MobilePanel = 'keywords' | 'news' | 'detail'

const TABS: { id: MobilePanel; label: string; icon: typeof Tag }[] = [
  { id: 'keywords', label: '키워드', icon: Tag },
  { id: 'news',     label: '뉴스목록', icon: Newspaper },
  { id: 'detail',   label: '상세보기', icon: FileText },
]

export default function DashboardClient({ user, initialKeywords, initialStats }: Props) {
  const [keywords, setKeywords]         = useState<Keyword[]>(initialKeywords)
  const [stats]                         = useState<DashboardStats>(initialStats)
  const [newsList, setNewsList]         = useState<News[]>([])
  const [selectedNews, setSelectedNews] = useState<News | null>(null)
  const [selectedKeyword, setSelectedKeyword] = useState<string | null>(null)
  const [searchQuery, setSearchQuery]   = useState('')
  const [isLoading, setIsLoading]       = useState(false)
  const [filterSort, setFilterSort]     = useState<'date' | 'sim'>('date')
  const [filterPeriod, setFilterPeriod] = useState('all')
  const [mobilePanel, setMobilePanel]   = useState<MobilePanel>('keywords')

  const fetchNews = useCallback(async (query: string, keywordId?: string) => {
    if (!query.trim()) return
    setIsLoading(true)
    try {
      const params = new URLSearchParams({ query, sort: filterSort })
      if (keywordId) params.set('keywordId', keywordId)
      const res = await fetch(`/api/news/search?${params}`)
      if (!res.ok) throw new Error('검색 실패')
      const data = await res.json()
      setNewsList(data.items || [])
      // 뉴스 검색 후 모바일에서 뉴스 목록 탭으로 자동 전환
      setMobilePanel('news')
    } catch (err) {
      console.error(err)
    } finally {
      setIsLoading(false)
    }
  }, [filterSort])

  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query)
    setSelectedKeyword(null)
    fetchNews(query)
  }, [fetchNews])

  const handleKeywordSelect = useCallback((keyword: Keyword) => {
    setSelectedKeyword(keyword.id)
    setSearchQuery(keyword.keyword)
    fetchNews(keyword.keyword, keyword.id)
  }, [fetchNews])

  const handleNewsSelect = useCallback((news: News) => {
    setSelectedNews(news)
    // 모바일에서 뉴스 선택 시 상세 탭으로 자동 전환
    setMobilePanel('detail')
  }, [])

  return (
    <div className="w-full min-h-screen">
      {/* 페이지 컨테이너 — 모바일은 하단 탭바 공간 확보를 위해 pb 추가 */}
      <div
        className="flex flex-col gap-3 md:gap-4 px-3 md:px-0 pb-24 lg:pb-8 pt-3"
        style={{ width: 'min(1700px, calc(100vw - 0px))', margin: '0 auto' }}
      >
        {/* Topbar */}
        <div className="px-0 md:px-0">
          <Topbar user={user} onSearch={handleSearch} searchValue={searchQuery} />
        </div>

        {/* Metric Cards */}
        <MetricCards stats={stats} />

        {/* Search Toolbar */}
        <SearchToolbar
          onSearch={handleSearch}
          sort={filterSort}
          onSortChange={setFilterSort}
          period={filterPeriod}
          onPeriodChange={setFilterPeriod}
        />

        {/* ── 데스크탑 3컬럼 레이아웃 ─────────────────────────────── */}
        <div className="hidden lg:grid gap-4 items-start"
          style={{ gridTemplateColumns: '300px minmax(390px, 1.05fr) minmax(430px, 1.15fr)' }}
        >
          <KeywordPanel
            keywords={keywords}
            selectedKeywordId={selectedKeyword}
            onKeywordSelect={handleKeywordSelect}
            onKeywordsChange={setKeywords}
            userId={user.id}
          />
          <NewsList
            items={newsList}
            isLoading={isLoading}
            selectedId={selectedNews?.id || null}
            onSelect={handleNewsSelect}
          />
          <NewsDetail news={selectedNews} />
        </div>

        {/* ── 태블릿 2컬럼 레이아웃 (md ~ lg) ────────────────────── */}
        <div className="hidden md:grid lg:hidden gap-4 items-start grid-cols-[280px_1fr]">
          <KeywordPanel
            keywords={keywords}
            selectedKeywordId={selectedKeyword}
            onKeywordSelect={handleKeywordSelect}
            onKeywordsChange={setKeywords}
            userId={user.id}
          />
          <div className="flex flex-col gap-4">
            <NewsList
              items={newsList}
              isLoading={isLoading}
              selectedId={selectedNews?.id || null}
              onSelect={handleNewsSelect}
            />
            {selectedNews && <NewsDetail news={selectedNews} />}
          </div>
        </div>

        {/* ── 모바일 단일 패널 (< md) ─────────────────────────────── */}
        <div className="md:hidden">
          {mobilePanel === 'keywords' && (
            <KeywordPanel
              keywords={keywords}
              selectedKeywordId={selectedKeyword}
              onKeywordSelect={handleKeywordSelect}
              onKeywordsChange={setKeywords}
              userId={user.id}
            />
          )}
          {mobilePanel === 'news' && (
            <NewsList
              items={newsList}
              isLoading={isLoading}
              selectedId={selectedNews?.id || null}
              onSelect={handleNewsSelect}
            />
          )}
          {mobilePanel === 'detail' && (
            <NewsDetail news={selectedNews} />
          )}
        </div>
      </div>

      {/* ── 모바일 하단 탭 네비게이션 ─────────────────────────────── */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 border-t border-[rgba(148,163,184,0.16)]"
        style={{
          background: 'linear-gradient(180deg, rgba(9,13,27,0.96), rgba(11,16,32,0.98))',
          backdropFilter: 'blur(20px)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        <div className="flex items-stretch h-16">
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = mobilePanel === id
            // 상세보기 탭에 뉴스 선택됨 표시
            const hasBadge = id === 'detail' && selectedNews !== null
            return (
              <button
                key={id}
                onClick={() => setMobilePanel(id)}
                className={cn(
                  'flex-1 flex flex-col items-center justify-center gap-1 text-xs font-bold transition-all duration-200 relative',
                  isActive ? 'text-[#22d3ee]' : 'text-[#94a3b8]',
                )}
              >
                {/* Active indicator bar */}
                {isActive && (
                  <span
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full"
                    style={{ background: '#22d3ee', boxShadow: '0 0 8px rgba(34,211,238,0.6)' }}
                  />
                )}
                <div className="relative">
                  <Icon
                    size={20}
                    style={isActive ? { filter: 'drop-shadow(0 0 4px rgba(34,211,238,0.5))' } : undefined}
                  />
                  {/* Badge for detail tab when news is selected */}
                  {hasBadge && !isActive && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#22d3ee]" />
                  )}
                </div>
                <span className="text-[10px] leading-none">{label}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
