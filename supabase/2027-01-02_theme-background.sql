-- 화면 선택 배경이미지 (한 장만 저장). Supabase church-attendance 프로젝트, public 스키마만 바꾼다. 여러 번 실행해도 된다.
--  * 보기: 로그인한 교사·관리자
--  * 올리기·바꾸기·삭제: 계정 총괄(owner)만
begin;

create table if not exists public.theme_background (
  id int primary key default 1 check (id = 1),
  image text not null check (image ~ '^data:image/(jpeg|png|webp);base64,' and length(image) <= 720000),
  width int not null check (width > 0),
  height int not null check (height > 0),
  bytes int not null check (bytes > 0),
  updated_at timestamptz not null default now()
);
alter table public.theme_background enable row level security;
revoke all on public.theme_background from public, anon, authenticated;
grant select, insert, update, delete on public.theme_background to authenticated;

drop policy if exists theme_bg_read on public.theme_background;
create policy theme_bg_read on public.theme_background for select to authenticated using (is_member());
drop policy if exists theme_bg_insert on public.theme_background;
create policy theme_bg_insert on public.theme_background for insert to authenticated with check (is_member() and has_role('owner'));
drop policy if exists theme_bg_update on public.theme_background;
create policy theme_bg_update on public.theme_background for update to authenticated
  using (is_member() and has_role('owner')) with check (is_member() and has_role('owner'));
drop policy if exists theme_bg_delete on public.theme_background;
create policy theme_bg_delete on public.theme_background for delete to authenticated using (is_member() and has_role('owner'));

commit;

select count(*) as "배경이미지 권한 (4면 정상)" from pg_policies where schemaname = 'public' and tablename = 'theme_background';
