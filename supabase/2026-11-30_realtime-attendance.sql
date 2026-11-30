-- 출석 실시간 반영: 교사가 출석을 체크하면 관리자 화면에 새로고침 없이 바로 보이게 한다.
-- Supabase 대시보드 > SQL Editor 에서 한 번 실행하세요. (다시 실행해도 안전)
do $$
declare t text;
begin
  foreach t in array array['student_marks', 'teacher_marks', 'sessions'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
