'use client'
import { News } from '@/types'
import { formatDate } from '@/lib/utils'
import { ExternalLink, Clock, Globe, Bookmark, BookmarkCheck, TrendingUp } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useState, useEffect } from 'react'
import { useMediaSources } from '@/hooks/useMediaSources'

interface Props {
  news: News | null
}

function isNaverLink(link: string) {
  return link?.includes('.naver')
}

export default function NewsDetail({ news: initialNews }: Props) {
  const [news, setNews] = useState<News | null>(initialNews)
  const supabase = createClient()
  const resolveSourceName = useMediaSources()

  useEffect(() => {
    setNews(initialNews)
  }, [initialNews])

  async function toggleBookmark() {
    if (!news?.id) return
    const { data } = await supabase
      .from('news')
      .update({ is_bookmarked: !news.is_bookmarked })
      .eq('id', news.id)
      .select()
      .single()
    if (data) setNews(data)
  }

  if (!news) {
    return (
      <div className="panel p-[18px] min-h-[400px] flex flex-col items-center justify-center text-[#94a3b8]">
        <div
          className="w-16 h-16 rounded-2xl grid place-items-center mb-4 border border-[rgba(148,163,184,0.12)]"
          style={{ background: 'rgba(8,13,24,0.64)' }}
        >
          <Globe size={28} className="opacity-40" />
        </div>
        <p className="font-bold">기사를 선택하세요</p>
        <p className="text-sm mt-1 text-center">
          왼쪽 목록에서 기사를 클릭하면
          <br />
          상세 내용이 여기에 표시됩니다
        </p>
      </div>
    )
  }

  return (
    <div className="panel p-[18px] flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          {news.source && (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold mb-3 border border-[rgba(148,163,184,0.16)]"
              style={{ background: 'rgba(34,211,238,0.1)', color: '#22d3ee' }}
            >
              <Globe size={11} />
              {resolveSourceName(news.source)}
            </span>
          )}
          <h2 className="text-lg font-black tracking-tight leading-snug">{news.title}</h2>
        </div>
        <button
          onClick={toggleBookmark}
          className="w-10 h-10 rounded-xl grid place-items-center border border-[rgba(148,163,184,0.16)] text-[#94a3b8] hover:text-[#fbbf24] hover:border-[rgba(251,191,36,0.32)] transition-all shrink-0"
          style={{ background: 'rgba(8,13,24,0.64)' }}
        >
          {news.is_bookmarked ? (
            <BookmarkCheck size={18} className="text-[#fbbf24]" />
          ) : (
            <Bookmark size={18} />
          )}
        </button>
      </div>

      {/* Meta */}
      <div className="flex flex-wrap gap-2">
        <div className="flex items-center gap-1.5 text-xs text-[#94a3b8]">
          <Clock size={12} />
          {formatDate(news.pub_date)}
        </div>
        {news.sentiment && (
          <span
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border border-[rgba(148,163,184,0.12)]
            ${
              news.sentiment === 'positive'
                ? 'text-[#d1fae5] bg-[rgba(6,95,70,0.32)]'
                : news.sentiment === 'negative'
                ? 'text-[#fecdd3] bg-[rgba(127,29,29,0.32)]'
                : 'text-[#cbd5e1] bg-[rgba(30,41,59,0.52)]'
            }`}
          >
            <TrendingUp size={11} />
            {news.sentiment === 'positive'
              ? '긍정'
              : news.sentiment === 'negative'
              ? '부정'
              : '중립'}
          </span>
        )}
      </div>

      {/* Description */}
      {news.description && (
        <div
          className="p-4 rounded-2xl border border-[rgba(148,163,184,0.12)]"
          style={{ background: 'rgba(8,13,24,0.64)' }}
        >
          <p className="text-sm text-[#cbd5e1] leading-relaxed">{news.description}</p>
        </div>
      )}

      {/* Links */}
      <div className="flex flex-col gap-2">
        {isNaverLink(news.naver_link) ? (
          /* 네이버 링크 */
          <a
            href={news.naver_link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 p-3 rounded-[14px] border border-[rgba(148,163,184,0.12)] hover:border-[rgba(34,211,238,0.32)] transition-all group"
            style={{ background: 'rgba(8,13,24,0.64)' }}
          >
            <div className="w-8 h-8 rounded-xl grid place-items-center shrink-0" style={{ background: 'rgba(34,211,238,0.12)' }}>
              <span className="text-xs font-black text-[#22d3ee]">N</span>
            </div>
            <span className="flex-1 text-sm font-bold text-[#94a3b8] group-hover:text-[#eff6ff] transition-colors">
              네이버 뉴스에서 보기
            </span>
            <ExternalLink size={14} className="text-[#94a3b8] transition-colors" />
          </a>
        ) : (
          /* 그 외 (구글 포함) — 원문 보기 */
          <a
            href={news.naver_link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 p-3 rounded-[14px] border border-[rgba(148,163,184,0.12)] hover:border-[rgba(129,140,248,0.32)] transition-all group"
            style={{ background: 'rgba(8,13,24,0.64)' }}
          >
            <div className="w-8 h-8 rounded-xl grid place-items-center shrink-0" style={{ background: 'rgba(129,140,248,0.12)' }}>
              <Globe size={14} className="text-[#818cf8]" />
            </div>
            <span className="flex-1 text-sm font-bold text-[#94a3b8] group-hover:text-[#eff6ff] transition-colors">
              원문 기사 보기
            </span>
            <ExternalLink size={14} className="text-[#94a3b8] transition-colors" />
          </a>
        )}
        {news.original_link && news.original_link !== news.naver_link && (
          <a
            href={news.original_link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 p-3 rounded-[14px] border border-[rgba(148,163,184,0.12)] hover:border-[rgba(129,140,248,0.32)] transition-all group"
            style={{ background: 'rgba(8,13,24,0.64)' }}
          >
            <div
              className="w-8 h-8 rounded-xl grid place-items-center shrink-0"
              style={{ background: 'rgba(129,140,248,0.12)' }}
            >
              <Globe size={14} className="text-[#818cf8]" />
            </div>
            <span className="flex-1 text-sm font-bold text-[#94a3b8] group-hover:text-[#eff6ff] transition-colors">
              원문 기사 보기
            </span>
            <ExternalLink
              size={14}
              className="text-[#94a3b8] group-hover:text-[#818cf8] transition-colors"
            />
          </a>
        )}
      </div>
    </div>
  )
}
