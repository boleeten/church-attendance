-- 학생 상태에 '진급예정' 추가 (다음 학년도에 4학년으로 올라올 학생을 미리 등록)
-- 기존 학생 데이터는 바뀌지 않습니다. 여러 번 실행해도 됩니다.
alter table public.students drop constraint if exists students_status_check;
alter table public.students add constraint students_status_check check (status in ('등록', '새친구', '장결자', '교회이동', '졸업', '진급예정'));
