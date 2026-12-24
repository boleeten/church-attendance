-- 2026-12-24 양육일지: 학생마다 하나. 관리자가 CSV로 올리고, 관리자와 그 학생 반 교사가 본다.
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전하다.

create table if not exists public.care_logs (
  student_id text primary key references public.students (id) on delete cascade,
  school text not null default '',
  attendance text not null default '',
  worship text not null default '',
  training text not null default '',
  personality text not null default '',
  family text not null default '',
  health text not null default '',
  visit text not null default '',
  direction text not null default '',
  class_label text not null default '',
  teacher_label text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);
alter table public.care_logs enable row level security;

drop policy if exists care_read on public.care_logs;
create policy care_read on public.care_logs for select to authenticated using (is_admin() or teaches_student(student_id));
drop policy if exists care_write on public.care_logs;
create policy care_write on public.care_logs for all to authenticated using (is_admin()) with check (is_admin());

-- 확인용: '완료'가 나오면 끝
select case when to_regclass('public.care_logs') is not null then '완료: 양육일지 표가 준비되었습니다' else '실패' end as result;
