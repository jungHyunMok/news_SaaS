'use client'
import { useState } from 'react'
import { Keyword } from '@/types'
import { Plus, Trash2, Tag, Activity, ChevronRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

interface Props {
  keywords: Keyword[]
  selectedKeywordId: string | null
  onKeywordSelect: (keyword: Keyword) => void
  onKeywordsChange: (keywords: Keyword[]) => void
  userId: string
}

const KEYWORD_COLORS = [
  '#22d3ee', '#818cf8', '#2dd4bf', '#fbbf24',
  '#fb7185', '#34d399', '#f97316', '#a78bfa',
]

export default function KeywordPanel({
  keywords,
  selectedKeywordId,
  onKeywordSelect,
  onKeywordsChange,
  userId,
}: Props) {
  const [newKeyword, setNewKeyword]     = useState('')
  const [newCategory, setNewCategory]   = useState('일반')
  const [selectedColor, setSelectedColor] = useState(KEYWORD_COLORS[0])
  const [isAdding, setIsAdding]         = useState(false)
  const [loading, setLoading]           = useState(false)
  const [error, setError]               = useState('')

  const supabase = createClient()

  async function addKeyword(e: React.FormEvent) {
    e.preventDefault()
    if (!newKeyword.trim()) return
    setLoading(true)
    setError('')

    const { data, error: err } = await supabase
      .from('keywords')
      .insert({ user_id: userId, keyword: newKeyword.trim(), category: newCategory, color: selectedColor })
      .select()
      .single()

    if (err) { setError(err.message) }
    else if (data) {
      onKeywordsChange([data, ...keywords])
      setNewKeyword('')
      setIsAdding(false)
    }
    setLoading(false)
  }

  async function deleteKeyword(id: string, e: React.MouseEvent) {
    e.stopPropagation()
    const { error: err } = await supabase.from('keywords').delete().eq('id', id)
    if (!err) onKeywordsChange(keywords.filter((k) => k.id !== id))
  }

  async function toggleKeyword(keyword: Keyword, e: React.MouseEvent) {
    e.stopPropagation()
    const { data } = await supabase
      .from('keywords')
      .update({ is_active: !keyword.is_active })
      .eq('id', keyword.id)
      .select()
      .single()
    if (data) onKeywordsChange(keywords.map((k) => (k.id === keyword.id ? data : k)))
  }

  return (
    // lg 이상에서만 sticky — 모바일은 flow 안에서 자연스럽게 배치
    <div className="panel p-[18px] flex flex-col gap-4 lg:sticky lg:top-[104px]">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-black tracking-tight flex items-center gap-2">
            <Tag size={16} className="text-[#22d3ee]" />
            키워드 모니터링
          </h3>
          <p className="text-xs text-[#94a3b8] mt-1">
            {keywords.filter((k) => k.is_active).length}개 활성
          </p>
        </div>
        <button
          onClick={() => setIsAdding(!isAdding)}
          className="w-8 h-8 rounded-xl grid place-items-center transition-all text-[#22d3ee] border border-[rgba(34,211,238,0.24)] hover:bg-[rgba(34,211,238,0.1)]"
          aria-label="키워드 추가"
        >
          <Plus size={16} />
        </button>
      </div>

      {/* Add form */}
      {isAdding && (
        <form
          onSubmit={addKeyword}
          className="flex flex-col gap-3 p-3 rounded-2xl border border-[rgba(148,163,184,0.12)]"
          style={{ background: 'rgba(8,13,24,0.64)' }}
        >
          {error && <p className="text-xs text-[#fb7185]">{error}</p>}
          <input
            value={newKeyword}
            onChange={(e) => setNewKeyword(e.target.value)}
            placeholder="키워드 입력..."
            className="input-field h-10"
            autoFocus
          />
          <input
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="카테고리 (예: 경제, IT...)"
            className="input-field h-10"
          />
          <div className="flex gap-2">
            {KEYWORD_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedColor(c)}
                className="w-6 h-6 rounded-full transition-transform"
                style={{
                  background: c,
                  transform: selectedColor === c ? 'scale(1.3)' : 'scale(1)',
                  boxShadow: selectedColor === c ? `0 0 0 2px rgba(255,255,255,0.4)` : 'none',
                }}
              />
            ))}
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={loading} className="btn-primary flex-1 h-9 text-sm">
              {loading ? '추가 중...' : '추가'}
            </button>
            <button type="button" onClick={() => setIsAdding(false)} className="btn-secondary h-9 px-3 text-sm">
              취소
            </button>
          </div>
        </form>
      )}

      {/* Keyword list — 모바일은 max-h 제한 없이 / lg에서만 vh 기반 제한 */}
      <div className="flex flex-col gap-2 overflow-y-auto pr-1 max-h-64 lg:max-h-[calc(100vh-340px)]">
        {keywords.length === 0 ? (
          <div className="text-center py-8 text-[#94a3b8] text-sm">
            <Tag size={32} className="mx-auto mb-3 opacity-30" />
            <p>키워드를 추가하여</p>
            <p>뉴스를 모니터링하세요</p>
          </div>
        ) : (
          keywords.map((keyword) => (
            <div
              key={keyword.id}
              onClick={() => onKeywordSelect(keyword)}
              className={cn(
                'flex items-center justify-between gap-3 p-3 rounded-[14px] border cursor-pointer transition-all duration-200',
                selectedKeywordId === keyword.id
                  ? 'border-[rgba(34,211,238,0.42)] shadow-[0_14px_32px_rgba(34,211,238,0.12)]'
                  : 'border-[rgba(148,163,184,0.12)] hover:border-[rgba(34,211,238,0.24)] hover:-translate-y-px',
              )}
              style={{
                background: selectedKeywordId === keyword.id
                  ? 'linear-gradient(180deg, rgba(12,24,38,0.98), rgba(10,18,30,0.94))'
                  : 'rgba(7,13,24,0.72)',
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-3 h-3 rounded-full shrink-0" style={{ background: keyword.color }} />
                <div className="min-w-0">
                  <p className="font-bold text-sm truncate">{keyword.keyword}</p>
                  <p className="text-xs text-[#94a3b8]">{keyword.category}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={(e) => toggleKeyword(keyword, e)}
                  className={cn('w-7 h-7 rounded-lg grid place-items-center transition-all', keyword.is_active ? 'text-[#34d399]' : 'text-[#94a3b8]')}
                  title={keyword.is_active ? '비활성화' : '활성화'}
                >
                  <Activity size={13} />
                </button>
                <button
                  onClick={(e) => deleteKeyword(keyword.id, e)}
                  className="w-7 h-7 rounded-lg grid place-items-center text-[#94a3b8] hover:text-[#fb7185] transition-all"
                >
                  <Trash2 size={13} />
                </button>
                <ChevronRight size={14} className="text-[#94a3b8]" />
              </div>
            </div>
          ))
        )}
      </div>

      {/* System status */}
      <div className="pt-3 border-t border-[rgba(148,163,184,0.1)] flex flex-col gap-2">
        <p className="text-[0.78rem] font-bold tracking-[0.04em] uppercase text-[#94a3b8]">시스템 상태</p>
        {[
          { label: '네이버 API',  status: 'ok', text: '정상' },
          { label: '뉴스 수집',   status: 'ok', text: '실행 중' },
          { label: '이메일 알림', status: 'ok', text: '대기 중' },
        ].map(({ label, status, text }) => (
          <div
            key={label}
            className="flex justify-between items-center p-2.5 rounded-[14px] border border-[rgba(148,163,184,0.12)]"
            style={{ background: 'rgba(8,13,24,0.64)' }}
          >
            <span className="text-xs font-bold">{label}</span>
            <span
              className={cn(
                'px-2.5 py-1 rounded-full text-[0.78rem] font-black border border-[rgba(148,163,184,0.12)]',
                status === 'ok' ? 'text-[#d1fae5] bg-[rgba(6,95,70,0.32)]' : 'text-[#fecdd3] bg-[rgba(127,29,29,0.32)]',
              )}
            >
              {text}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
