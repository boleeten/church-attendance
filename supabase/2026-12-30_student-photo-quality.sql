-- 초등부: 학생 사진 화질 개선 (192px → 480px). 사진 한 장 크기 제한을 24,000자 → 100,000자(약 70KB)로 늘린다.
-- 실행 위치: Supabase church-attendance 프로젝트 › SQL Editor (public 스키마). 여러 번 실행해도 안전합니다.
-- 교사 사진 제한과 유년부(junior 스키마)는 건드리지 않습니다.

alter table public.students drop constraint if exists students_photo_size;
alter table public.students add constraint students_photo_size check (photo is null or (photo like 'data:image/%' and length(photo) <= 100000));

select count(photo) as "사진 등록 학생", coalesce(max(length(photo)), 0) as "가장 큰 사진(글자 수)" from public.students;
