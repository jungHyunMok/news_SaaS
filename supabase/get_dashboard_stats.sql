CREATE OR REPLACE FUNCTION get_dashboard_stats(p_user_id UUID)
RETURNS TABLE (
  total_news BIGINT,
  today_news BIGINT,
  active_keywords BIGINT,
  unread_news BIGINT,
  bookmarked_news BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    (SELECT COUNT(*) FROM public.news WHERE user_id = p_user_id),
    (SELECT COUNT(*) FROM public.news WHERE user_id = p_user_id AND pub_date >= CURRENT_DATE),
    (SELECT COUNT(*) FROM public.keywords WHERE user_id = p_user_id AND is_active = true),
    (SELECT COUNT(*) FROM public.news WHERE user_id = p_user_id AND is_read = false),
    (SELECT COUNT(*) FROM public.news WHERE user_id = p_user_id AND is_bookmarked = true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
