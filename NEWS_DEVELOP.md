# News SaaS 개발 가이드

> Korea Media Pulse Pro 내부 구조, 설계 결정, 확장 방법을 정리한 개발자 문서입니다.

---

## 목차

1. [전체 아키텍처](#전체-아키텍처)
2. [뉴스 수집 파이프라인](#뉴스-수집-파이프라인)
3. [중복 제거 시스템](#중복-제거-시스템)
4. [Full Text Search](#full-text-search)
5. [인증 및 보안](#인증-및-보안)
6. [API 상세 레퍼런스](#api-상세-레퍼런스)
7. [데이터베이스 상세](#데이터베이스-상세)
8. [컴포넌트 구조](#컴포넌트-구조)
9. [로컬 개발](#로컬-개발)
10. [기능 확장 가이드](#기능-확장-가이드)
11. [트러블슈팅](#트러블슈팅)

---

## 전체 아키텍처

```
┌─────────────────────────────────────────────────────────────────┐
│                         브라우저 (Next.js)                       │
│  DashboardClient → KeywordPanel / NewsList / NewsDetail          │
└──────────────────────────────┬──────────────────────────────────┘
                               │ fetch (SWR-like)
┌──────────────────────────────▼──────────────────────────────────┐
│                    Next.js App Router (Vercel)                   │
│                                                                  │
│  /api/news/search    — Naver API → dedup → DB                   │
│  /api/news/fts       — PostgreSQL FTS 검색                       │
│  /api/news/sources   — 언론사 목록                               │
│  /api/keywords       — 키워드 CRUD                              │
│  /api/stats          — 대시보드 통계                             │
│  /api/cron/fetch-news — 10분 Cron (Vercel Cron Job)             │
└──────────┬───────────────────────────────────────┬──────────────┘
           │ Supabase JS SDK                       │ Naver API
           │ (RLS: anon key)                       │ (서버 전용)
           │ (admin: service_role key)             │
┌──────────▼──────────────────┐     ┌──────────────▼──────────────┐
│     Supabase PostgreSQL      │     │      Naver 검색 API          │
│                              │     │  GET /v1/search/news.json    │
│  users · keywords            │     │  25,000건/일 무료            │
│  news  · alerts              │     └─────────────────────────────┘
│                              │
│  GIN(search_vector)  — FTS   │
│  GIN(title trgm_ops) — 유사도 │
│  UNIQUE(user,hash)   — 중복  │
└──────────────────────────────┘
```

### 데이터 흐름 요약

```
1. 사용자가 키워드 등록
2. Vercel Cron(10분) → /api/cron/fetch-news 실행
3. 활성 키워드 전체 조회
4. 키워드별 Naver API 호출 (100건/회)
5. title_hash 계산 → check_similar_news() RPC
6. 중복 제거 후 news 테이블 upsert
7. 삽입 건수 ≥ alert_threshold → 이메일 발송
8. 사용자가 /api/news/fts 검색 → search_news() RPC → 결과 반환
```

---

## 뉴스 수집 파이프라인

### 관련 파일

```
src/app/api/cron/fetch-news/route.ts   — Cron Job 진입점
src/services/newsIngestion.ts          — 키워드 단위 수집 오케스트레이터
src/services/naverNews.ts              — Naver API 클라이언트
```

### 흐름

```
Cron GET /api/cron/fetch-news
  │
  ├─ Authorization 헤더 검증 (Bearer CRON_SECRET)
  │
  ├─ DB에서 is_active=true 키워드 전체 조회 (last_checked_at ASC 정렬)
  │    → 오랫동안 체크 안 된 키워드 우선 처리
  │
  └─ 키워드별 순차 처리 (병렬 X — Naver API 일일 한도 보호)
       │
       └─ ingestKeyword(keyword, adminClient)
            │
            ├─ 1. Naver API 호출 (display=100, sort=date)
            ├─ 2. HTML 태그 제거, title_hash(SHA-256) 계산
            ├─ 3. deduplicateBatch() → check_similar_news() RPC
            ├─ 4. news 테이블 upsert (onConflict='naver_link')
            ├─ 5. keywords.last_checked_at 업데이트
            └─ 6. inserted ≥ threshold → sendAlertEmail()
```

### Naver API 호출량 제어

`src/services/newsIngestion.ts` 상단의 상수를 조정합니다.

```typescript
const ITEMS_PER_PAGE = 100   // 1회 최대 (Naver API 상한)
const MAX_PAGES = 1          // 페이지 수 증가 시 호출량 선형 증가
```

| MAX_PAGES | 키워드당 | 키워드 10개 × 144회/일 |
|-----------|---------|----------------------|
| 1 | 100건 | 144,000건/일 |
| 2 | 200건 | 288,000건/일 ❌ 초과 |

---

## 중복 제거 시스템

### 관련 파일

```
src/lib/deduplication.ts
supabase/migrations/add_deduplication.sql
```

### 2단계 파이프라인

```
수집된 100건
    │
    ▼
[Stage 1: Hash 비교]
    SHA-256( normalize(title) )
    → UNIQUE INDEX(user_id, title_hash) 조회
    → 이미 존재하면 탈락
    │
    ▼ 통과한 것만
[Stage 2: Similarity 비교]
    check_similar_news() RPC 호출
    → GIN trgm 인덱스 사용
    → similarity(existing.title, new.title) ≥ 0.82 이면 탈락
    → 비교 범위: 최근 7일 이내 뉴스 (full scan 방지)
    │
    ▼ 통과한 것만
[Safety net: upsert]
    naver_link UNIQUE 충돌 시 무시
    (race condition 방어)
```

### normalizeTitle() 변환 규칙

```typescript
"[단독] 삼성전자, 3분기 실적 발표!"
→ lowercase:   "[단독] 삼성전자, 3분기 실적 발표!"  → "단독 삼성전자 3분기 실적 발표"
→ whitespace:  collapse (\u200b, \u00a0, \s+)
→ strip:       [^\w\s가-힣ㄱ-ㅎㅏ-ㅣ] 제거
= "단독 삼성전자 3분기 실적 발표"
```

### 유사도 임계값 조정

`src/lib/deduplication.ts`

```typescript
export const SIMILARITY_THRESHOLD = 0.82      // 낮출수록 더 공격적으로 중복 제거
export const SIMILARITY_LOOKBACK_DAYS = 7     // 비교 대상 범위 (일)
```

### RPC 실패 시 fallback

`check_similar_news()` RPC 오류 시 자동으로 hash-only dedup으로 전환됩니다.
`naver_link` UNIQUE 제약이 최후 방어선으로 동작합니다.

---

## Full Text Search

### 관련 파일

```
src/app/api/news/fts/route.ts
src/app/api/news/sources/route.ts
src/lib/searchParams.ts
supabase/migrations/add_search_function.sql
```

### search_vector 구성

`schema.sql`의 트리거가 INSERT/UPDATE 시 자동 갱신합니다.

```sql
search_vector =
  setweight(to_tsvector('simple', title),       'A')  -- 가중치 최고
  || setweight(to_tsvector('simple', description), 'B')
  || setweight(to_tsvector('simple', source),      'C')
```

`'simple'` config를 사용하는 이유: 한국어는 형태소 분석기가 없으므로
`'english'` (stemming) 대신 그대로 토큰화하는 `'simple'`이 적합합니다.

### FTS vs ILIKE 자동 전환

`search_news()` PostgreSQL 함수 내부:

```
query 길이 < 2자   → ILIKE '%query%'  (단일 한국어 자모/글자)
query 길이 ≥ 2자   → websearch_to_tsquery('simple', query)
tsquery 생성 실패  → ILIKE fallback
```

### websearch 구문

| 입력 | 의미 |
|------|------|
| `삼성전자 실적` | 두 단어 모두 포함 (AND) |
| `"삼성전자 실적"` | 정확한 구문 |
| `삼성전자 -소송` | 삼성전자 포함, 소송 제외 |
| `삼성전자 OR LG전자` | 둘 중 하나 포함 |

### ts_headline 스니펫

응답의 `snippet` 필드에 하이라이트 마커가 포함됩니다.

```
입력:  "삼성전자, 3분기 영업이익 10조 원 발표"
query: "영업이익"
출력:  "삼성전자, 3분기 <<영업이익>> 10조 원 발표"
```

프론트엔드에서 `<<`/`>>` 를 `<mark>` 태그로 교체하여 표시:

```typescript
snippet.replace(/<<(.+?)>>/g, '<mark>$1</mark>')
```

### search_news() 파라미터 → RPC 매핑

`src/lib/searchParams.ts`의 `toRpcArgs()`가 변환합니다.

```
URL query param     →   RPC parameter
────────────────────────────────────────
query               →   p_query
sources (array)     →   p_sources
keywordIds (array)  →   p_keyword_ids
dateFrom            →   p_date_from
dateTo              →   p_date_to
isBookmarked        →   p_is_bookmarked
isRead              →   p_is_read
sort                →   p_sort_by
page + limit        →   p_offset, p_limit
```

### 페이지네이션

`total_count`는 `COUNT(*) OVER()` 윈도우 함수로 계산됩니다.
별도 카운트 쿼리가 없어 1회 RPC 호출로 전체 결과 수를 반환합니다.

```json
"pagination": {
  "page": 2,
  "limit": 20,
  "total": 156,
  "total_pages": 8,
  "has_next": true,
  "has_prev": true,
  "offset": 20
}
```

---

## 인증 및 보안

### Supabase 클라이언트 3종

| 파일 | 키 | 사용 위치 |
|------|-----|----------|
| `lib/supabase/client.ts` | anon key | 브라우저 컴포넌트 (`'use client'`) |
| `lib/supabase/server.ts` | anon key | Server Components, API Routes (RSC) |
| `lib/supabase/admin.ts` | service_role | Cron Job, 뉴스 삽입 (RLS 우회 필요 시) |

> `service_role` 키는 RLS를 우회합니다. 절대 클라이언트로 노출하지 마세요.

### 미들웨어 동작

`src/middleware.ts`

```
요청 →
  /login/* : 인증된 사용자 → /로 리다이렉트
  /api/*   : 미들웨어 통과 (API 내부에서 개별 인증)
  그 외    : 미인증 사용자 → /login으로 리다이렉트
```

### Cron Job 인증

Vercel이 Cron Job 요청 시 자동으로 `Authorization: Bearer {CRON_SECRET}` 헤더를 추가합니다.
`CRON_SECRET`은 `openssl rand -hex 32`로 생성한 강력한 랜덤 문자열을 사용하세요.

### Row Level Security 구조

```sql
-- 예시: news 테이블
SELECT : auth.uid() = user_id        -- 본인 뉴스만 조회
UPDATE : auth.uid() = user_id        -- 본인 뉴스만 수정
INSERT : service_role만 가능         -- 일반 사용자 직접 삽입 차단
```

---

## API 상세 레퍼런스

### GET /api/news/search

네이버 API에서 뉴스를 가져와 중복 제거 후 DB에 저장합니다.
사용자가 직접 검색할 때 호출됩니다.

**Request**

```
GET /api/news/search?query=삼성전자&sort=date&keywordId=uuid
```

| 파라미터 | 필수 | 설명 |
|---------|------|------|
| `query` | ✅ | 검색어 |
| `sort` | - | `date`(기본) / `sim` |
| `keywordId` | - | 연결할 키워드 UUID |

**Response**

```json
{
  "items": [...],
  "total": 1250,
  "dedup": {
    "total": 20,
    "duplicates_hash": 3,
    "duplicates_sim": 1,
    "unique": 16
  }
}
```

---

### GET /api/news/fts

저장된 뉴스를 PostgreSQL FTS로 검색합니다.

**Request 예시**

```bash
# 기본 검색
GET /api/news/fts?query=삼성전자&page=1&limit=20

# 필터 조합
GET /api/news/fts?query=반도체&sources=조선일보,한겨레&sort=relevance&datePreset=7d

# 미읽음 북마크만
GET /api/news/fts?isRead=false&isBookmarked=true&sort=date_asc

# 직접 날짜 범위
GET /api/news/fts?query=AI&dateFrom=2025-01-01&dateTo=2025-03-31
```

**Response**

```json
{
  "items": [
    {
      "id": "uuid",
      "title": "삼성전자, 반도체 신공장 착공",
      "snippet": "<<삼성전자>>, 반도체 신공장 착공 발표 … 투자 규모 20조",
      "rank": 0.0759,
      "source": "조선일보",
      "pub_date": "2025-03-10T09:00:00Z",
      "is_read": false,
      "is_bookmarked": false,
      ...
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 84,
    "total_pages": 5,
    "has_next": true,
    "has_prev": false,
    "offset": 0
  },
  "sources": [
    { "source": "조선일보", "news_count": 31 },
    { "source": "한겨레",   "news_count": 18 }
  ],
  "applied_filters": {
    "query": "삼성전자",
    "sources": [],
    "sortBy": "date_desc",
    ...
  },
  "query_info": {
    "raw_query": "삼성전자",
    "mode": "fts",
    "duration_ms": 24
  }
}
```

---

### GET /api/news/sources

현재 사용자의 언론사 목록과 기사 수를 반환합니다. 필터 UI 드롭다운에 사용합니다.

**Request**

```
GET /api/news/sources?datePreset=30d
GET /api/news/sources?keywordIds=uuid1,uuid2
```

**Response**

```json
{
  "sources": [
    { "source": "조선일보", "news_count": 124 },
    { "source": "중앙일보", "news_count": 98 },
    { "source": "한겨레",   "news_count": 76 }
  ]
}
```

---

### GET /api/cron/fetch-news

**Request Headers**

```
Authorization: Bearer {CRON_SECRET}
```

**Response**

```json
{
  "processed_keywords": 5,
  "total_fetched": 500,
  "total_duplicates": 347,
  "total_inserted": 153,
  "stats": [
    {
      "keyword": "삼성전자",
      "fetched": 100,
      "duplicates_hash": 68,
      "duplicates_sim": 4,
      "inserted": 28,
      "errors": []
    }
  ],
  "processed_at": "2025-03-16T10:00:00Z",
  "duration_ms": 8432
}
```

---

## 데이터베이스 상세

### news 테이블 전체 컬럼

| 컬럼 | 타입 | 설명 |
|------|------|------|
| `id` | UUID | PK |
| `naver_link` | TEXT UNIQUE | 네이버 뉴스 URL (중복 방지 키) |
| `original_link` | TEXT | 원문 URL |
| `title` | TEXT | 기사 제목 (HTML 제거됨) |
| `title_hash` | TEXT | SHA-256(normalize(title)) |
| `description` | TEXT | 기사 요약 |
| `pub_date` | TIMESTAMPTZ | 발행일 |
| `source` | TEXT | 언론사명 (도메인에서 자동 추출) |
| `keyword_id` | UUID | 연결된 키워드 FK |
| `user_id` | UUID | 소유자 FK |
| `is_read` | BOOLEAN | 읽음 여부 |
| `is_bookmarked` | BOOLEAN | 북마크 여부 |
| `sentiment` | TEXT | positive / negative / neutral |
| `search_vector` | TSVECTOR | FTS 인덱스 (트리거 자동 갱신) |
| `created_at` | TIMESTAMPTZ | 수집 시각 |

### 인덱스 목록

| 인덱스명 | 컬럼 | 목적 |
|---------|------|------|
| `news_search_idx` | `GIN(search_vector)` | FTS `@@` 연산자 |
| `news_title_trgm_idx` | `GIN(title gin_trgm_ops)` | `similarity()` 함수 |
| `news_user_title_hash_idx` | `UNIQUE(user_id, title_hash)` | hash dedup |
| `news_pub_date_idx` | `(pub_date DESC)` | 날짜 정렬 |
| `news_user_id_idx` | `(user_id)` | 사용자 필터 |
| `news_keyword_id_idx` | `(keyword_id)` | 키워드 필터 |
| `news_user_fts_date_idx` | `(user_id, pub_date DESC)` | FTS + 날짜 복합 |
| `news_source_idx` | `(user_id, source)` | 언론사 필터 |

### 트리거 목록

| 트리거 | 테이블 | 시점 | 동작 |
|-------|--------|------|------|
| `news_search_vector_trigger` | news | BEFORE INSERT/UPDATE | search_vector 자동 갱신 |
| `on_auth_user_created` | auth.users | AFTER INSERT | public.users 자동 생성 |
| `users_updated_at` | users | BEFORE UPDATE | updated_at 갱신 |
| `keywords_updated_at` | keywords | BEFORE UPDATE | updated_at 갱신 |

---

## 컴포넌트 구조

### 데이터 흐름

```
page.tsx (RSC)
  │  SSR: keywords, stats 초기 데이터
  ▼
DashboardClient.tsx  (클라이언트, 상태 관리 중심)
  ├── Topbar            — 전역 검색, 로그아웃, 모바일 검색 토글
  ├── MetricCards       — stats 표시 (props)
  ├── SearchToolbar     — 검색 폼, 카테고리 버튼
  │
  ├── [데스크탑 > 1024px] 3컬럼 grid
  │     ├── KeywordPanel
  │     ├── NewsList
  │     └── NewsDetail
  │
  ├── [태블릿 768~1024px] 2컬럼 grid
  │     ├── KeywordPanel
  │     └── NewsList + NewsDetail (스택)
  │
  └── [모바일 < 768px] 단일 패널 + 하단 탭바
        └── mobilePanel 상태에 따라 하나만 렌더
              'keywords' → KeywordPanel
              'news'     → NewsList
              'detail'   → NewsDetail
```

### 반응형 레이아웃 시스템

#### 브레이크포인트

| Tailwind | 범위 | 적용 레이아웃 |
|----------|------|-------------|
| (기본) | `< 768px` | 모바일 — 단일 패널 |
| `md` | `768px ~` | 태블릿 — 2컬럼 |
| `lg` | `1024px ~` | 데스크탑 — 3컬럼 |

#### 모바일 탭 네비게이션

`DashboardClient`의 `mobilePanel` 상태가 현재 표시할 패널을 결정합니다.

```typescript
type MobilePanel = 'keywords' | 'news' | 'detail'
const [mobilePanel, setMobilePanel] = useState<MobilePanel>('keywords')
```

**자동 전환 규칙:**

| 사용자 액션 | 전환 대상 탭 |
|------------|------------|
| 키워드 클릭 | `'news'` — 뉴스 목록 |
| 기사 클릭 | `'detail'` — 상세 보기 |

```typescript
// fetchNews 완료 후 자동 전환
setMobilePanel('news')

// 기사 선택 핸들러
const handleNewsSelect = useCallback((news: News) => {
  setSelectedNews(news)
  setMobilePanel('detail')     // 모바일에서 상세 탭으로 이동
}, [])
```

**탭 배지:** `detail` 탭이 비활성 상태일 때 선택된 기사가 있으면 탭 아이콘 우상단에 파란 점이 표시됩니다.

#### 각 컴포넌트의 반응형 처리

**Topbar**
- 데스크탑: 브랜드 + 검색창(최대 720px) + 상태 pill + 버튼들 1줄
- 모바일: 브랜드 + 아이콘 버튼들만 → 검색 아이콘 탭 시 하단에 검색창 슬라이드 표시

```tsx
{mobileSearchOpen && (
  <div className="md:hidden px-4 pb-3">
    <form onSubmit={handleSubmit}>...</form>
  </div>
)}
```

**MetricCards**
```
모바일:  grid-cols-2          (2+2+1 배치)
sm:      grid-cols-3          (3+2 배치)
lg:      grid-cols-5          (5열 원본)
```

**SearchToolbar**
```
모바일:  grid-cols-1          검색창 전체 폭 + 정렬/기간 각 1열
sm:      grid-cols-2          검색창 2열 span + 정렬·기간·카테고리
xl:      grid-cols-[...]      5열 원본 레이아웃
카테고리 버튼: 모바일에서 overflow-x-auto 가로 스크롤 (no-scrollbar)
```

**KeywordPanel**
```
모바일/태블릿: sticky 없음, max-h: 16rem(256px) 고정
데스크탑:      sticky top-[104px], max-h: calc(100vh - 340px)
```

**NewsList**
```
모바일/태블릿: max-h 제한 없음 (페이지 전체 스크롤)
데스크탑:      max-h: calc(100vh - 290px) (컬럼 내부 스크롤)
```

### 상태 관리 원칙

- 전역 상태 관리 라이브러리 없음 (Zustand/Redux 불필요)
- `DashboardClient`가 단일 상태 소스 역할
- 자식 컴포넌트는 `onXxx` 콜백으로 상위에 변경 알림
- Supabase 실시간 업데이트가 필요한 경우 `supabase.channel()` 구독 추가

### 컴포넌트별 책임

| 컴포넌트 | 책임 | 주의사항 |
|---------|------|---------|
| `DashboardClient` | 상태 + API 호출 + 반응형 탭 전환 조율 | `useCallback` 메모이제이션 필수 |
| `Topbar` | 검색, 로그아웃, 모바일 검색 토글 | `mobileSearchOpen` 내부 상태로 관리 |
| `KeywordPanel` | 키워드 CRUD (Supabase 직접) | `createClient()` 브라우저 클라이언트 사용 |
| `NewsList` | 북마크/읽음 (Supabase 직접) | `useEffect`로 부모 items 변경 동기화 |
| `NewsDetail` | 선택된 뉴스 표시 | `useEffect`로 `initialNews` 변경 동기화 |

---

## 로컬 개발

### 개발 서버 실행

```bash
npm run dev
```

### Cron Job 로컬 테스트

```bash
curl -X GET http://localhost:3000/api/cron/fetch-news \
  -H "Authorization: Bearer $(grep CRON_SECRET .env.local | cut -d= -f2)"
```

### FTS 검색 테스트

```bash
# 기본 검색
curl "http://localhost:3000/api/news/fts?query=삼성전자" \
  -H "Cookie: ..."  # Supabase 세션 쿠키 필요

# 중복 제거 확인
curl "http://localhost:3000/api/news/search?query=AI" \
  -H "Cookie: ..."
```

### Supabase 로컬 개발 (선택)

```bash
npx supabase start          # 로컬 PostgreSQL + Auth 실행
npx supabase db push        # 마이그레이션 적용
npx supabase db reset       # 초기화
```

`.env.local`에서 Supabase URL을 `http://127.0.0.1:54321`로 변경합니다.

### 타입 생성 (Supabase → TypeScript)

```bash
npx supabase gen types typescript --local > src/types/database.ts
```

---

## 기능 확장 가이드

### 새 언론사 매핑 추가

`src/services/naverNews.ts`의 `knownSources` 객체에 추가합니다.

```typescript
const knownSources: Record<string, string> = {
  'chosun.com': '조선일보',
  // 추가:
  'newdomain.co.kr': '새언론사',
}
```

### 감정 분석 연동

현재 `sentiment` 컬럼은 수동 설정만 가능합니다.
외부 NLP API 연동 예시 (`newsIngestion.ts`에 추가):

```typescript
// 예시: Claude API로 감정 분석
async function analyzeSentiment(title: string): Promise<'positive' | 'negative' | 'neutral'> {
  // Anthropic API 호출
}

// ingestKeyword 내부에서 unique 아이템에 적용
const itemsWithSentiment = await Promise.all(
  uniqueItems.map(async (item) => ({
    ...item,
    sentiment: await analyzeSentiment(item.title),
  }))
)
```

### 슬랙 알림 추가

`src/services/email.ts` 패턴을 참고하여 `src/services/slack.ts`를 작성합니다.
`alerts.alert_type`은 이미 `'email' | 'push' | 'slack'`을 지원합니다.

```typescript
// src/services/slack.ts
export async function sendSlackAlert({ webhookUrl, keyword, newsItems }) {
  await fetch(webhookUrl, {
    method: 'POST',
    body: JSON.stringify({
      text: `*${keyword.keyword}* 뉴스 ${newsItems.length}건 수집`,
      blocks: [...],
    }),
  })
}
```

### Supabase Realtime 구독

키워드 패널에서 새 뉴스 실시간 반영 예시:

```typescript
// KeywordPanel.tsx 또는 DashboardClient.tsx
useEffect(() => {
  const channel = supabase
    .channel('news-inserts')
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'news',
      filter: `user_id=eq.${userId}`,
    }, (payload) => {
      setNewsList((prev) => [payload.new as News, ...prev])
    })
    .subscribe()

  return () => { supabase.removeChannel(channel) }
}, [userId])
```

### 검색 결과 캐싱 (Redis)

Vercel KV (Redis)를 사용한 검색 결과 캐시 예시:

```typescript
// /api/news/fts/route.ts에 추가
import { kv } from '@vercel/kv'

const cacheKey = `fts:${userId}:${JSON.stringify(rpcArgs)}`
const cached = await kv.get(cacheKey)
if (cached) return NextResponse.json(cached)

// ... 검색 실행 ...

await kv.set(cacheKey, response, { ex: 60 })  // 60초 캐시
```

### 키워드 카테고리별 대시보드

`keywords.category` 컬럼을 활용하여 카테고리별 뉴스 집계 쿼리:

```sql
SELECT k.category, COUNT(n.id) AS news_count
FROM keywords k
LEFT JOIN news n ON n.keyword_id = k.id
WHERE k.user_id = $1
GROUP BY k.category
ORDER BY news_count DESC;
```

---

## 트러블슈팅

### Naver API 오류

**`errorCode: SE01` — 잘못된 검색어**

```
특수문자만으로 구성된 쿼리는 오류 발생.
normalizeTitle()로 전처리 후 검색하세요.
```

**`errorCode: SE02` — 요청 제한 초과**

```
일일 25,000건 초과. MAX_PAGES 또는 키워드 수 줄이기.
수집 주기를 30분으로 늘리는 것도 방법:
vercel.json: "*/30 * * * *"
```

### Supabase 오류

**`check_similar_news` RPC not found**

```
supabase/migrations/add_deduplication.sql을 SQL Editor에서 실행했는지 확인.
```

**`search_news` column does not exist: title_hash**

```
supabase/migrations/add_deduplication.sql을
supabase/migrations/add_search_function.sql보다 먼저 실행해야 합니다.
```

**RLS 정책으로 INSERT 실패 (403)**

```
뉴스 삽입은 service_role 클라이언트(admin.ts)를 사용해야 합니다.
createAdminClient()를 확인하세요.
```

### FTS 검색 결과 없음

1. `search_vector`가 NULL인지 확인:
   ```sql
   SELECT COUNT(*) FROM news WHERE search_vector IS NULL;
   ```

2. 트리거가 생성됐는지 확인:
   ```sql
   SELECT trigger_name FROM information_schema.triggers
   WHERE event_object_table = 'news';
   ```

3. 수동으로 search_vector 재생성:
   ```sql
   UPDATE news SET title = title;  -- 트리거 재실행 유도
   ```

### 중복 뉴스가 삽입되는 경우

1. `title_hash` 컬럼이 존재하는지 확인:
   ```sql
   SELECT column_name FROM information_schema.columns
   WHERE table_name = 'news' AND column_name = 'title_hash';
   ```

2. UNIQUE 인덱스 확인:
   ```sql
   SELECT indexname FROM pg_indexes
   WHERE tablename = 'news' AND indexname LIKE '%hash%';
   ```

3. 기존 데이터 title_hash 백필:
   ```sql
   UPDATE news
   SET title_hash = md5(lower(regexp_replace(title, '[^\w\s가-힣]', '', 'g')))
   WHERE title_hash IS NULL;
   ```

### 모바일 레이아웃 문제

**하단 탭바가 콘텐츠를 가리는 경우**

```
DashboardClient의 페이지 컨테이너에 pb-24(96px)가 적용되어 있는지 확인.
tailwind.config.ts의 content 경로가 src/components/**/*.tsx를 포함하는지 확인.
```

**iOS Safari에서 하단 탭바가 홈 인디케이터와 겹치는 경우**

```tsx
// Topbar nav의 paddingBottom에 safe-area 적용 확인
style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
```

**카테고리 버튼 가로 스크롤이 안 되는 경우**

```
SearchToolbar의 카테고리 div에 no-scrollbar 클래스 + overflow-x-auto 확인.
globals.css에 .no-scrollbar 유틸 클래스가 정의되어 있는지 확인:
  .no-scrollbar::-webkit-scrollbar { display: none; }
  .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
```

**모바일에서 탭 전환 후 뉴스 목록이 비어 보이는 경우**

```
fetchNews() 완료 후 setMobilePanel('news') 호출 순서 확인.
isLoading 상태가 false로 전환되기 전에 패널이 전환되는 것은 정상 동작
(로딩 스피너가 뉴스목록 탭 안에서 표시됨).
```

### Vercel Cron Job 실행 안 됨

- Vercel Pro 플랜인지 확인 (`*/10` 은 Pro 이상)
- `vercel.json`의 경로가 정확한지 확인: `/api/cron/fetch-news`
- Vercel 대시보드 > Cron Jobs 탭에서 실행 로그 확인
- `CRON_SECRET` 환경 변수가 Vercel에 등록되어 있는지 확인

---

## 변경 이력

| 버전 | 날짜 | 변경 내용 |
|------|------|---------|
| v0.1.0 | 2026-03-17 | 최초 구현 (대시보드, 키워드, 뉴스 CRUD, 이메일 알림) |
| v0.2.0 | 2026-03-17 | 중복 제거 시스템 (SHA-256 hash + pg_trgm similarity) |
| v0.3.0 | 2026-03-17 | FTS 검색 API (search_news RPC, 언론사 필터, 페이지네이션, ts_headline) |
| v0.4.0 | 2026-03-17 | 반응형 UI (모바일·태블릿·데스크탑 3단계 레이아웃, 모바일 하단 탭 네비게이션) |
