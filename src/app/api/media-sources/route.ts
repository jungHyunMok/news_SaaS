import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

export async function GET() {
  const adminClient = createAdminClient()

  const { data, error } = await adminClient
    .from('media_sources')
    .select('domain, publisher_name')

  if (error) {
    return NextResponse.json({ sources: {} }, { status: 200 })
  }

  // 평면 맵 형태로 반환: { domain: publisherName, ... }
  const sources: Record<string, string> = {}
  for (const row of data ?? []) {
    sources[row.domain] = row.publisher_name
  }

  return NextResponse.json({ sources })
}
