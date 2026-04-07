-- ============================================================
-- Migration: Full Text Search function
-- search_news() — single RPC call for all search/filter/sort/paging
-- ============================================================

-- ── Composite index for FTS + date sort (covers the common case) ─────────
CREATE INDEX IF NOT EXISTS news_user_fts_date_idx
  ON public.news (user_id, pub_date DESC)
  INCLUDE (id, title, source, is_read, is_bookmarked);

-- Source-level index for the source filter
CREATE INDEX IF NOT EXISTS news_source_idx
  ON public.news (user_id, source);

-- ─────────────────────────────────────────────────────────────────────────
-- Function: search_news
--
-- Parameters
--   p_query         TEXT        websearch syntax: "exact" +must -exclude
--   p_sources       TEXT[]      언론사 필터 (빈 배열 = 전체)
--   p_keyword_ids   UUID[]      키워드 필터 (빈 배열 = 전체)
--   p_date_from     TIMESTAMPTZ 시작일 (NULL = 제한없음)
--   p_date_to       TIMESTAMPTZ 종료일 (NULL = 제한없음)
--   p_is_bookmarked BOOLEAN     NULL=전체 / true=북마크만 / false=비북마크
--   p_is_read       BOOLEAN     NULL=전체 / true=읽음 / false=미읽음
--   p_sort_by       TEXT        'date_desc' | 'date_asc' | 'relevance'
--   p_limit         INT         페이지 크기 (max 100)
--   p_offset        INT         offset = (page-1) * limit
--
-- Returns one row per news item, plus two extra columns:
--   snippet     TEXT    — ts_headline 하이라이트 스니펫 (<<term>> 마커)
--   rank        FLOAT4  — ts_rank 관련도 점수
--   total_count BIGINT  — 전체 결과 수 (pagination 계산용, window function)
-- ─────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.search_news(
  p_user_id       UUID,
  p_query         TEXT        DEFAULT '',
  p_sources       TEXT[]      DEFAULT '{}',
  p_keyword_ids   UUID[]      DEFAULT '{}',
  p_date_from     TIMESTAMPTZ DEFAULT NULL,
  p_date_to       TIMESTAMPTZ DEFAULT NULL,
  p_is_bookmarked BOOLEAN     DEFAULT NULL,
  p_is_read       BOOLEAN     DEFAULT NULL,
  p_sort_by       TEXT        DEFAULT 'date_desc',
  p_limit         INT         DEFAULT 20,
  p_offset        INT         DEFAULT 0
)
RETURNS TABLE (
  id            UUID,
  naver_link    TEXT,
  original_link TEXT,
  title         TEXT,
  title_hash    TEXT,
  description   TEXT,
  pub_date      TIMESTAMPTZ,
  source        TEXT,
  keyword_id    UUID,
  user_id       UUID,
  is_read       BOOLEAN,
  is_bookmarked BOOLEAN,
  sentiment     TEXT,
  created_at    TIMESTAMPTZ,
  snippet       TEXT,
  rank          FLOAT4,
  total_count   BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
  v_tsquery  TSQUERY;
  v_use_fts  BOOLEAN := false;
  v_limit    INT     := LEAST(GREATEST(p_limit, 1), 100);   -- clamp 1–100
  v_offset   INT     := GREATEST(p_offset, 0);
BEGIN
  -- ── Build tsquery ──────────────────────────────────────────────────────
  -- Only attempt FTS for queries with 2+ characters.
  -- Short single-char queries fall back to ILIKE.
  IF length(trim(p_query)) >= 2 THEN
    BEGIN
      v_tsquery := websearch_to_tsquery('simple', trim(p_query));
      -- websearch_to_tsquery returns NULL for nonsense input
      v_use_fts := (v_tsquery IS NOT NULL);
    EXCEPTION WHEN OTHERS THEN
      v_use_fts := false;
    END;
  END IF;

  -- ── Main query ─────────────────────────────────────────────────────────
  RETURN QUERY
  WITH base AS (
    SELECT
      n.id,
      n.naver_link,
      n.original_link,
      n.title,
      n.title_hash,
      n.description,
      n.pub_date,
      n.source,
      n.keyword_id,
      n.user_id,
      n.is_read,
      n.is_bookmarked,
      n.sentiment,
      n.created_at,
      n.search_vector,

      -- ── Relevance rank ──────────────────────────────────────────────
      -- normalization=32: divides by rank + log(doclen), prevents long
      -- documents from dominating. Returns 0 when FTS not used.
      CASE
        WHEN v_use_fts
        THEN ts_rank(n.search_vector, v_tsquery, 32)
        ELSE 0.0::FLOAT4
      END AS _rank,

      -- ── Snippet (ts_headline) ────────────────────────────────────────
      -- Marks matched terms with << >> so the API client can highlight them.
      -- Uses title + description as the source document.
      CASE
        WHEN v_use_fts
        THEN ts_headline(
          'simple',
          coalesce(n.title, '') || '. ' || coalesce(n.description, ''),
          v_tsquery,
          'MaxFragments=2, MaxWords=15, MinWords=5, '
          'StartSel=<<, StopSel=>>, '
          'FragmentDelimiter= … '
        )
        ELSE NULL
      END AS _snippet

    FROM public.news n
    WHERE
      -- ── Owner ──────────────────────────────────────────────────────
      n.user_id = p_user_id

      -- ── Full Text Search (or ILIKE fallback) ───────────────────────
      AND (
        -- No query → return everything matching other filters
        trim(p_query) = ''

        -- FTS path: uses GIN index on search_vector
        OR (v_use_fts AND n.search_vector @@ v_tsquery)

        -- ILIKE fallback: single-char queries or tsquery parse failure
        OR (NOT v_use_fts AND trim(p_query) <> '' AND (
              n.title       ILIKE '%' || trim(p_query) || '%'
           OR n.description ILIKE '%' || trim(p_query) || '%'
        ))
      )

      -- ── Source filter ───────────────────────────────────────────────
      -- array_length returns NULL for empty array, which disables filter
      AND (
        array_length(p_sources, 1) IS NULL
        OR n.source = ANY(p_sources)
      )

      -- ── Keyword filter ──────────────────────────────────────────────
      AND (
        array_length(p_keyword_ids, 1) IS NULL
        OR n.keyword_id = ANY(p_keyword_ids)
      )

      -- ── Date range ──────────────────────────────────────────────────
      AND (p_date_from IS NULL OR n.pub_date >= p_date_from)
      AND (p_date_to   IS NULL OR n.pub_date <= p_date_to)

      -- ── Boolean flags ───────────────────────────────────────────────
      AND (p_is_bookmarked IS NULL OR n.is_bookmarked = p_is_bookmarked)
      AND (p_is_read       IS NULL OR n.is_read       = p_is_read)
  ),

  -- Window count: computed once over the full filtered set
  counted AS (
    SELECT
      base.*,
      COUNT(*) OVER() AS _total
    FROM base
  )

  SELECT
    c.id,
    c.naver_link,
    c.original_link,
    c.title,
    c.title_hash,
    c.description,
    c.pub_date,
    c.source,
    c.keyword_id,
    c.user_id,
    c.is_read,
    c.is_bookmarked,
    c.sentiment,
    c.created_at,
    c._snippet       AS snippet,
    c._rank          AS rank,
    c._total         AS total_count
  FROM counted c
  ORDER BY
    -- Sort by relevance when requested (highest rank first)
    CASE WHEN p_sort_by = 'relevance' THEN c._rank      END DESC NULLS LAST,
    -- Explicit ascending date
    CASE WHEN p_sort_by = 'date_asc'  THEN c.pub_date   END ASC  NULLS LAST,
    -- Default: newest first (also tiebreaker for relevance sort)
    c.pub_date DESC
  LIMIT  v_limit
  OFFSET v_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_news TO authenticated, service_role;


-- ─────────────────────────────────────────────────────────────────────────
-- Function: get_news_sources
-- Returns distinct source names with article counts for a user.
-- Used to populate the source filter dropdown in the UI.
-- ─────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_news_sources(
  p_user_id     UUID,
  p_date_from   TIMESTAMPTZ DEFAULT NULL,
  p_date_to     TIMESTAMPTZ DEFAULT NULL,
  p_keyword_ids UUID[]      DEFAULT '{}'
)
RETURNS TABLE (
  source       TEXT,
  news_count   BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT
    n.source,
    COUNT(*) AS news_count
  FROM public.news n
  WHERE
    n.user_id  = p_user_id
    AND n.source IS NOT NULL
    AND (p_date_from    IS NULL OR n.pub_date >= p_date_from)
    AND (p_date_to      IS NULL OR n.pub_date <= p_date_to)
    AND (
      array_length(p_keyword_ids, 1) IS NULL
      OR n.keyword_id = ANY(p_keyword_ids)
    )
  GROUP BY n.source
  ORDER BY news_count DESC, n.source;
$$;

GRANT EXECUTE ON FUNCTION public.get_news_sources TO authenticated, service_role;
