'use client'
import { useState, useEffect } from 'react'

// 모듈 수준 캐시: 모든 컴포넌트 인스턴스가 공유
let cachedSources: Record<string, string> | null = null
let fetchPromise: Promise<Record<string, string>> | null = null

async function fetchSources(): Promise<Record<string, string>> {
  if (cachedSources) return cachedSources
  if (!fetchPromise) {
    fetchPromise = fetch('/api/media-sources')
      .then((r) => r.json())
      .then((data) => {
        cachedSources = data.sources ?? {}
        return cachedSources!
      })
      .catch(() => ({}))
  }
  return fetchPromise
}

export function useMediaSources(): (source: string) => string {
  const [sources, setSources] = useState<Record<string, string>>(cachedSources ?? {})

  useEffect(() => {
    if (!cachedSources) {
      fetchSources().then(setSources)
    }
  }, [])

  return (source: string) => sources[source] ?? source
}
