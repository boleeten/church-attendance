-- 초등부 캘린더: 참석 확인 요청과 일정 댓글 (2026-12-30)
-- 실행 위치: Supabase church-attendance 프로젝트 › SQL Editor. 여러 번 실행해도 안전합니다.
-- ⚠️ public(초등부) 스키마 전용. junior(유년부) 스키마와 기존 기록은 건드리지 않습니다.
begin;

-- 일정에 '참석 확인 요청' 켜짐 여부
alter table public.calendar_events add column if not exists rsvp boolean not null default false;

-- 참석 답변: 교사마다 일정당 하나 (참석 yes / 불참 no / 확인 중 maybe)
create table if not exists public.calendar_replies (
  id text primary key, -- 일정id:교사id
  event_id text not null references public.calendar_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  answer text not null check (answer in ('yes', 'no', 'maybe')),
  updated_at timestamptz not null default now(),
  unique (event_id, user_id)
);
alter table public.calendar_replies enable row level security;
drop policy if exists calendar_replies_read on public.calendar_replies;
create policy calendar_replies_read on public.calendar_replies for select to authenticated using (public.is_member());
-- 본인 답변만 쓰고 고치고 지운다
drop policy if exists calendar_replies_write on public.calendar_replies;
create policy calendar_replies_write on public.calendar_replies for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member());

-- 일정 댓글
create table if not exists public.calendar_comments (
  id text primary key,
  event_id text not null references public.calendar_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists calendar_comments_event_idx on public.calendar_comments (event_id, created_at);
alter table public.calendar_comments enable row level security;
drop policy if exists calendar_comments_read on public.calendar_comments;
create policy calendar_comments_read on public.calendar_comments for select to authenticated using (public.is_member());
-- 쓰기: 본인 이름으로만 / 지우기: 쓴 사람이나 관리자
drop policy if exists calendar_comments_insert on public.calendar_comments;
create policy calendar_comments_insert on public.calendar_comments for insert to authenticated with check (user_id = auth.uid() and public.is_member());
drop policy if exists calendar_comments_delete on public.calendar_comments;
create policy calendar_comments_delete on public.calendar_comments for delete to authenticated using (user_id = auth.uid() or public.is_admin());

grant select, insert, update, delete on public.calendar_replies, public.calendar_comments to authenticated;
grant all on public.calendar_replies, public.calendar_comments to service_role;
revoke all on public.calendar_replies, public.calendar_comments from anon;

commit;

notify pgrst, 'reload schema';

-- 확인용: 둘 다 0 이 나오면 완료
select (select count(*) from public.calendar_replies) as "참석 답변", (select count(*) from public.calendar_comments) as "일정 댓글";
