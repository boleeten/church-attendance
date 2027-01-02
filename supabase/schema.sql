-- 주님의교회 초등부 출석관리 — Supabase 스키마와 권한 정책(RLS)
-- 사용법: Supabase 대시보드 → SQL Editor 에 전체를 붙여넣고 실행한다.
-- 여러 번 실행해도 된다. 로컬 Postgres(PGlite)에서 문법과 역할별 권한을 시험했고, 실제 Supabase 프로젝트 적용은 README의 점검 항목을 확인할 것.

-- ───────── 테이블 ─────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login_id text not null unique,            -- 로그인 아이디. Auth 이메일은 `${login_id}@attendance.local`
  name text not null,
  roles text[] not null default '{teacher}', -- teacher | head | admin | super | owner
  "group" int check ("group" in (1, 2)),
  title text,
  active boolean not null default true,
  must_change_password boolean not null default true,
  push_allowed boolean not null default false,
  admin_scope text
);

create table if not exists public.classes (
  id text primary key,                       -- 예: g1-4-1, 새친구반은 g1-new
  "group" int not null check ("group" in (1, 2)),
  grade int not null check (grade = 0 or grade between 4 and 6), -- 0 = 새친구반
  no int not null,
  capacity int not null default 10,
  unique ("group", grade, no)
);

create table if not exists public.teacher_assignments (
  user_id uuid not null references public.profiles (id) on delete cascade,
  class_id text not null references public.classes (id) on delete cascade,
  kind text not null check (kind in ('담임', '보조')),
  primary key (user_id, class_id, kind)
);

create table if not exists public.students (
  id text primary key,
  name text not null,
  gender text check (gender in ('남', '여')),
  birth_date date, -- 생년월일. 관리자와 그 반 교사가 입력·수정
  class_id text references public.classes (id), -- 비어 있으면 반 미배정
  status text not null default '등록' check (status in ('등록', '새친구', '장결자', '교회이동', '졸업', '진급예정')),
  phone text not null default '',
  guardian_phone text not null default '',
  guardian_rel text not null default '모',
  photo text  -- 잘라서 줄인 480×480 이미지(data URL). 원본은 저장하지 않는다
);
-- 사진 용량 제한(약 18KB 이하): 무료 한도(DB 500MB) 안에서 관리하기 위한 장치
alter table public.students drop constraint if exists students_photo_size;
alter table public.students add constraint students_photo_size check (photo is null or (photo like 'data:image/%' and length(photo) <= 100000));

-- 같은 주일·같은 학생의 출석은 한 줄만 존재한다(중복 방지). 줄이 없으면 미확인.
create table if not exists public.student_marks (
  date date not null,
  student_id text not null references public.students (id) on delete cascade,
  mark text not null check (mark in ('P', 'A')),
  primary key (date, student_id)
);

create table if not exists public.teacher_marks (
  date date not null,
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  mark text not null check (mark in ('P', 'A')),
  primary key (date, teacher_id)
);

-- 출석부 완료 상태. target 은 `class:<반 id>` 또는 `group:<1|2>`
create table if not exists public.sessions (
  date date not null,
  target text not null,
  completed boolean not null default false,
  saved_at timestamptz not null default now(),
  saved_by uuid references public.profiles (id),
  primary key (date, target)
);

create table if not exists public.visit_notes (
  id text primary key,
  student_id text not null references public.students (id) on delete cascade,
  date date not null,
  reason text,
  content text not null default '',
  author_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);
-- 최고 관리자의 심방 답변 (이미 만든 DB에도 다시 실행하면 열이 추가된다)
alter table public.visit_notes add column if not exists reply text;
alter table public.visit_notes add column if not exists reply_by uuid references public.profiles (id);
alter table public.visit_notes add column if not exists reply_at timestamptz;

create table if not exists public.notifications (
  id text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  date date not null,
  created_at timestamptz not null default now(),
  read boolean not null default false
);
alter table public.notifications add column if not exists link text;

create table if not exists public.notification_logs (
  id text primary key,
  at timestamptz not null default now(),
  mode text not null,
  user_id uuid references public.profiles (id) on delete set null,
  target text not null,
  result text not null
);

create table if not exists public.audit_logs (
  id text primary key,
  at timestamptz not null default now(),
  actor_id text not null,
  type text not null,
  target text not null,
  before text not null default '',
  after text not null default ''
);

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'
);
insert into public.settings (id) values (1) on conflict do nothing;

create table if not exists public.push_subscriptions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null,
  subscription jsonb not null,
  primary key (user_id, endpoint)
);

-- ───────── 권한 확인 함수 ─────────
create or replace function public.has_role(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active and r = any (roles));
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active and roles && array['admin', 'super']);
$$;

-- 관리자가 발급한 활성 계정(프로필이 있는 교사)인지. 스스로 가입한 계정은 프로필이 없으므로 false
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active);
$$;

create or replace function public.my_group() returns int
language sql stable security definer set search_path = public as $$
  select "group" from profiles where id = auth.uid();
$$;

create or replace function public.teaches(cid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from teacher_assignments a join profiles p on p.id = a.user_id where a.user_id = auth.uid() and p.active and a.class_id = cid);
$$;

create or replace function public.teaches_student(sid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from students s join teacher_assignments a on a.class_id = s.class_id join profiles p on p.id = a.user_id where s.id = sid and a.user_id = auth.uid() and p.active);
$$;

-- ───────── 계정 보호 트리거 ─────────
-- 본인은 알림 허용·비밀번호 변경 플래그만 바꿀 수 있고, 최고 관리자 계정은 목사님(owner)만 바꿀 수 있다.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;            -- 서비스 키(서버)는 통과
  if 'owner' = any (old.roles) and auth.uid() <> old.id then
    raise exception '목사님 계정은 변경할 수 없습니다.';
  end if;
  if 'super' = any (old.roles) and auth.uid() <> old.id and not has_role('owner') then
    raise exception '최고 관리자 계정은 목사님만 변경할 수 있습니다.';
  end if;
  if new.roles is distinct from old.roles and (new.roles && array['super', 'owner'] or old.roles && array['super', 'owner']) and not has_role('owner') then
    raise exception '최고 관리자 권한은 목사님만 부여하거나 해제할 수 있습니다.';
  end if;
  if not is_admin() or (new.roles is distinct from old.roles and not has_role('super')) then
    new.roles := old.roles;
  end if;
  if not is_admin() then
    new.login_id := old.login_id; new.name := old.name; new."group" := old."group";
    new.title := old.title; new.active := old.active; new.admin_scope := old.admin_scope;
  end if;
  return new;
end $$;

drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles for each row execute function public.guard_profile();

-- 담당 교사는 학생의 사진·생년월일·성별·연락처를 바꿀 수 있다. 이름·반·상태는 관리자만.
create or replace function public.guard_student() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_admin() then return new; end if;
  new.name := old.name; new.class_id := old.class_id; new.status := old.status;
  return new;
end $$;

drop trigger if exists guard_student on public.students;
create trigger guard_student before update on public.students for each row execute function public.guard_student();

-- 심방 답변은 최고 관리자만 쓰고 고친다. 노트 본문·사유는 작성자(또는 관리자)만 바꾼다.
create or replace function public.guard_note() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    if not has_role('super') then new.reply := null; new.reply_by := null; new.reply_at := null; end if;
    return new;
  end if;
  if not has_role('super') then
    new.reply := old.reply; new.reply_by := old.reply_by; new.reply_at := old.reply_at;
  elsif new.reply is distinct from old.reply then
    new.reply_by := case when new.reply is null then null else auth.uid() end;
    new.reply_at := case when new.reply is null then null else now() end;
  end if;
  if old.author_id <> auth.uid() and not is_admin() then
    new.content := old.content; new.reason := old.reason;
  end if;
  new.author_id := old.author_id; new.student_id := old.student_id;
  return new;
end $$;

drop trigger if exists guard_note on public.visit_notes;
create trigger guard_note before insert or update on public.visit_notes for each row execute function public.guard_note();

-- ───────── RLS ─────────
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.teacher_assignments enable row level security;
alter table public.students enable row level security;
alter table public.student_marks enable row level security;
alter table public.teacher_marks enable row level security;
alter table public.sessions enable row level security;
alter table public.visit_notes enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_logs enable row level security;
alter table public.audit_logs enable row level security;
alter table public.settings enable row level security;
alter table public.push_subscriptions enable row level security;

-- 이름·담당 표시를 위해 등록된 교사는 프로필·반·배정을 읽을 수 있다. (본인 프로필은 비활성이어도 읽어서 '사용 중지' 안내를 띄운다)
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or is_member());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());

drop policy if exists classes_read on public.classes;
create policy classes_read on public.classes for select to authenticated using (is_member());
drop policy if exists classes_write on public.classes;
create policy classes_write on public.classes for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists assign_read on public.teacher_assignments;
create policy assign_read on public.teacher_assignments for select to authenticated using (is_member());
drop policy if exists assign_write on public.teacher_assignments;
create policy assign_write on public.teacher_assignments for all to authenticated using (is_admin()) with check (is_admin());

-- 일반 교사는 담당 반 학생만 볼 수 있다.
drop policy if exists students_read on public.students;
create policy students_read on public.students for select to authenticated using (is_admin() or teaches(class_id));
drop policy if exists students_insert on public.students;
create policy students_insert on public.students for insert to authenticated with check (is_admin());
drop policy if exists students_update on public.students;
create policy students_update on public.students for update to authenticated using (is_admin() or teaches(class_id)) with check (is_admin() or teaches(class_id));
drop policy if exists students_delete on public.students;
create policy students_delete on public.students for delete to authenticated using (is_admin());

drop policy if exists smarks_all on public.student_marks;
create policy smarks_all on public.student_marks for all to authenticated
  using (is_admin() or teaches_student(student_id)) with check (is_admin() or teaches_student(student_id));

-- 부장교사는 자기 부서 교사(본인 포함)만, 교사는 본인 기록만 읽는다.
drop policy if exists tmarks_read on public.teacher_marks;
create policy tmarks_read on public.teacher_marks for select to authenticated
  using (is_admin() or teacher_id = auth.uid() or (has_role('head') and (select "group" from public.profiles p where p.id = teacher_id) = my_group()));
drop policy if exists tmarks_write on public.teacher_marks;
create policy tmarks_write on public.teacher_marks for all to authenticated
  using (is_admin() or (has_role('head') and (select "group" from public.profiles p where p.id = teacher_id) = my_group()))
  with check (is_admin() or (has_role('head') and (select "group" from public.profiles p where p.id = teacher_id) = my_group()));

drop policy if exists sessions_read on public.sessions;
create policy sessions_read on public.sessions for select to authenticated using (is_member());
drop policy if exists sessions_write on public.sessions;
create policy sessions_write on public.sessions for all to authenticated
  using (is_admin() or (target like 'class:%' and teaches(substr(target, 7))) or (has_role('head') and target = 'group:' || my_group()))
  with check (is_admin() or (target like 'class:%' and teaches(substr(target, 7))) or (has_role('head') and target = 'group:' || my_group()));

drop policy if exists notes_read on public.visit_notes;
create policy notes_read on public.visit_notes for select to authenticated using (is_admin() or teaches_student(student_id));
drop policy if exists notes_insert on public.visit_notes;
create policy notes_insert on public.visit_notes for insert to authenticated with check (author_id = auth.uid() and (is_admin() or teaches_student(student_id)));
drop policy if exists notes_update on public.visit_notes;
create policy notes_update on public.visit_notes for update to authenticated using (author_id = auth.uid() or is_admin()) with check (author_id = auth.uid() or is_admin());

drop policy if exists notif_read on public.notifications;
create policy notif_read on public.notifications for select to authenticated using (user_id = auth.uid() or is_admin());
drop policy if exists notif_update on public.notifications;
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid() or is_admin()) with check (user_id = auth.uid() or is_admin());
drop policy if exists notif_insert on public.notifications;
create policy notif_insert on public.notifications for insert to authenticated with check (is_admin());

drop policy if exists nlogs_all on public.notification_logs;
create policy nlogs_all on public.notification_logs for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists audit_read on public.audit_logs;
create policy audit_read on public.audit_logs for select to authenticated using (is_admin());
drop policy if exists audit_insert on public.audit_logs;
create policy audit_insert on public.audit_logs for insert to authenticated with check (actor_id = auth.uid()::text and is_member());
drop policy if exists audit_update on public.audit_logs;
create policy audit_update on public.audit_logs for update to authenticated using (false);

drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select to authenticated using (is_member());
drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings for all to authenticated using (is_admin()) with check (is_admin());

drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────── 기본 반 편성 (1부 12개 반, 2부 9개 반) ─────────
insert into public.classes (id, "group", grade, no)
select 'g' || g || '-' || gr || '-' || n, g, gr, n
from (values (1), (2)) as groups (g), generate_series(4, 6) as gr, generate_series(1, 4) as n
where n <= case when g = 1 then 4 else 3 end
on conflict do nothing;

-- 학생 상태에 '졸업' 추가 (이미 만든 DB에도 적용되도록 제약을 다시 만든다. 여러 번 실행해도 된다)
alter table public.students drop constraint if exists students_status_check;
alter table public.students add constraint students_status_check check (status in ('등록', '장결자', '교회이동', '졸업'));

-- 학생 성별 추가 (이미 만든 DB에도 적용. 여러 번 실행해도 된다)
alter table public.students add column if not exists gender text;
alter table public.students drop constraint if exists students_gender_check;
alter table public.students add constraint students_gender_check check (gender is null or gender in ('남', '여'));

-- 학생 반 미배정 허용(엑셀 일괄 등록 시 이름만 있어도 등록)
alter table public.students alter column class_id drop not null;

-- 학생 생년월일 (관리자·담당 교사 입력)
alter table public.students add column if not exists birth_date date;

-- 새친구반: 부마다 하나(학년 0). 담임 배정·출석체크는 다른 반과 같고 진급·졸업에서는 빠진다.
do $$
declare r record;
begin
  for r in select conname from pg_constraint where conrelid = 'public.classes'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%grade%' loop
    execute format('alter table public.classes drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.classes add constraint classes_grade_check check (grade = 0 or grade between 4 and 6);
insert into public.classes (id, "group", grade, no, capacity) values ('g1-new', 1, 0, 1, 10), ('g2-new', 2, 0, 1, 10) on conflict (id) do nothing;

-- 학생 상태 '새친구' (새친구반 학생). 새친구반에 있던 '등록' 학생은 '새친구'로 바꾼다.
alter table public.students drop constraint if exists students_status_check;
alter table public.students add constraint students_status_check check (status in ('등록', '새친구', '장결자', '교회이동', '졸업', '진급예정'));
update public.students set status = '새친구' where status = '등록' and class_id in (select id from public.classes where grade = 0);

-- ───────── 교사별 메세지 전달 (2026-11-18) ─────────
-- 1) 메세지 본문 (여러 명에게 보내도 1건)
create table if not exists public.teacher_messages (
  id text primary key,
  title text not null check (char_length(title) between 1 and 50),
  body text not null default '' check (char_length(body) <= 5000),
  images text[] not null default '{}',          -- 저장소 경로: {메세지id}/{번호}.jpg
  links jsonb not null default '[]',            -- [{ "url": "https://…", "label": "…" }]
  sender_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2) 받는 사람과 읽음 기록 (교사마다 1줄)
create table if not exists public.teacher_message_recipients (
  message_id text not null references public.teacher_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz,
  primary key (message_id, user_id)
);
create index if not exists tmr_user_idx on public.teacher_message_recipients (user_id);

alter table public.teacher_messages enable row level security;
alter table public.teacher_message_recipients enable row level security;

-- 받는 사람인지 확인 (정책 안에서 서로 참조하며 무한 반복되지 않도록 함수로 분리)
create or replace function public.receives_message(mid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from teacher_message_recipients r join profiles p on p.id = r.user_id where r.message_id = mid and r.user_id = auth.uid() and p.active);
$$;

-- 메세지: 관리자는 전부, 교사는 자기에게 온 것만 읽는다. 보내기·삭제는 관리자만.
drop policy if exists tmsg_read on public.teacher_messages;
create policy tmsg_read on public.teacher_messages for select to authenticated using (is_admin() or receives_message(id));
drop policy if exists tmsg_insert on public.teacher_messages;
create policy tmsg_insert on public.teacher_messages for insert to authenticated with check (is_admin());
drop policy if exists tmsg_delete on public.teacher_messages;
create policy tmsg_delete on public.teacher_messages for delete to authenticated using (is_admin());

-- 받는 사람: 관리자는 전부, 교사는 본인 줄만 읽는다. 교사는 본인 줄의 '읽은 시각'만 바꿀 수 있다.
drop policy if exists tmr_read on public.teacher_message_recipients;
create policy tmr_read on public.teacher_message_recipients for select to authenticated using (is_admin() or (user_id = auth.uid() and is_member()));
drop policy if exists tmr_insert on public.teacher_message_recipients;
create policy tmr_insert on public.teacher_message_recipients for insert to authenticated with check (is_admin());
drop policy if exists tmr_delete on public.teacher_message_recipients;
create policy tmr_delete on public.teacher_message_recipients for delete to authenticated using (is_admin());
drop policy if exists tmr_update on public.teacher_message_recipients;
create policy tmr_update on public.teacher_message_recipients for update to authenticated
  using (user_id = auth.uid() and is_member()) with check (user_id = auth.uid() and is_member());
revoke update on public.teacher_message_recipients from authenticated;
grant update (read_at) on public.teacher_message_recipients to authenticated;

-- 3) 사진 저장소: 비공개, 장당 500KB, 사진 형식만
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-images', 'message-images', false, 512000, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 512000, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists msgimg_read on storage.objects;
create policy msgimg_read on storage.objects for select to authenticated
  using (bucket_id = 'message-images' and (is_admin() or receives_message((storage.foldername(name))[1])));
drop policy if exists msgimg_insert on storage.objects;
create policy msgimg_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'message-images' and is_admin());
drop policy if exists msgimg_delete on storage.objects;
create policy msgimg_delete on storage.objects for delete to authenticated
  using (bucket_id = 'message-images' and is_admin());

-- 2026-11-18 메세지 내용 5,000자로 늘림 (이미 만든 표용)
alter table public.teacher_messages drop constraint if exists teacher_messages_body_check;
alter table public.teacher_messages add constraint teacher_messages_body_check check (char_length(body) <= 5000);

-- ───────── 메세지 회수 / 삭제 분리 (2026-11-18) ─────────
alter table public.teacher_messages add column if not exists hidden_at timestamptz;
alter table public.teacher_message_recipients add column if not exists deleted_at timestamptz;

-- 관리자는 메세지를 숨김 처리(수정)할 수 있다
drop policy if exists tmsg_update on public.teacher_messages;
create policy tmsg_update on public.teacher_messages for update to authenticated using (is_admin()) with check (is_admin());

-- 교사는 본인 줄의 '읽은 시각'과 '지운 시각'만 바꿀 수 있다
revoke update on public.teacher_message_recipients from authenticated;
grant update (read_at, deleted_at) on public.teacher_message_recipients to authenticated;

-- 교사가 지운 메세지는 본문·사진도 더 이상 열 수 없게 한다
create or replace function public.receives_message(mid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from teacher_message_recipients r join profiles p on p.id = r.user_id where r.message_id = mid and r.user_id = auth.uid() and r.deleted_at is null and p.active);
$$;

-- ───────── 심방노트 대화 (2026-11-23) ─────────

create table if not exists public.note_comments (
  id text primary key,
  note_id text not null references public.visit_notes (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists note_comments_note_idx on public.note_comments (note_id, created_at);
alter table public.note_comments enable row level security;

-- 그 심방노트를 볼 수 있는 사람인지 (관리자 또는 그 학생 반 교사)
create or replace function public.sees_note(nid text) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (select 1 from visit_notes n where n.id = nid and teaches_student(n.student_id));
$$;

drop policy if exists ncom_read on public.note_comments;
create policy ncom_read on public.note_comments for select to authenticated using (sees_note(note_id));
drop policy if exists ncom_insert on public.note_comments;
create policy ncom_insert on public.note_comments for insert to authenticated
  with check (author_id = auth.uid() and is_member() and (has_role('super') or exists (select 1 from visit_notes n where n.id = note_id and teaches_student(n.student_id))));
drop policy if exists ncom_update on public.note_comments;
create policy ncom_update on public.note_comments for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists ncom_delete on public.note_comments;
create policy ncom_delete on public.note_comments for delete to authenticated using (author_id = auth.uid());

-- ───────── 양육일지 (2026-12-24) ─────────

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

-- ───────── 화면 선택 배경이미지 (2027-01-02) ─────────
--  * 보기: 로그인한 교사·관리자
--  * 올리기·바꾸기·삭제: 계정 총괄(owner)만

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


