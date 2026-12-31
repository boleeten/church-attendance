-- 초등부 성경통독 신청 (2026-12-31)
-- 실행 위치: Supabase church-attendance 프로젝트 › SQL Editor. 여러 번 실행해도 안전합니다.
-- ⚠️ public(초등부) 스키마 전용. junior(유년부) 스키마와 기존 기록은 건드리지 않습니다.
--
-- 공개 신청 페이지(/apply/bible)는 로그인 없이 쓰므로, 로그인하지 않은 사람(anon)은
--   · 신청을 받는 중인 회차의 이름만 읽고
--   · 그 회차에 신청서를 '넣기'만 할 수 있습니다. (학생 명단·다른 신청서는 읽지 못함)
begin;

-- 모집 회차 (예: 2027 성경통독)
create table if not exists public.bible_rounds (
  id text primary key,
  title text not null check (char_length(title) between 1 and 40),
  year int not null check (year between 2000 and 2100),
  no int not null default 1 check (no between 1 and 3), -- 그해 몇 번째 모집 (1년에 최대 3회)
  intro text not null default '' check (char_length(intro) <= 2000), -- 신청 페이지 안내문
  open boolean not null default false,
  created_at timestamptz not null default now()
);
-- 이 파일을 예전에 실행했어도 회차 칸을 더한다
alter table public.bible_rounds add column if not exists no int not null default 1 check (no between 1 and 3);
alter table public.bible_rounds add column if not exists intro text not null default '' check (char_length(intro) <= 2000);
create unique index if not exists bible_rounds_year_no on public.bible_rounds (year, no);
alter table public.bible_rounds enable row level security;
drop policy if exists bible_rounds_read_open on public.bible_rounds;
create policy bible_rounds_read_open on public.bible_rounds for select to anon using (open);
drop policy if exists bible_rounds_read on public.bible_rounds;
create policy bible_rounds_read on public.bible_rounds for select to authenticated using (open or public.is_member());
drop policy if exists bible_rounds_write on public.bible_rounds;
create policy bible_rounds_write on public.bible_rounds for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 신청서
create table if not exists public.bible_applications (
  id text primary key,
  round_id text not null references public.bible_rounds (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  group_no int check (group_no between 1 and 2),
  grade int check (grade between 1 and 6),
  class_no int check (class_no between 0 and 20),
  phone text not null default '' check (char_length(phone) <= 30),
  hope text not null default '' check (char_length(hope) <= 500),
  student_id text references public.students (id) on delete set null,
  source text not null default 'form' check (source in ('form', 'import')),
  canceled boolean not null default false,
  new_friend boolean not null default false,
  pledge_student text not null default '' check (char_length(pledge_student) <= 30),
  pledge_parent text not null default '' check (char_length(pledge_parent) <= 30),
  created_at timestamptz not null default now()
);
-- 이 파일을 예전에 실행했어도 예배(1부·2부) 칸을 더한다
alter table public.bible_applications add column if not exists group_no int check (group_no between 1 and 2);
-- 이 파일을 예전에 실행했어도 '취소됨' 칸을 더한다
alter table public.bible_applications add column if not exists canceled boolean not null default false;
-- 구글폼과 같은 항목: 새친구, 학생·부모님 서약
alter table public.bible_applications add column if not exists new_friend boolean not null default false;
alter table public.bible_applications add column if not exists pledge_student text not null default '' check (char_length(pledge_student) <= 30);
alter table public.bible_applications add column if not exists pledge_parent text not null default '' check (char_length(pledge_parent) <= 30);
create index if not exists bible_applications_round on public.bible_applications (round_id);
create index if not exists bible_applications_student on public.bible_applications (student_id);
alter table public.bible_applications enable row level security;

-- 누구나(로그인 없이도): 신청을 받는 중인 회차에, 학생 연결 없이 '신청 페이지' 신청서만 넣는다
drop policy if exists bible_applications_submit on public.bible_applications;
create policy bible_applications_submit on public.bible_applications for insert to anon, authenticated
  with check (
    source = 'form' and student_id is null and not canceled
    and exists (select 1 from public.bible_rounds r where r.id = round_id and r.open)
  );
-- 교사·관리자는 읽고, 관리자만 고치고(학생 연결)·가져오고·지운다
drop policy if exists bible_applications_read on public.bible_applications;
create policy bible_applications_read on public.bible_applications for select to authenticated using (public.is_member());
drop policy if exists bible_applications_admin on public.bible_applications;
create policy bible_applications_admin on public.bible_applications for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.bible_rounds to anon;
grant insert on public.bible_applications to anon;
grant select, insert, update, delete on public.bible_rounds, public.bible_applications to authenticated;

commit;

-- 확인: '성경통독 회차 0 / 신청서 0' 이 나오면 성공입니다.
select '성경통독 회차 ' || (select count(*) from public.bible_rounds) || ' / 신청서 ' || (select count(*) from public.bible_applications) as result;
