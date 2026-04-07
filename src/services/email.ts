import nodemailer from 'nodemailer'
import { News, Keyword } from '@/types'
import { formatDate } from '@/lib/utils'

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

export async function sendAlertEmail({
  to,
  keyword,
  newsItems,
}: {
  to: string
  keyword: Keyword
  newsItems: News[]
}) {
  const newsHtml = newsItems
    .slice(0, 10)
    .map(
      (item) => `
    <div style="padding: 16px; margin-bottom: 12px; background: #0f172a; border-radius: 12px; border: 1px solid rgba(148,163,184,0.16);">
      <a href="${item.naver_link}" style="color: #22d3ee; font-weight: 700; font-size: 15px; text-decoration: none;">${item.title}</a>
      <p style="color: #94a3b8; margin: 8px 0 4px; font-size: 13px;">${item.description || ''}</p>
      <span style="color: #64748b; font-size: 12px;">${item.source || ''} · ${formatDate(item.pub_date)}</span>
    </div>
  `
    )
    .join('')

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0b1020; color: #eff6ff; margin: 0; padding: 20px; }
        .container { max-width: 600px; margin: 0 auto; }
        .header { padding: 28px; background: linear-gradient(135deg, rgba(34,211,238,0.12), rgba(129,140,248,0.12)); border-radius: 16px; margin-bottom: 20px; }
        .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(34,211,238,0.15); color: #22d3ee; font-size: 12px; font-weight: 700; margin-bottom: 12px; }
        h1 { margin: 0; font-size: 22px; letter-spacing: -0.03em; }
        p { color: #94a3b8; margin: 8px 0 0; }
        .footer { margin-top: 20px; padding: 16px; border-top: 1px solid rgba(148,163,184,0.12); color: #64748b; font-size: 12px; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <div class="badge">Korea Media Pulse</div>
          <h1>키워드 알림: "${keyword.keyword}"</h1>
          <p>새로운 뉴스 ${newsItems.length}건이 수집되었습니다.</p>
        </div>
        ${newsHtml}
        <div class="footer">
          <p>Korea Media Pulse Pro · 뉴스 모니터링 서비스</p>
        </div>
      </div>
    </body>
    </html>
  `

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject: `[Korea Media Pulse] "${keyword.keyword}" 뉴스 알림 (${newsItems.length}건)`,
    html,
  })
}
