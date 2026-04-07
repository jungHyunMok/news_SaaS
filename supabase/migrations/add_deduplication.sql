-- ============================================================
-- Migration: Deduplication support
-- - title_hash column (SHA-256 of normalized title)
-- - GIN trigram index on title for similarity queries
-- - check_similar_news() function for batch fuzzy dedup
-- ============================================================

-- pg_trgm is already enabled in schema.sql, but safe to repeat
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Add title_hash column
ALTER TABLE public.news
  ADD COLUMN IF NOT EXISTS title_hash TEXT;

-- 2. Backfill title_hash for existing rows using md5 (no pgcrypto needed)
--    Real SHA-256 is computed in application layer; here we use md5 as fallback
UPDATE public.news
  SET title_hash = md5(lower(regexp_replace(title, '[^\w\s가-힣]', '', 'g')))
  WHERE title_hash IS NULL;

-- 3. Unique index: one title per (user_id, title_hash)
--    Allows same article to be stored for different users
CREATE UNIQUE INDEX IF NOT EXISTS news_user_title_hash_idx
  ON public.news (user_id, title_hash)
  WHERE title_hash IS NOT NULL;

-- 4. GIN trigram index on title for similarity() queries (fast fuzzy search)
CREATE INDEX IF NOT EXISTS news_title_trgm_idx
  ON public.news USING GIN (title gin_trgm_ops);

-- 5. Composite index for cron duplicate lookups (user + recent date)
CREATE INDEX IF NOT EXISTS news_user_pub_date_idx
  ON public.news (user_id, pub_date DESC);

-- ============================================================
-- Function: check_similar_news
-- Takes an array of (title, title_hash) pairs and returns
-- which ones are duplicates (exact hash OR high trgm similarity).
--
-- Returns rows where is_duplicate = true.
-- Application filters these out before insert.
-- ============================================================
CREATE OR REPLACE FUNCTION public.check_similar_news(
  p_user_id    UUID,
  p_titles     TEXT[],      -- array of normalized titles to check
  p_hashes     TEXT[],      -- parallel array of title_hash values
  p_sim_threshold FLOAT DEFAULT 0.82,
  p_lookback_days INT DEFAULT 7
)
RETURNS TABLE (
  idx          INT,    -- position in input array (0-based)
  title        TEXT,
  title_hash   TEXT,
  is_duplicate BOOLEAN,
  dup_reason   TEXT    -- 'hash' | 'similarity'
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  cutoff TIMESTAMPTZ := now() - (p_lookback_days || ' days')::INTERVAL;
BEGIN
  RETURN QUERY
  WITH
    -- Unnest input into a rowset
    input AS (
      SELECT
        t.ordinality - 1     AS idx,
        t.val                AS title,
        h.val                AS title_hash
      FROM
        unnest(p_titles) WITH ORDINALITY AS t(val, ordinality)
        JOIN unnest(p_hashes) WITH ORDINALITY AS h(val, ordinality)
          ON t.ordinality = h.ordinality
    ),
    -- Stage 1: exact hash match against any existing row for this user
    hash_dups AS (
      SELECT DISTINCT i.idx, i.title, i.title_hash, 'hash'::TEXT AS reason
      FROM input i
      WHERE EXISTS (
        SELECT 1 FROM public.news n
        WHERE n.user_id = p_user_id
          AND n.title_hash = i.title_hash
        LIMIT 1
      )
    ),
    -- Stage 2: trigram similarity against recent rows (bounded by lookback)
    sim_dups AS (
      SELECT DISTINCT i.idx, i.title, i.title_hash, 'similarity'::TEXT AS reason
      FROM input i
      WHERE i.idx NOT IN (SELECT hd.idx FROM hash_dups hd)  -- skip already-caught
        AND EXISTS (
          SELECT 1 FROM public.news n
          WHERE n.user_id = p_user_id
            AND n.pub_date >= cutoff
            AND similarity(n.title, i.title) >= p_sim_threshold
          LIMIT 1
        )
    ),
    -- Union both duplicate sets
    all_dups AS (
      SELECT * FROM hash_dups
      UNION ALL
      SELECT * FROM sim_dups
    )
  SELECT
    i.idx,
    i.title,
    i.title_hash,
    (ad.idx IS NOT NULL)  AS is_duplicate,
    coalesce(ad.reason, 'none') AS dup_reason
  FROM input i
  LEFT JOIN all_dups ad ON i.idx = ad.idx
  ORDER BY i.idx;
END;
$$;

-- Grant execution to authenticated users and service role
GRANT EXECUTE ON FUNCTION public.check_similar_news TO authenticated, service_role;
