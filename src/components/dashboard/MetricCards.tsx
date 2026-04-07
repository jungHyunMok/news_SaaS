import { DashboardStats } from '@/types'
import { TrendingUp, Newspaper, Tag, BookOpen, Bookmark } from 'lucide-react'

interface Props {
  stats: DashboardStats
}

const metrics = [
  { key: 'total_news',       label: '전체 뉴스',   icon: Newspaper, color: '#22d3ee', suffix: '건' },
  { key: 'today_news',       label: '오늘 수집',   icon: TrendingUp, color: '#818cf8', suffix: '건' },
  { key: 'active_keywords',  label: '활성 키워드', icon: Tag,        color: '#2dd4bf', suffix: '개' },
  { key: 'unread_news',      label: '미열람',      icon: BookOpen,  color: '#fbbf24', suffix: '건' },
  { key: 'bookmarked_news',  label: '북마크',      icon: Bookmark,  color: '#fb7185', suffix: '개' },
] as const

export default function MetricCards({ stats }: Props) {
  return (
    // mobile: 2열  /  sm(480): 3열  /  lg(1024): 5열
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-[14px]">
      {metrics.map(({ key, label, icon: Icon, color, suffix }) => (
        <div
          key={key}
          className="relative overflow-hidden rounded-2xl md:rounded-3xl border border-[rgba(148,163,184,0.16)] p-4 md:p-[18px] min-h-[90px] md:min-h-[112px]"
          style={{
            background: 'linear-gradient(180deg, rgba(10,14,28,0.88), rgba(15,23,42,0.74))',
            backgroundImage: 'linear-gradient(135deg, rgba(34,211,238,0.09), rgba(99,102,241,0.08))',
            backdropFilter: 'blur(14px)',
            boxShadow: '0 20px 50px rgba(2,6,23,0.45)',
          }}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[0.75rem] md:text-[0.85rem] text-[#94a3b8] tracking-[0.01em]">
              {label}
            </span>
            <Icon size={16} style={{ color }} />
          </div>
          <div className="flex items-baseline gap-1.5 mt-2">
            <span
              className="text-[1.5rem] md:text-[2rem] font-black tracking-[-0.04em]"
              style={{ color }}
            >
              {stats[key as keyof DashboardStats].toLocaleString()}
            </span>
            <span className="text-xs text-[#94a3b8]">{suffix}</span>
          </div>
          {/* Glow */}
          <div
            className="absolute right-[-20px] bottom-[-30px] w-[100px] h-[100px] rounded-full pointer-events-none"
            style={{ background: 'radial-gradient(circle, rgba(129,140,248,0.18), transparent 70%)' }}
          />
        </div>
      ))}
    </div>
  )
}
