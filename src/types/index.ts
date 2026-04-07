export interface User {
  id: string
  email: string
  full_name: string | null
  avatar_url: string | null
  plan: 'free' | 'pro' | 'enterprise'
  email_alerts_enabled: boolean
  created_at: string
  updated_at: string
}

export interface Keyword {
  id: string
  user_id: string
  keyword: string
  category: string
  color: string
  is_active: boolean
  alert_threshold: number
  last_checked_at: string | null
  created_at: string
  updated_at: string
  news_count?: number
}

export interface News {
  id: string
  naver_link: string
  original_link: string | null
  title: string
  title_hash: string | null
  description: string | null
  pub_date: string
  source: string | null
  keyword_id: string | null
  user_id: string | null
  is_read: boolean
  is_bookmarked: boolean
  sentiment: 'positive' | 'negative' | 'neutral' | null
  created_at: string
}

// ─── Search types ───────────────────────────────────────────

export type SortBy = 'date_desc' | 'date_asc' | 'relevance'
export type DatePreset = '1d' | '3d' | '7d' | '30d' | '90d'

export interface SearchParams {
  query: string
  sources: string[]
  keywordIds: string[]
  dateFrom: string | null       // ISO 8601
  dateTo: string | null
  datePreset: DatePreset | null
  isBookmarked: boolean | null
  isRead: boolean | null
  sortBy: SortBy
  page: number
  limit: number
}

/** One item in the search result — News + FTS-specific extra fields */
export interface NewsSearchItem extends News {
  snippet: string | null    // ts_headline highlighted excerpt
  rank: number              // ts_rank score (0 when not FTS search)
}

export interface SearchPagination {
  page: number
  limit: number
  total: number
  total_pages: number
  has_next: boolean
  has_prev: boolean
  offset: number
}

export interface SourceCount {
  source: string
  news_count: number
}

export interface SearchResponse {
  items: NewsSearchItem[]
  pagination: SearchPagination
  sources: SourceCount[]        // available sources for filter UI
  applied_filters: Omit<SearchParams, 'page' | 'limit'>
  query_info: {
    raw_query: string
    mode: 'fts' | 'ilike' | 'none'
    duration_ms: number
  }
}

// ─── Ingestion pipeline types ───────────────────────────────

export interface NormalizedNewsItem {
  naver_link: string
  original_link: string | null
  title: string
  title_hash: string
  description: string | null
  pub_date: string
  source: string | null
  keyword_id: string | null
  user_id: string | null
}

export interface DeduplicationResult {
  idx: number
  title: string
  title_hash: string
  is_duplicate: boolean
  dup_reason: 'hash' | 'similarity' | 'none'
}

export interface IngestionStats {
  keyword: string
  fetched: number
  duplicates_hash: number
  duplicates_sim: number
  inserted: number
  errors: string[]
}

export interface CronJobResult {
  processed_keywords: number
  total_fetched: number
  total_duplicates: number
  total_inserted: number
  stats: IngestionStats[]
  processed_at: string
  duration_ms: number
}

export interface Alert {
  id: string
  user_id: string
  keyword_id: string
  news_count: number
  alert_type: 'email' | 'push' | 'slack'
  is_sent: boolean
  sent_at: string | null
  created_at: string
}

export interface NaverNewsItem {
  title: string
  originallink: string
  link: string
  description: string
  pubDate: string
}

export interface NaverNewsResponse {
  lastBuildDate: string
  total: number
  start: number
  display: number
  items: NaverNewsItem[]
}

export interface DashboardStats {
  total_news: number
  today_news: number
  active_keywords: number
  unread_news: number
  bookmarked_news: number
}
