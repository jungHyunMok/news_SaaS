# Korea Media Pulse Pro

> 네이버 뉴스 API 기반 실시간 뉴스 모니터링 SaaS 플랫폼

키워드 등록만으로 관련 뉴스를 자동 수집하고, Full Text Search 기반 검색과 이메일 알림을 제공합니다.

---

## 목차

1. [기능 개요](#기능-개요)
2. [기술 스택](#기술-스택)
3. [빠른 시작](#빠른-시작)
4. [환경 변수](#환경-변수)
5. [Supabase 설정](#supabase-설정)
6. [네이버 API 설정](#네이버-api-설정)
7. [배포](#배포)
8. [폴더 구조](#폴더-구조)
9. [반응형 UI](#반응형-ui)
10. [API 엔드포인트](#api-엔드포인트)
11. [데이터베이스 스키마](#데이터베이스-스키마)

---

## 기능 개요

| 기능 | 설명 |
|------|------|
| 키워드 모니터링 | 키워드 등록 시 10분마다 자동 뉴스 수집 |
| 중복 제거 | SHA-256 title hash + pg_trgm 유사도(0.82) 2단계 중복 제거 |
| Full Text Search | PostgreSQL `search_vector` GIN 인덱스 기반 FTS + ILIKE fallback |
| 검색 스니펫 | `ts_headline()` 으로 검색어 하이라이트 (`<<term>>` 마커) |
| 언론사 필터 | 조선일보·중앙일보 등 언론사별 필터링 |
| 이메일 알림 | 임계값 이상 뉴스 수집 시 자동 발송 |
| 북마크 / 읽음 | 뉴스별 북마크·읽음 상태 관리 |
| 대시보드 | 전체·오늘·미읽음·북마크 통계 카드 |
| 반응형 UI | 모바일·태블릿·데스크탑 3단계 레이아웃 + 하단 탭 네비게이션 |
| 다크 UI | 글래스모피즘 다크 네이비 테마 |

---

## 기술 스택

| 구분 | 기술 | 버전 |
|------|------|------|
| 프레임워크 | Next.js App Router | 14.2.x |
| 스타일링 | TailwindCSS | 3.4.x |
| 데이터베이스 | Supabase PostgreSQL | - |
| 인증 | Supabase Auth + SSR | - |
| 뉴스 API | 네이버 검색 API | v1 |
| 이메일 | Nodemailer (Gmail SMTP) | 6.9.x |
| 배포 | Vercel (Serverless + Cron) | - |
| 언어 | TypeScript | 5.x |

---

## 빠른 시작

### 사전 요구사항

- Node.js 18.x 이상
- Supabase 계정
- 네이버 개발자 센터 계정

### 1. 저장소 클론 및 의존성 설치

```bash
git clone <repository-url>
cd news_SaaS
npm install
```

### 2. 환경 변수 설정

```bash
cp .env.local.example .env.local
# .env.local 파일을 열어 실제 값 입력
```

### 3. Supabase SQL 실행

Supabase 대시보드 **SQL Editor**에서 아래 순서로 실행합니다.

```
1. supabase/schema.sql
2. supabase/get_dashboard_stats.sql
3. supabase/migrations/add_deduplication.sql
4. supabase/migrations/add_search_function.sql
```

### 4. 개발 서버 실행

```bash
npm run dev
# http://localhost:3000
```

---

## 환경 변수

`.env.local` 파일에 아래 값을 설정합니다.

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...

# 네이버 뉴스 API
NAVER_CLIENT_ID=your_naver_client_id
NAVER_CLIENT_SECRET=your_naver_client_secret

# Gmail SMTP
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_gmail_app_password
SMTP_FROM=Korea Media Pulse <your_email@gmail.com>

# Cron Job 인증 시크릿 (랜덤 문자열)
CRON_SECRET=your_random_secret_here
```

### 환경 변수 상세

| 변수 | 필수 | 설명 | 획득 경로 |
|------|------|------|-----------|
| `NEXT_PUBLIC_SUPABASE_URL` | ✅ | Supabase 프로젝트 URL | Dashboard > Settings > API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✅ | 익명 공개 키 | Dashboard > Settings > API |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | 서비스 롤 키 (서버 전용, 노출 금지) | Dashboard > Settings > API |
| `NAVER_CLIENT_ID` | ✅ | 네이버 앱 Client ID | developers.naver.com |
| `NAVER_CLIENT_SECRET` | ✅ | 네이버 앱 Client Secret | developers.naver.com |
| `SMTP_HOST` | ⬜ | SMTP 서버 호스트 | - |
| `SMTP_PORT` | ⬜ | SMTP 포트 (587 권장) | - |
| `SMTP_USER` | ⬜ | Gmail 주소 | - |
| `SMTP_PASS` | ⬜ | Gmail 앱 비밀번호 | Google 계정 > 보안 > 앱 비밀번호 |
| `SMTP_FROM` | ⬜ | 발신자 표시명 | - |
| `CRON_SECRET` | ✅ | Cron Job 인증 토큰 | 임의 생성 (`openssl rand -hex 32`) |

> `⬜` 이메일 알림 기능을 사용하지 않는 경우 생략 가능합니다.

---

## Supabase 설정

### 1. 프로젝트 생성

1. [supabase.com](https://supabase.com) 에서 새 프로젝트 생성
2. Region: **Northeast Asia (Seoul)** 권장
3. 프로젝트 URL과 API 키를 `.env.local`에 복사

### 2. SQL 마이그레이션 순서

| 순서 | 파일 | 내용 |
|------|------|------|
| 1 | `supabase/schema.sql` | 테이블, RLS 정책, 인덱스, 트리거 |
| 2 | `supabase/get_dashboard_stats.sql` | 대시보드 통계 집계 함수 |
| 3 | `supabase/migrations/add_deduplication.sql` | title_hash 컬럼, trgm 인덱스, `check_similar_news()` 함수 |
| 4 | `supabase/migrations/add_search_function.sql` | `search_news()`, `get_news_sources()` 함수 |

### 3. 인증 설정

**Authentication > URL Configuration**
- Site URL: `http://localhost:3000` (개발) / Vercel 배포 URL (운영)
- Redirect URLs: `http://localhost:3000/**`

### 4. Row Level Security

모든 테이블에 RLS가 적용되어 있습니다.

| 테이블 | SELECT | INSERT | UPDATE | DELETE |
|--------|--------|--------|--------|--------|
| `users` | 본인만 | 트리거 자동 | 본인만 | - |
| `keywords` | 본인만 | 본인만 | 본인만 | 본인만 |
| `news` | 본인만 | service_role | 본인만 | - |
| `alerts` | 본인만 | service_role | service_role | - |

---

## 네이버 API 설정

### 1. 앱 등록

1. [developers.naver.com](https://developers.naver.com) > Application > 애플리케이션 등록
2. 사용 API: **검색** 선택
3. 환경: **WEB** > 서비스 URL 입력
4. Client ID / Client Secret을 `.env.local`에 입력

### 2. API 제한

| 항목 | 제한 |
|------|------|
| 일일 호출 한도 | 25,000건 |
| 1회 최대 결과 | 100건 (`display=100`) |
| 페이지 오프셋 최대 | 1,000 (`start` 파라미터) |

### 3. 호출량 계산 예시

```
키워드 10개 × 1페이지(100건) × 144회(10분마다) = 144,000건/일
```

> 키워드가 많거나 수집 주기가 짧으면 일일 한도를 초과할 수 있습니다.
> `src/services/newsIngestion.ts`의 `MAX_PAGES` 값을 조정하세요.

---

## 배포

### Vercel 배포

1. [vercel.com](https://vercel.com) > 새 프로젝트 > GitHub 저장소 연결
2. **Environment Variables**에 `.env.local`의 모든 키/값 추가
3. Deploy

### Cron Job

`vercel.json`에 10분 주기 Cron이 설정되어 있습니다.

```json
{
  "crons": [
    {
      "path": "/api/cron/fetch-news",
      "schedule": "*/10 * * * *"
    }
  ]
}
```

> **주의:** Vercel Cron 10분 간격은 **Pro 플랜 이상** 필요.
> Free 플랜 사용 시 `"0 * * * *"` (매시간)으로 변경하세요.

### Cron 수동 테스트

```bash
curl -X GET https://your-app.vercel.app/api/cron/fetch-news \
  -H "Authorization: Bearer $CRON_SECRET"
```

---

## 폴더 구조

```
news_SaaS/
├── src/
│   ├── app/                               # Next.js App Router
│   │   ├── layout.tsx                     # 루트 레이아웃
│   │   ├── page.tsx                       # 대시보드 (SSR)
│   │   ├── globals.css                    # 글로벌 스타일 + Tailwind 유틸
│   │   ├── login/
│   │   │   └── page.tsx                   # 로그인 / 회원가입
│   │   └── api/
│   │       ├── news/
│   │       │   ├── search/route.ts        # 네이버 뉴스 검색 → DB 저장
│   │       │   ├── fts/route.ts           # PostgreSQL FTS 검색
│   │       │   └── sources/route.ts       # 언론사 목록 (필터 UI용)
│   │       ├── keywords/
│   │       │   ├── route.ts               # 키워드 목록 조회 / 생성
│   │       │   └── [id]/route.ts          # 키워드 수정 / 삭제
│   │       ├── stats/route.ts             # 대시보드 통계
│   │       └── cron/
│   │           └── fetch-news/route.ts    # 10분 Cron Job
│   ├── components/
│   │   ├── dashboard/
│   │   │   ├── DashboardClient.tsx        # 대시보드 메인 (클라이언트)
│   │   │   ├── MetricCards.tsx            # 통계 카드 5개
│   │   │   └── SearchToolbar.tsx          # 검색 / 필터 툴바
│   │   ├── layout/
│   │   │   └── Topbar.tsx                 # 상단 네비게이션
│   │   ├── keywords/
│   │   │   └── KeywordPanel.tsx           # 키워드 관리 패널
│   │   └── news/
│   │       ├── NewsList.tsx               # 뉴스 목록
│   │       └── NewsDetail.tsx             # 뉴스 상세
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts                  # 브라우저 클라이언트
│   │   │   ├── server.ts                  # 서버 클라이언트 (SSR/RSC)
│   │   │   └── admin.ts                   # service_role 클라이언트
│   │   ├── deduplication.ts               # 해시 / 유사도 중복 제거
│   │   ├── searchParams.ts                # FTS query param 파싱 / 검증
│   │   └── utils.ts                       # 날짜 포맷, HTML 제거 등
│   ├── services/
│   │   ├── naverNews.ts                   # 네이버 뉴스 API 클라이언트
│   │   ├── newsIngestion.ts               # fetch → dedup → save 오케스트레이터
│   │   └── email.ts                       # Nodemailer 이메일 알림
│   ├── types/
│   │   └── index.ts                       # 전체 TypeScript 타입 정의
│   └── middleware.ts                      # Supabase 인증 미들웨어
├── supabase/
│   ├── schema.sql                         # 기본 스키마 (테이블, RLS, 트리거)
│   ├── get_dashboard_stats.sql            # 대시보드 통계 집계 함수
│   └── migrations/
│       ├── add_deduplication.sql          # title_hash, trgm 인덱스, check_similar_news()
│       └── add_search_function.sql        # search_news(), get_news_sources()
├── .env.local                             # 환경 변수 (git 제외)
├── next.config.ts
├── tailwind.config.ts
├── tsconfig.json
├── vercel.json                            # Cron Job 스케줄 (10분)
└── package.json
```

---

## 반응형 UI

### 브레이크포인트

| 구간 | 범위 | 레이아웃 |
|------|------|---------|
| 모바일 | `< 768px` | 단일 패널 + 하단 탭 네비게이션 |
| 태블릿 | `768px ~ 1024px` | 2컬럼 (키워드 사이드바 + 뉴스/상세 영역) |
| 데스크탑 | `> 1024px` | 3컬럼 원본 레이아웃 |

### 모바일 하단 탭 네비게이션

모바일에서는 화면 하단에 고정된 탭 바로 패널을 전환합니다.

| 탭 | 아이콘 | 내용 |
|----|--------|------|
| 키워드 | Tag | 키워드 등록 및 관리 |
| 뉴스목록 | Newspaper | 검색 결과 기사 목록 |
| 상세보기 | FileText | 선택된 기사 상세 내용 |

### 자동 탭 전환

사용자 동작에 따라 탭이 자동으로 전환됩니다.

```
키워드 클릭   →  자동으로 [뉴스목록] 탭으로 이동
기사 클릭     →  자동으로 [상세보기] 탭으로 이동
상세보기 탭 아이콘에 파란 점  →  선택된 기사 있음을 표시
```

### 컴포넌트별 반응형 동작

| 컴포넌트 | 모바일 | 태블릿 | 데스크탑 |
|---------|--------|--------|---------|
| `Topbar` | 검색 아이콘 탭 → 하단 슬라이드 검색창 | 검색창 + 로그아웃 아이콘 | 전체 레이아웃 |
| `MetricCards` | 2열 그리드 | 3열 그리드 | 5열 그리드 |
| `SearchToolbar` | 1열 스택, 카테고리 가로 스크롤 | 2열 그리드 | 5열 원본 |
| `KeywordPanel` | `sticky` 없음, 목록 높이 `max-h-64` | `sticky` 없음 | `sticky top-[104px]`, vh 기반 높이 |
| `NewsList` | 스크롤 높이 제한 없음 | 스크롤 높이 제한 없음 | `max-h-[calc(100vh-290px)]` |

---

## API 엔드포인트

### 뉴스

| 메서드 | 경로 | 인증 | 설명 |
|--------|------|------|------|
| GET | `/api/news/search` | 필요 | 네이버 API 검색 + DB 저장 |
| GET | `/api/news/fts` | 필요 | PostgreSQL FTS 검색 |
| GET | `/api/news/sources` | 필요 | 언론사 목록 (필터 UI용) |

**`GET /api/news/fts` 파라미터**

| 파라미터 | 타입 | 기본값 | 설명 |
|---------|------|--------|------|
| `query` | string | `""` | 검색어 (websearch 구문 지원) |
| `sources` | string | - | 언론사 필터 (콤마 구분) |
| `keywordIds` | string | - | 키워드 UUID 필터 (콤마 구분) |
| `datePreset` | string | - | `1d` `3d` `7d` `30d` `90d` |
| `dateFrom` | string | - | ISO 8601 시작일 |
| `dateTo` | string | - | ISO 8601 종료일 |
| `isBookmarked` | boolean | - | `true` / `false` |
| `isRead` | boolean | - | `true` / `false` |
| `sort` | string | `date_desc` | `date_desc` `date_asc` `relevance` |
| `page` | number | `1` | 페이지 번호 |
| `limit` | number | `20` | 페이지 크기 (최대 100) |

### 키워드

| 메서드 | 경로 | 설명 |
|--------|------|------|
| GET | `/api/keywords` | 키워드 목록 |
| POST | `/api/keywords` | 키워드 생성 |
| PATCH | `/api/keywords/[id]` | 키워드 수정 |
| DELETE | `/api/keywords/[id]` | 키워드 삭제 |

### 기타

| 메서드 | 경로 | 설명 |
|--------|------|------|
| GET | `/api/stats` | 대시보드 통계 |
| GET | `/api/cron/fetch-news` | Cron Job (Authorization 헤더 필요) |

---

## 데이터베이스 스키마

### 테이블

```
users          — Supabase auth.users 확장 (plan, email_alerts_enabled)
keywords       — 모니터링 키워드 (category, color, alert_threshold)
news           — 수집 뉴스 (title_hash, search_vector, is_read, is_bookmarked)
alerts         — 이메일 알림 발송 기록
```

### 주요 인덱스

```
news_search_idx           — GIN(search_vector)         FTS 검색
news_title_trgm_idx       — GIN(title gin_trgm_ops)    유사도 검색
news_user_title_hash_idx  — UNIQUE(user_id, title_hash) 중복 방지
news_pub_date_idx         — (pub_date DESC)             날짜 정렬
news_source_idx           — (user_id, source)           언론사 필터
```

### PostgreSQL 함수

| 함수 | 설명 |
|------|------|
| `search_news()` | FTS + 필터 + 정렬 + 페이지네이션 + 스니펫 + 전체 카운트 |
| `get_news_sources()` | 언론사별 기사 수 집계 |
| `check_similar_news()` | 배치 중복 검사 (hash + trgm similarity) |
| `get_dashboard_stats()` | 대시보드 통계 집계 |
| `news_search_vector_update()` | INSERT/UPDATE 시 search_vector 자동 갱신 (트리거) |
| `handle_new_user()` | 회원가입 시 public.users 자동 생성 (트리거) |

---

## 라이선스

MIT License
