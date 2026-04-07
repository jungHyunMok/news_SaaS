# DEV_SETTING — `npm run dev` 실행 가이드

`npm run dev`를 처음 실행하기 위해 필요한 모든 설정을 순서대로 정리합니다.

---

## 1. 패키지 설치

```bash
npm install
```

---

## 2. Supabase 프로젝트 생성

1. [https://supabase.com](https://supabase.com) 에서 새 프로젝트 생성
2. **Project Settings → API** 에서 다음 3개 값을 복사:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon / public` 키 → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` 키 → `SUPABASE_SERVICE_ROLE_KEY`

---

## 3. 네이버 검색 API 키 발급

1. [https://developers.naver.com](https://developers.naver.com) → 애플리케이션 등록
2. **검색 > 뉴스** API 사용 설정
3. 발급된 값 복사:
   - `Client ID` → `NAVER_CLIENT_ID`
   - `Client Secret` → `NAVER_CLIENT_SECRET`

---

## 4. .env.local 파일 작성

프로젝트 루트에 `.env.local` 파일을 열고 실제 값으로 채웁니다:

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...

NAVER_CLIENT_ID=abc123
NAVER_CLIENT_SECRET=xyz789

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_gmail_app_password   # Gmail 앱 비밀번호 (2단계 인증 필요)
SMTP_FROM=Korea Media Pulse <your_email@gmail.com>

CRON_SECRET=랜덤_비밀키_직접입력   # 예: openssl rand -hex 32
```

> **SMTP 생략 가능**: 이메일 알림이 필요 없으면 SMTP 항목을 비워 두어도 됩니다. 이메일 발송에 실패해도 뉴스 수집은 정상 작동합니다.

---

## 5. Supabase DB 마이그레이션

Supabase 대시보드 → **SQL Editor** 에서 아래 파일들을 순서대로 실행합니다.

### 5-1. 기본 스키마 (테이블, RLS, 트리거)

```
supabase/schema.sql
```

### 5-2. 대시보드 통계 함수

```
supabase/get_dashboard_stats.sql
```

### 5-3. 중복 제거 기능 (pg_trgm + title_hash)

```
supabase/migrations/add_deduplication.sql
```

> 이 파일은 `pg_trgm` 확장을 활성화합니다. Supabase는 기본 제공합니다.

### 5-4. FTS 검색 함수 (Full Text Search)

```
supabase/migrations/add_search_function.sql
```

### 실행 순서 요약

| 순서 | 파일 |
|------|------|
| 1 | `supabase/schema.sql` |
| 2 | `supabase/get_dashboard_stats.sql` |
| 3 | `supabase/migrations/add_deduplication.sql` |
| 4 | `supabase/migrations/add_search_function.sql` |

---

## 6. Supabase Auth 설정

Supabase 대시보드 → **Authentication → Providers**:

- **Email** 활성화 (기본값)
- **Site URL** → `http://localhost:3000`
- **Redirect URLs** → `http://localhost:3000/**`

---

## 7. 개발 서버 실행

```bash
npm run dev
```

브라우저에서 [http://localhost:3000](http://localhost:3000) 접속 → 로그인 화면이 표시되면 정상입니다.

---

## 8. 최초 계정 생성 (선택)

Supabase 대시보드 → **Authentication → Users → Add User** 로 테스트 계정을 직접 생성하거나,
앱 로그인 화면에서 **회원가입**으로 계정을 만듭니다.

---

## 9. 뉴스 수집 수동 테스트

개발 서버가 실행된 상태에서:

```bash
curl -H "Authorization: Bearer 랜덤_비밀키_직접입력" \
  http://localhost:3000/api/cron/fetch-news
```

> `CRON_SECRET` 값을 그대로 입력합니다. 성공 시 JSON 결과가 반환됩니다.

---

## 문제 해결

| 증상 | 원인 | 해결 |
|------|------|------|
| 로그인 후 빈 화면 | DB 마이그레이션 미실행 | 5번 단계 SQL 실행 |
| `NEXT_PUBLIC_SUPABASE_URL` 오류 | .env.local 누락 | 4번 단계 확인 |
| 뉴스 수집 0건 | 네이버 API 키 오류 | 3번 단계 재확인 |
| 이메일 미발송 | SMTP 설정 오류 | Gmail 앱 비밀번호 확인 |
| `401 Unauthorized` (cron) | CRON_SECRET 불일치 | .env.local 값 확인 |

---

## 프로덕션 배포 (Vercel)

1. Vercel에 프로젝트 연결
2. **Settings → Environment Variables** 에 `.env.local`의 모든 키/값 입력
3. `vercel.json`의 Cron Job(`*/10 * * * *`)은 **Vercel Pro 플랜** 이상에서만 작동
4. `CRON_SECRET`은 Vercel 환경변수와 동일하게 설정

---

*최종 업데이트: 2026-03-17*
