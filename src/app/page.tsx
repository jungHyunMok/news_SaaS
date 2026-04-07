import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import DashboardClient from '@/components/dashboard/DashboardClient'
import type { DashboardStats } from '@/types'

export default async function HomePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Ensure user exists in public.users (admin client bypasses RLS, required for INSERT)
  const admin = createAdminClient()
  await admin.from('users').upsert(
    {
      id: user.id,
      email: user.email!,
      full_name: user.user_metadata?.full_name ?? null,
      avatar_url: user.user_metadata?.avatar_url ?? null,
    },
    { onConflict: 'id', ignoreDuplicates: true }
  )

  const [{ data: keywords }, { data: stats }] = await Promise.all([
    supabase
      .from('keywords')
      .select('*, news(count)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase.rpc('get_dashboard_stats', { p_user_id: user.id }).maybeSingle(),
  ])

  return (
    <DashboardClient
      user={user}
      initialKeywords={keywords || []}
      initialStats={(stats as DashboardStats | null) ?? { total_news: 0, today_news: 0, active_keywords: 0, unread_news: 0, bookmarked_news: 0 }}
    />
  )
}
