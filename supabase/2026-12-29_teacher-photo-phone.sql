-- 초등부: 교사 사진·전화번호
-- 실행 위치: Supabase church-attendance 프로젝트 › SQL Editor (public 스키마). 여러 번 실행해도 안전합니다.
-- 유년부(junior 스키마)와 다른 테이블은 건드리지 않습니다.
--
-- 권한
--  * 본인: 자기 사진·전화번호를 고칠 수 있다 (기존 profiles_update 정책: id = auth.uid())
--  * 관리자: 교사 전화번호를 고칠 수 있다 (기존 정책 is_admin(), 최고 관리자 계정은 계정 총괄만)
--  * 사진: 본인과 계정 총괄(owner)만 바꿀 수 있다 (아래 트리거)

alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists photo text;

-- 사진은 작게 줄인 이미지만 (앱이 약 12KB로 줄여서 보낸다)
alter table public.profiles drop constraint if exists profiles_photo_size;
alter table public.profiles add constraint profiles_photo_size check (photo is null or length(photo) <= 24000);

-- 본인·계정 총괄이 아닌 사람이 사진을 바꾸면 원래 사진을 그대로 둔다
create or replace function public.guard_profile_photo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;            -- 서비스 키(서버)는 통과
  if new.photo is distinct from old.photo and auth.uid() <> old.id and not has_role('owner') then
    new.photo := old.photo;
  end if;
  return new;
end $$;
drop trigger if exists guard_profile_photo on public.profiles;
create trigger guard_profile_photo before update on public.profiles for each row execute function public.guard_profile_photo();

select count(*) filter (where phone <> '') as "전화번호 등록", count(photo) as "사진 등록" from public.profiles;
