'use client'
import { useState } from 'react'
import { User } from '@supabase/supabase-js'
import { Search, Bell, LogOut, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

interface Props {
  user: User
  onSearch: (query: string) => void
  searchValue: string
}

export default function Topbar({ user, onSearch, searchValue }: Props) {
  const router = useRouter()
  const [query, setQuery] = useState(searchValue)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim()) {
      onSearch(query.trim())
      setMobileSearchOpen(false)
    }
  }

  return (
    <header
      className="sticky top-[10px] z-40 border border-[rgba(148,163,184,0.16)] rounded-[26px]"
      style={{
        background: 'linear-gradient(180deg, rgba(9,13,27,0.92), rgba(11,16,32,0.82))',
        backdropFilter: 'blur(18px)',
        boxShadow: '0 20px 50px rgba(2,6,23,0.45)',
      }}
    >
      {/* ── Main row ─────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-3 px-4 md:px-5 h-[64px] md:h-[84px]">

        {/* Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            className="w-10 h-10 md:w-[50px] md:h-[50px] grid place-items-center text-lg md:text-[22px] font-black rounded-xl md:rounded-2xl"
            style={{
              background: 'linear-gradient(135deg, rgba(34,211,238,0.18), rgba(129,140,248,0.20))',
              border: '1px solid rgba(255,255,255,0.12)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 10px 28px rgba(56,189,248,0.14)',
            }}
          >
            N
          </div>
          <div>
            <h1 className="text-sm md:text-lg font-black tracking-tight leading-tight">뉴스 모니터링</h1>
            <p className="text-[10px] md:text-sm text-[#94a3b8] hidden sm:block">Korea Media Pulse Pro</p>
          </div>
        </div>

        {/* Desktop search */}
        <form onSubmit={handleSubmit} className="hidden md:flex flex-1 max-w-[720px]">
          <div
            className="flex items-center gap-3 px-4 h-[52px] rounded-2xl border border-[rgba(148,163,184,0.16)] w-full"
            style={{ background: 'rgba(7,13,26,0.66)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)' }}
          >
            <Search size={20} className="text-[#94a3b8] shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="키워드, 기업명, 이슈 검색... (Enter로 검색)"
              className="w-full bg-transparent border-0 outline-none text-[0.98rem] placeholder:text-[#94a3b8]"
            />
          </div>
        </form>

        {/* Actions */}
        <div className="flex items-center gap-2">
          {/* Status pill — tablet+ */}
          <div
            className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full border border-[rgba(148,163,184,0.16)] text-[#cbd5e1] text-[0.82rem]"
            style={{ background: 'rgba(15,23,42,0.56)' }}
          >
            <span className="w-2 h-2 rounded-full bg-[#22d3ee] shadow-[0_0_0_6px_rgba(34,211,238,0.12)]" />
            실시간 모니터링
          </div>

          {/* Mobile search toggle */}
          <button
            className="md:hidden w-9 h-9 rounded-xl grid place-items-center border border-[rgba(148,163,184,0.16)] text-[#94a3b8] transition-all"
            style={{ background: 'rgba(15,23,42,0.56)' }}
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label="검색"
          >
            {mobileSearchOpen ? <X size={17} /> : <Search size={17} />}
          </button>

          <button
            className="w-9 h-9 md:w-10 md:h-10 rounded-xl grid place-items-center border border-[rgba(148,163,184,0.16)] text-[#94a3b8] hover:text-[#eff6ff] transition-all"
            style={{ background: 'rgba(15,23,42,0.56)' }}
            aria-label="알림"
          >
            <Bell size={17} />
          </button>

          {/* Desktop logout label */}
          <button
            onClick={handleLogout}
            className="hidden sm:flex items-center gap-2 px-4 h-9 md:h-10 rounded-xl border border-[rgba(148,163,184,0.16)] text-sm font-bold text-[#94a3b8] hover:text-[#eff6ff] transition-all"
            style={{ background: 'rgba(15,23,42,0.56)' }}
          >
            <LogOut size={16} />
            <span className="hidden md:inline">로그아웃</span>
          </button>

          {/* Mobile logout icon only */}
          <button
            onClick={handleLogout}
            className="sm:hidden w-9 h-9 rounded-xl grid place-items-center border border-[rgba(148,163,184,0.16)] text-[#94a3b8] hover:text-[#fb7185] transition-all"
            style={{ background: 'rgba(15,23,42,0.56)' }}
            aria-label="로그아웃"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>

      {/* ── Mobile expandable search ──────────────────────── */}
      {mobileSearchOpen && (
        <div className="md:hidden px-4 pb-3">
          <form onSubmit={handleSubmit}>
            <div
              className="flex items-center gap-3 px-4 h-[48px] rounded-2xl border border-[rgba(148,163,184,0.16)]"
              style={{ background: 'rgba(7,13,26,0.66)' }}
            >
              <Search size={18} className="text-[#94a3b8] shrink-0" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="검색어 입력 후 Enter..."
                className="w-full bg-transparent border-0 outline-none text-sm placeholder:text-[#94a3b8]"
              />
            </div>
          </form>
        </div>
      )}
    </header>
  )
}
