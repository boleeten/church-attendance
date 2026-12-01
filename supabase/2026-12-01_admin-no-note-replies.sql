-- 일반 관리자는 심방 답변(대화)과 심방 답변 관련 변경 이력을 볼 수 없게 한다.
-- 최고 관리자와, 그 학생 반을 맡은 교사는 지금처럼 볼 수 있다.
-- Supabase 대시보드 > SQL Editor 에서 한 번 실행하세요. (다시 실행해도 안전)

-- 심방 답변(대화): 최고 관리자 또는 그 학생 반 교사만
create or replace function public.sees_note(nid text) returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('super') or exists (select 1 from visit_notes n where n.id = nid and teaches_student(n.student_id));
$$;

-- 변경 이력: 일반 관리자에게는 '심방'으로 시작하는 기록(심방 대화 수정·삭제 등)을 숨긴다
drop policy if exists audit_read on public.audit_logs;
create policy audit_read on public.audit_logs for select to authenticated
  using (has_role('super') or (is_admin() and type not like '심방%'));

-- 예전 방식으로 노트 안에 저장된 답변(reply 칸)이 남아 있으면 대화로 옮겨 두었는지 확인용 (0이면 정상)
select count(*) as "노트 안에 남은 예전 답변 수" from public.visit_notes where coalesce(reply, '') <> '';
