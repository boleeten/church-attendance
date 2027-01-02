-- 초등부 부장 홈: 이번 달 생일 (2027-01-02)
-- 실행 위치: Supabase church-attendance 프로젝트 › SQL Editor. 여러 번 실행해도 안전합니다.
-- public(초등부) 스키마에 함수 하나만 더합니다. 학생 정보와 junior(유년부) 스키마는 바뀌지 않습니다.
begin;

-- 부장 홈의 '이번 달 생일': 부장교사는 학생 표를 읽을 수 없으므로, 생일 표시에 필요한 이름·반·월·일만 돌려준다.
-- 태어난 해, 연락처, 사진은 내보내지 않는다. 부장교사와 관리자만 결과를 받는다.
create or replace function public.month_birthdays(m int)
returns table (id text, name text, class_id text, day int)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.class_id, extract(day from s.birth_date)::int
  from students s
  where (is_admin() or has_role('head'))
    and extract(month from s.birth_date) = m
    and s.status not in ('졸업', '교회이동', '진급예정')
  order by 4, 2;
$$;
revoke all on function public.month_birthdays(int) from public, anon;
grant execute on function public.month_birthdays(int) to authenticated;

commit;

select count(*) as "생일 함수 (1이면 정상)" from pg_proc where oid = 'public.month_birthdays(int)'::regprocedure;
