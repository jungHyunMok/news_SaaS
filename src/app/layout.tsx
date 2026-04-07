import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Korea Media Pulse Pro',
  description: '실시간 뉴스 모니터링 SaaS 플랫폼',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#0b1020',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-[#090d1b] text-[#eff6ff] overflow-x-hidden">
        {children}
      </body>
    </html>
  )
}
