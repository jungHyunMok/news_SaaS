'use client'
import { News } from '@/types'
import { formatRelativeDate, truncateText } from '@/lib/utils'
import { Loader2, Newspaper, Bookmark, BookmarkCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { useState, useEffect } from 'react'
import { useMediaSources } from '@/hooks/useMediaSources'

interface Props {
  items: News[]
  isLoading: boolean
  selectedId: string | null
  onSelect: (news: News) => void
}

export default function NewsList({ items, isLoading, selectedId, onSelect }: Props) {
  const [localItems, setLocalItems] = useState<News[]>(items)
  const supabase = createClient()
  const resolveSourceName = useMediaSources()

  useEffect(() => { setLocalItems(items) }, [items])

  async function toggleBookmark(news: News, e: React.MouseEvent) {
    e.stopPropagation()
    if (!news.id) return
    const { data } = await supabase
      .from('news')
      .update({ is_bookmarked: !news.is_bookmarked })
      .eq('id', news.id)
      .select()
      .single()
    if (data) setLocalItems((prev) => prev.map((n) => (n.id === news.id ? data : n)))
  }

  async function markAsRead(news: News) {
    onSelect(news)
    if (news.is_read || !news.id) return
    const { data } = await supabase
      .from('news')
      .update({ is_read: true })
      .eq('id', news.id)
      .select()
      .single()
    if (data) setLocalItems((prev) => prev.map((n) => (n.id === news.id ? data : n)))
  }

  return (
    <div className="panel p-[18px] flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-black tracking-tight flex items-center gap-2">
            <Newspaper size={16} className="text-[#818cf8]" />
            기사 목록
          </h3>
          <p className="text-xs text-[#94a3b8] mt-1">
            {isLoading ? '검색 중...' : `${localItems.length}건`}
          </p>
        </div>
        <span
          className="px-3 py-1 rounded-full text-xs font-bold border border-[rgba(148,163,184,0.16)] text-[#94a3b8]"
          style={{ background: 'rgba(15,23,42,0.56)' }}
        >
          최신순
        </span>
      </div>

      {/* List — 모바일은 자연 스크롤 / lg 이상에서 vh 기반 고정 높이 */}
      <div className="flex flex-col gap-3 overflow-y-auto pr-1 lg:max-h-[calc(100vh-290px)]">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={32} className="animate-spin text-[#22d3ee]" />
          </div>
        ) : localItems.length === 0 ? (
          <div className="text-center py-16 text-[#94a3b8]">
            <Newspaper size={40} className="mx-auto mb-4 opacity-30" />
            <p className="font-bold">뉴스가 없습니다</p>
            <p className="text-sm mt-1">키워드를 선택하거나 검색어를 입력하세요</p>
          </div>
        ) : (
          localItems.map((news, idx) => (
            <div
              key={news.id || news.naver_link}
              onClick={() => markAsRead(news)}
              className={cn(
                'relative grid gap-3 p-4 rounded-[18px] border cursor-pointer transition-all duration-200',
                'grid-cols-[48px_minmax(0,1fr)] md:grid-cols-[58px_minmax(0,1fr)]',
                selectedId === news.id
                  ? 'border-[rgba(34,211,238,0.42)] shadow-[0_14px_32px_rgba(34,211,238,0.12)]'
                  : 'border-[rgba(148,163,184,0.12)] hover:border-[rgba(34,211,238,0.24)] hover:-translate-y-px hover:shadow-[0_8px_24px_rgba(34,211,238,0.08)]',
              )}
              style={{
                background: selectedId === news.id
                  ? 'linear-gradient(180deg, rgba(12,24,38,0.98), rgba(10,18,30,0.94))'
                  : 'rgba(7,13,24,0.72)',
              }}
            >
              {/* Unread dot */}
              {!news.is_read && (
                <span className="absolute top-3 right-3 w-2 h-2 rounded-full bg-[#22d3ee]" />
              )}

              {/* Rank chip */}
              <div
                className="w-12 h-12 md:w-[58px] md:h-[58px] rounded-2xl md:rounded-[18px] grid place-items-center text-base md:text-xl font-black text-[#06121a]"
                style={{
                  background: 'linear-gradient(135deg, rgba(103,232,249,0.95), rgba(129,140,248,0.95))',
                  boxShadow: '0 12px 30px rgba(34,211,238,0.14)',
                }}
              >
                {idx + 1}
              </div>

              {/* Content */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                  {news.source && (
                    <span
                      className="px-2.5 py-1 rounded-full text-xs font-bold border border-[rgba(148,163,184,0.16)]"
                      style={
                        news.naver_link?.includes('news.google.com')
                          ? { background: 'rgba(66,133,244,0.1)', color: '#4285f4' }
                          : { background: 'rgba(34,211,238,0.1)', color: '#22d3ee' }
                      }
                    >
                      {resolveSourceName(news.source)}
                    </span>
                  )}
                  <div className="flex items-center gap-2 ml-auto">
                    <span className="text-xs text-[#64748b]">{formatRelativeDate(news.pub_date)}</span>
                    <button
                      onClick={(e) => toggleBookmark(news, e)}
                      className="text-[#94a3b8] hover:text-[#fbbf24] transition-colors"
                      aria-label="북마크"
                    >
                      {news.is_bookmarked
                        ? <BookmarkCheck size={15} className="text-[#fbbf24]" />
                        : <Bookmark size={15} />}
                    </button>
                  </div>
                </div>
                <h4 className={cn('font-bold text-sm leading-snug mb-1.5', !news.is_read ? 'text-[#eff6ff]' : 'text-[#94a3b8]')}>
                  {truncateText(news.title, 80)}
                </h4>
                {news.description && (
                  <p className="text-xs text-[#94a3b8] leading-relaxed">
                    {truncateText(news.description, 100)}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
