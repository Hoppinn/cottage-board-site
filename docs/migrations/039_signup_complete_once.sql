-- 회원당 signup_complete 이벤트를 한 건으로 제한한다.
-- 2026-12-12: 같은 회원(신소현)의 가입 이벤트가 12/3 이후 네 번 기록돼 새 회원 알림이 반복됐다.
-- 클라이언트 판정(upsertProfile)은 기기의 오래된 스크립트를 막지 못하므로 DB가 중복을 거부한다.
-- 실행: Supabase SQL Editor. 롤백: DROP INDEX public.page_events_signup_complete_once;
BEGIN;
SET LOCAL lock_timeout = '5s';

-- 1) 회원별 첫 기록만 남기고 중복을 지운다(실행 전 아래 SELECT로 대상을 먼저 확인).
--    SELECT id, user_id, created_at FROM public.page_events e
--    WHERE event_type = 'signup_complete' AND user_id IS NOT NULL
--      AND EXISTS (SELECT 1 FROM public.page_events f
--                  WHERE f.event_type = 'signup_complete' AND f.user_id = e.user_id
--                    AND (f.created_at, f.id) < (e.created_at, e.id));
DELETE FROM public.page_events e
WHERE e.event_type = 'signup_complete' AND e.user_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.page_events f
              WHERE f.event_type = 'signup_complete' AND f.user_id = e.user_id
                AND (f.created_at, f.id) < (e.created_at, e.id));

-- 2) 이후 같은 회원의 두 번째 signup_complete insert는 23505로 거부된다.
CREATE UNIQUE INDEX page_events_signup_complete_once
  ON public.page_events (user_id)
  WHERE event_type = 'signup_complete' AND user_id IS NOT NULL;

COMMIT;

-- 확인: 아래 두 값이 같아야 한다.
-- SELECT count(*), count(DISTINCT user_id) FROM public.page_events
-- WHERE event_type = 'signup_complete' AND user_id IS NOT NULL;
