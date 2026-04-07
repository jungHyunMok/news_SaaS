'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const supabase = createClient()

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({ email, password })
        if (error) throw error
        setMessage('가입 확인 이메일을 발송했습니다. 이메일을 확인해주세요.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        router.push('/')
        router.refresh()
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '오류가 발생했습니다.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="panel p-8">
          <div className="flex items-center gap-4 mb-8">
            <div
              className="w-12 h-12 rounded-2xl grid place-items-center text-xl font-black"
              style={{
                background: 'linear-gradient(135deg, rgba(34,211,238,0.18), rgba(129,140,248,0.20))',
                border: '1px solid rgba(255,255,255,0.12)',
              }}
            >
              N
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight">Korea Media Pulse</h1>
              <p className="text-sm text-[#94a3b8]">뉴스 모니터링 플랫폼</p>
            </div>
          </div>

          <h2 className="text-2xl font-black tracking-tight mb-2">
            {isSignUp ? '계정 만들기' : '로그인'}
          </h2>
          <p className="text-[#94a3b8] text-sm mb-6">
            {isSignUp ? '새 계정으로 시작하세요' : '계속하려면 로그인하세요'}
          </p>

          {error && (
            <div
              className="mb-4 p-3 rounded-[14px] text-sm"
              style={{
                background: 'rgba(127,29,29,0.20)',
                color: '#fecdd3',
                border: '1px solid rgba(248,113,113,0.18)',
              }}
            >
              {error}
            </div>
          )}
          {message && (
            <div
              className="mb-4 p-3 rounded-[14px] text-sm"
              style={{
                background: 'rgba(8,145,178,0.16)',
                color: '#cffafe',
                border: '1px solid rgba(34,211,238,0.18)',
              }}
            >
              {message}
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-widest text-[#94a3b8] mb-2">
                이메일
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder="you@example.com"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-widest text-[#94a3b8] mb-2">
                비밀번호
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field"
                placeholder="••••••••"
                required
                minLength={6}
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full mt-2">
              {loading ? '처리 중...' : isSignUp ? '가입하기' : '로그인'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#94a3b8]">
            {isSignUp ? '이미 계정이 있으신가요?' : '계정이 없으신가요?'}{' '}
            <button
              onClick={() => setIsSignUp(!isSignUp)}
              className="text-[#22d3ee] font-bold hover:underline"
            >
              {isSignUp ? '로그인' : '가입하기'}
            </button>
          </p>
        </div>
      </div>
    </div>
  )
}
