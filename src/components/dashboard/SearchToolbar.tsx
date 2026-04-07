'use client'
import { useState } from 'react'
import { Search } from 'lucide-react'

interface Props {
  onSearch: (query: string) => void
  sort: 'date' | 'sim'
  onSortChange: (sort: 'date' | 'sim') => void
  period: string
  onPeriodChange: (period: string) => void
}

const SORT_OPTIONS = [
  { value: 'date', label: '최신순' },
  { value: 'sim',  label: '관련도순' },
]

const PERIOD_OPTIONS = [
  { value: 'all', label: '전체' },
  { value: '1d',  label: '오늘' },
  { value: '7d',  label: '7일' },
  { value: '30d', label: '30일' },
]

const CATEGORIES = ['전체', '정치', '경제', '사회', '문화', 'IT', '스포츠', '연예']

export default function SearchToolbar({ onSearch, sort, onSortChange, period, onPeriodChange }: Props) {
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('전체')

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim()) onSearch(query.trim())
  }

  return (
    <div
      className="rounded-2xl md:rounded-3xl border border-[rgba(148,163,184,0.16)] p-3 md:p-[14px] backdrop-blur-[14px]"
      style={{
        background: 'linear-gradient(180deg, rgba(10,14,28,0.88), rgba(15,23,42,0.74))',
        boxShadow: '0 20px 50px rgba(2,6,23,0.45)',
      }}
    >
      {/*
        모바일: 1열 스택
        sm(640): 2열 (검색 full-width + 정렬·기간 2열)
        xl(1280): 5열 원본 레이아웃
      */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr_1fr] gap-3 md:gap-[14px] items-end">

        {/* Search — sm에서 2열 전체 span */}
        <div className="flex flex-col gap-2 sm:col-span-2 xl:col-span-1">
          <label className="text-[0.78rem] font-bold tracking-[0.04em] uppercase text-[#94a3b8]">
            키워드 검색
          </label>
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="검색어 입력..."
              className="input-field flex-1"
            />
            <button type="submit" className="btn-primary h-11 px-4 shrink-0">
              <Search size={16} />
            </button>
          </form>
        </div>

        {/* Sort */}
        <div className="flex flex-col gap-2">
          <label className="text-[0.78rem] font-bold tracking-[0.04em] uppercase text-[#94a3b8]">
            정렬
          </label>
          <select
            value={sort}
            onChange={(e) => onSortChange(e.target.value as 'date' | 'sim')}
            className="input-field"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {/* Period */}
        <div className="flex flex-col gap-2">
          <label className="text-[0.78rem] font-bold tracking-[0.04em] uppercase text-[#94a3b8]">
            기간
          </label>
          <select
            value={period}
            onChange={(e) => onPeriodChange(e.target.value)}
            className="input-field"
          >
            {PERIOD_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {/* Category — sm에서 2열 전체 span */}
        <div className="flex flex-col gap-2 sm:col-span-2 xl:col-span-2">
          <label className="text-[0.78rem] font-bold tracking-[0.04em] uppercase text-[#94a3b8]">
            카테고리
          </label>
          {/* 모바일: 가로 스크롤 / 데스크탑: wrap */}
          <div className="flex gap-2 overflow-x-auto pb-1 xl:flex-wrap xl:overflow-visible xl:pb-0 no-scrollbar">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className="px-3 h-11 rounded-[14px] text-sm font-bold transition-all duration-200 border shrink-0"
                style={
                  activeCategory === cat
                    ? {
                        background: 'linear-gradient(135deg, #22d3ee, #67e8f9)',
                        color: '#051018',
                        borderColor: 'transparent',
                        boxShadow: '0 8px 20px rgba(34,211,238,0.20)',
                      }
                    : {
                        background: 'rgba(8,13,24,0.82)',
                        color: '#cbd5e1',
                        borderColor: 'rgba(148,163,184,0.16)',
                      }
                }
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
