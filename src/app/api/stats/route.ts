import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const [totalNews, todayNews, activeKeywords, unreadNews, bookmarkedNews] = await Promise.all([
    supabase
      .from('news')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id),
    supabase
      .from('news')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('pub_date', today.toISOString()),
    supabase
      .from('keywords')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_active', true),
    supabase
      .from('news')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false),
    supabase
      .from('news')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_bookmarked', true),
  ])

  return NextResponse.json({
    total_news: totalNews.count || 0,
    today_news: todayNews.count || 0,
    active_keywords: activeKeywords.count || 0,
    unread_news: unreadNews.count || 0,
    bookmarked_news: bookmarkedNews.count || 0,
  })
}
