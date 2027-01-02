// Supabase 연동. 환경 변수가 없으면 모든 함수가 아무 일도 하지 않고, 앱은 데모 모드로 동작한다.
// 로그인 아이디는 Supabase Auth의 이메일 `${아이디}@attendance.local` 로 매핑한다.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { makeThumb } from "./image";
import { thumbPath } from "./thumb";
import { defaultSettings } from "./seed";
import type { ThemeBg } from "./themeBg";
import type { BibleApp, BibleRound, CalendarEvent, CareLog, Data, EventComment, EventReply, Mark, MessageReceipt, NoteComment, TeacherMessage, User } from "./types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const remoteEnabled = Boolean(url && key);
const sb: SupabaseClient | null = remoteEnabled ? createClient(url!, key!) : null;

const EMAIL_DOMAIN = "attendance.local";
const MSG_BUCKET = "message-images";
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const mapKeys = (o: Record<string, unknown>, f: (k: string) => string) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [f(k), v]));

export function toast(message: string, kind: "info" | "error" = "info") {
  window.dispatchEvent(new CustomEvent("ca-toast", { detail: { message, kind } }));
}

const fail = (table: string, message: string) => toast(`저장 실패 (${table}): ${message}`, "error");

type FetchOpts = {
  /** 받을 칸 (기본: 전부). 큰 칸(학생 사진 등)을 처음 화면에서 빼고 받을 때 쓴다 */
  columns?: string;
  /** 이 시각 이후 줄만 (칸 이름, ISO 시각) */
  since?: [string, string];
  /** 최신순으로 이 줄 수까지만 (칸 이름, 줄 수) */
  latest?: [string, number];
};

const PAGE = 1000;

/**
 * 표 하나를 받는다. 1000줄이 넘으면 전체 줄 수를 먼저 알아낸 뒤 나머지 쪽을 동시에 받는다.
 * (예전에는 1000줄씩 차례로 받아서 출석 기록이 쌓일수록 첫 화면이 느려졌다)
 */
async function fetchAll<T>(table: string, opts: FetchOpts = {}): Promise<T[]> {
  const page = (from: number, count = false) => {
    let q = sb!.from(table).select(opts.columns ?? "*", count ? { count: "exact" } : undefined);
    if (opts.since) q = q.gte(opts.since[0], opts.since[1]);
    if (opts.latest) q = q.order(opts.latest[0], { ascending: false });
    const to = opts.latest ? Math.min(from + PAGE, opts.latest[1]) - 1 : from + PAGE - 1;
    return q.range(from, to);
  };
  const first = await page(0, true);
  if (first.error) throw new Error(`${table}: ${first.error.message}`);
  const rows: unknown[] = [...(first.data ?? [])];
  const total = Math.min(first.count ?? rows.length, opts.latest ? opts.latest[1] : Infinity);
  if (rows.length === PAGE && total > PAGE) {
    const rest = await Promise.all(Array.from({ length: Math.ceil(total / PAGE) - 1 }, (_, i) => page((i + 1) * PAGE)));
    for (const r of rest) {
      if (r.error) throw new Error(`${table}: ${r.error.message}`);
      rows.push(...(r.data ?? []));
    }
  }
  return rows.map((r) => mapKeys(r as Record<string, unknown>, camel) as T);
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
/** 학생 사진(data URL, 한 명당 최대 24KB)은 첫 화면에서 빼고, 화면이 뜬 뒤 따로 받는다 */
const PROFILE_COLUMNS = "id,login_id,name,roles,group,title,active,must_change_password,push_allowed,admin_scope";
const STUDENT_COLUMNS = "id,name,gender,birth_date,class_id,status,phone,guardian_phone,guardian_rel";

/** 본인이 로그인했을 때만 목록에 보이는 계정(운영·개발용). 다른 계정에는 사용자 목록·배정에서 빠진다. */
const HIDDEN_LOGIN_IDS = ["boleeten"];
function hideFor(all: Data, userId: string): Data {
  const me = all.users.find((u) => u.id === userId);
  if (me && HIDDEN_LOGIN_IDS.includes(me.loginId)) return all;
  const hidden = new Set(all.users.filter((u) => HIDDEN_LOGIN_IDS.includes(u.loginId)).map((u) => u.id));
  if (!hidden.size) return all;
  return { ...all, users: all.users.filter((u) => !hidden.has(u.id)), assignments: all.assignments.filter((a) => !hidden.has(a.userId)) };
}

/** 캘린더 일정. DB 시각 "14:00:00" 은 "14:00" 으로 맞춘다 */
const fetchEvents = async () =>
  (await fetchAll<CalendarEvent>("calendar_events")).map((e) => ({ ...e, startTime: e.startTime?.slice(0, 5) ?? null, endTime: e.endTime?.slice(0, 5) ?? null }));

async function loadAll(): Promise<Data> {
  // 표 15개를 한 번에 동시에 요청한다 (예전에는 메세지 표 3개를 나머지가 끝난 뒤에 따로 받았다)
  const [profiles, classes, assignments, students, sMarks, tMarks, sessions, notes, notifications, notifLogs, audits, settings, messages, receipts, comments, events, eventReplies, eventComments, bibleRounds, bibleApps] = await Promise.all([
    // 사진(photo)은 빼고 받는다. 전화번호 칸이 아직 없는 DB(SQL 실행 전)도 그대로 열린다
    fetchAll<User>("profiles", { columns: PROFILE_COLUMNS + ",phone" }).catch(() => fetchAll<User>("profiles", { columns: PROFILE_COLUMNS })),
    fetchAll<Data["classes"][number]>("classes"),
    fetchAll<Data["assignments"][number]>("teacher_assignments"),
    fetchAll<Data["students"][number]>("students", { columns: STUDENT_COLUMNS }),
    fetchAll<{ date: string; studentId: string; mark: Mark }>("student_marks"),
    fetchAll<{ date: string; teacherId: string; mark: Mark }>("teacher_marks"),
    fetchAll<{ date: string; target: string; completed: boolean; savedAt: string; savedBy: string }>("sessions"),
    fetchAll<Data["notes"][number]>("visit_notes"),
    // 앱 안 알림은 최근 한 달만 보여 주므로 그 이후 것만 받는다
    fetchAll<Data["notifications"][number]>("notifications", { since: ["created_at", daysAgo(35)] }),
    // 발송 기록은 최근 것만 화면에 쓴다
    fetchAll<Data["notifLogs"][number]>("notification_logs", { since: ["at", daysAgo(120)] }),
    // 변경 이력은 화면에 최근 100건만 보여 주므로 넉넉히 최근 1000건만
    fetchAll<Data["audits"][number]>("audit_logs", { latest: ["at", 1000] }),
    fetchAll<{ id: number; data: Data["settings"] }>("settings"),
    // 메세지 표가 아직 없으면(SQL 실행 전) 빈 목록으로 두고 나머지 화면은 그대로 쓴다
    fetchAll<TeacherMessage>("teacher_messages").catch(() => [] as TeacherMessage[]),
    fetchAll<MessageReceipt>("teacher_message_recipients").catch(() => [] as MessageReceipt[]),
    fetchAll<NoteComment>("note_comments").catch(() => [] as NoteComment[]),
    // 캘린더 표가 아직 없으면(SQL 실행 전) 빈 목록
    fetchEvents().catch(() => [] as CalendarEvent[]),
    // 참석 답변·일정 댓글 표가 아직 없으면(SQL 실행 전) 빈 목록
    fetchAll<EventReply>("calendar_replies").catch(() => [] as EventReply[]),
    fetchAll<EventComment>("calendar_comments").catch(() => [] as EventComment[]),
    // 성경통독 표가 아직 없으면(SQL 실행 전) 빈 목록
    fetchAll<BibleRound>("bible_rounds").catch(() => [] as BibleRound[]),
    fetchAll<BibleApp>("bible_applications").catch(() => [] as BibleApp[]),
  ]);
  const desc = <T,>(list: T[], k: keyof T) => list.sort((a, b) => String(b[k]).localeCompare(String(a[k])));
  return {
    version: 1,
    users: profiles.map((p) => ({ ...p, password: "" })),
    classes: classes.sort((a, b) => a.group - b.group || a.grade - b.grade || a.no - b.no),
    assignments,
    students: students.map((s) => ({ ...s, classId: s.classId ?? "" })),
    studentMarks: Object.fromEntries(sMarks.map((m) => [`${m.date}|${m.studentId}`, m.mark])),
    teacherMarks: Object.fromEntries(tMarks.map((m) => [`${m.date}|${m.teacherId}`, m.mark])),
    sessions: Object.fromEntries(sessions.map((s) => [`${s.date}|${s.target}`, { completed: s.completed, savedAt: s.savedAt, savedBy: s.savedBy }])),
    notes: desc(notes, "createdAt"),
    notifications: desc(notifications, "createdAt"),
    notifLogs: desc(notifLogs, "at"),
    audits: desc(audits, "at"),
    messages: desc(messages, "createdAt").map((m) => ({ ...m, images: m.images ?? [], links: m.links ?? [] })),
    receipts,
    comments: comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    events,
    eventReplies,
    eventComments: eventComments.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    bibleRounds: bibleRounds.sort((a, b) => b.year - a.year || (b.no ?? 1) - (a.no ?? 1)),
    bibleApps: bibleApps.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    // 저장된 학년도가 지난해여도 새해 첫 주일부터는 그해 학년도로 본다 (1월 첫 주일이 출석부에 나오도록)
    settings: ((x) => ({ ...x, year: Math.max(x.year, defaultSettings().year) }))({ ...defaultSettings(), ...(settings[0]?.data ?? {}) }),
  };
}

// 서버 쓰기는 보낸 순서대로 하나씩 처리한다.
// 동시에 보내면 "기존 배정 지우기"가 "새 배정 저장"보다 늦게 도착해 방금 저장한 줄을 지우는 일이 생긴다.
let writes: Promise<unknown> = Promise.resolve();
type Res = PromiseLike<{ error: { message: string } | null }>;
function queue(table: string, run: () => Res) {
  writes = writes.then(async () => {
    const { error } = await run();
    if (error) fail(table, error.message);
  }).catch(() => undefined);
}
/** 대기 중인 서버 쓰기가 모두 끝날 때까지 기다린다 */
export const flushWrites = () => writes;

type MarkRow = { date: string; student_id?: string; teacher_id?: string; target?: string; mark?: Mark; completed?: boolean; saved_at?: string; saved_by?: string };
export type LiveChange = { table: "student_marks" | "teacher_marks" | "sessions"; deleted: boolean; row: MarkRow };
const LIVE_TABLES = ["student_marks", "teacher_marks", "sessions"] as const;

/** 부장 홈: 이번 달 생일 (부장교사는 학생 표를 읽을 수 없어 이름·반·날짜만 함수로 받는다). 실패하면 null */
export async function headBirthdays(month: number): Promise<{ id: string; name: string; classId: string | null; day: number }[] | null> {
  if (!sb) return null;
  const { data, error } = await sb.rpc("month_birthdays", { m: month });
  return error ? null : ((data ?? []) as Record<string, unknown>[]).map((r) => mapKeys(r, camel) as { id: string; name: string; classId: string | null; day: number });
}

/** 공개 신청 페이지(로그인 없음): 지금 신청을 받는 회차 */
export async function openBibleRound(): Promise<BibleRound | null | "error"> {
  if (!sb) return null;
  const { data, error } = await sb.from("bible_rounds").select("id,title,year,no,intro,open,created_at").eq("open", true).order("created_at", { ascending: false }).limit(1);
  if (error) return "error";
  return data?.[0] ? (mapKeys(data[0], camel) as unknown as BibleRound) : null;
}

/** 공개 신청 페이지: 신청서를 넣기만 한다 (다른 신청서나 학생 명단은 읽지 못한다) */
export async function submitBibleApp(row: Omit<BibleApp, "createdAt" | "studentId">): Promise<string | null> {
  if (!sb) return null;
  const { error } = await sb.from("bible_applications").insert(mapKeys(row as Record<string, unknown>, snake));
  return error ? error.message : null;
}

export const remote = {
  upsert(table: string, row: object) {
    if (!sb) return;
    const r = mapKeys(row as Record<string, unknown>, snake);
    if (table === "students" && r.class_id === "") r.class_id = null; // 반 미배정
    if (table === "students" && r.birth_date === "") r.birth_date = null;
    queue(table, () => sb!.from(table).upsert(r));
  },
  /** 여러 줄을 500줄씩 나눠 한꺼번에 저장한다 (지난 출석 가져오기처럼 많은 양). 실패하면 오류 문구를 돌려준다. */
  async upsertMany(table: string, rows: object[]): Promise<string | null> {
    if (!sb) return null;
    await writes;
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500).map((r) => mapKeys(r as Record<string, unknown>, snake));
      const { error } = await sb.from(table).upsert(chunk);
      if (error) return `${i}번째 줄부터 저장하지 못했습니다. (${error.message})`;
    }
    return null;
  },
  /** 새 줄만 추가한다. 본인이 읽을 권한이 없는 테이블(감사 로그)은 upsert 대신 이것을 쓴다. */
  insert(table: string, row: object) {
    if (!sb) return;
    queue(table, () => sb!.from(table).insert(mapKeys(row as Record<string, unknown>, snake)));
  },
  /** 이미 있는 줄을 고친다. 추가 권한이 없는 사용자(교사의 프로필·알림·학생 사진)는 upsert 대신 이것을 쓴다. */
  update(table: string, match: Record<string, unknown>, row: object) {
    if (!sb) return;
    queue(table, () => sb!.from(table).update(mapKeys(row as Record<string, unknown>, snake)).match(mapKeys(match, snake)));
  },
  /** 여러 줄을 한 번에 고치고 결과를 기다린다. 실패하면 오류 문구를 돌려준다(화면을 먼저 바꾸면 안 되는 작업용). */
  async updateIn(table: string, ids: string[], row: object): Promise<string | null> {
    if (!sb) return null;
    await writes;
    const { error } = await sb.from(table).update(mapKeys(row as Record<string, unknown>, snake)).in("id", ids);
    return error ? error.message : null;
  },
  /** 대기 중인 쓰기를 마친 뒤 바로 지우고 결과를 돌려준다. 권한(RLS) 때문에 지워진 행이 없으면 오류로 본다. */
  async removeNow(table: string, match: Record<string, unknown>): Promise<string | null> {
    if (!sb) return null;
    await writes;
    const { data, error } = await sb.from(table).delete().match(mapKeys(match, snake)).select("id");
    if (error) return error.message;
    return data && data.length ? null : "삭제 권한이 없거나 이미 삭제되었습니다.";
  },
  /** 여러 줄을 id로 한 번에 지우고, 실제로 지워진 줄 수를 돌려준다 */
  async removeIn(table: string, ids: string[]): Promise<string | number> {
    if (!sb) return ids.length;
    await writes;
    const { data, error } = await sb.from(table).delete().in("id", ids).select("id");
    return error ? error.message : data?.length ?? 0;
  },
  /** 양육일지가 있는 학생 id (목록 표시용) */
  async careLogIds(): Promise<string[]> {
    if (!sb) return [];
    const rows = await fetchAll<{ studentId: string }>("care_logs", { columns: "student_id" });
    return rows.map((r) => r.studentId);
  },
  /** 학생 한 명의 양육일지. 없거나 볼 권한이 없으면 null */
  async careLog(studentId: string): Promise<CareLog | null> {
    if (!sb) return null;
    const { data, error } = await sb.from("care_logs").select("*").eq("student_id", studentId).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? (mapKeys(data as Record<string, unknown>, camel) as unknown as CareLog) : null;
  },
  remove(table: string, match: Record<string, unknown>) {
    if (!sb) return;
    queue(table, () => sb!.from(table).delete().match(mapKeys(match, snake)));
  },
  async signIn(loginId: string, password: string): Promise<string | { userId: string; data: Data }> {
    const { data, error } = await sb!.auth.signInWithPassword({ email: `${loginId}@${EMAIL_DOMAIN}`, password });
    if (error || !data.user) return "아이디 또는 비밀번호가 올바르지 않습니다.";
    try {
      const all = await loadAll();
      const profile = all.users.find((u) => u.id === data.user.id);
      if (!profile) return "계정 프로필이 없습니다. 관리자에게 문의해 주세요.";
      if (!profile.active) {
        await sb!.auth.signOut();
        return "비활성화된 계정입니다. 관리자에게 문의해 주세요.";
      }
      return { userId: data.user.id, data: hideFor(all, data.user.id) };
    } catch (e) {
      return `데이터를 불러오지 못했습니다. ${(e as Error).message}`;
    }
  },
  /** 교사 사진만 따로 받는다 (첫 화면이 뜬 뒤에 호출). 사진 칸이 없는 DB면 빈 값 */
  async userPhotos(): Promise<Record<string, string>> {
    if (!sb) return {};
    try {
      const rows = await fetchAll<{ id: string; photo: string | null }>("profiles", { columns: "id,photo" });
      return Object.fromEntries(rows.filter((r) => r.photo).map((r) => [r.id, r.photo!]));
    } catch {
      return {};
    }
  },
  /** 학생 사진만 따로 받는다 (첫 화면이 뜬 뒤에 호출) */
  async studentPhotos(): Promise<Record<string, string>> {
    if (!sb) return {};
    try {
      const rows = await fetchAll<{ id: string; photo: string | null }>("students", { columns: "id,photo" });
      return Object.fromEntries(rows.filter((r) => r.photo).map((r) => [r.id, r.photo!]));
    } catch {
      return {};
    }
  },
  /**
   * 출석 체크·출석부 완료를 실시간으로 받는다 (다른 사람이 바꾼 것이 새로고침 없이 보이게).
   * onResync: 연결이 끊겼다가 다시 이어지면 부른다 (그사이 놓친 변경을 다시 받기 위해)
   */
  live(onChange: (c: LiveChange) => void, onResync: () => void): () => void {
    if (!sb) return () => undefined;
    let ready = false;
    const ch = sb.channel("attendance-live");
    for (const table of LIVE_TABLES)
      ch.on("postgres_changes", { event: "*", schema: "public", table }, (p) => {
        const deleted = p.eventType === "DELETE";
        onChange({ table, deleted, row: (deleted ? p.old : p.new) as MarkRow });
      });
    ch.subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      if (ready) onResync();
      ready = true;
    });
    return () => { void sb!.removeChannel(ch); };
  },
  /** 캘린더 일정만 다시 받는다. 실패하면 null (지금 보이는 목록을 그대로 둔다) */
  async events(): Promise<CalendarEvent[] | null> {
    if (!sb) return null;
    await writes;
    return fetchEvents().catch(() => null);
  },
  /** 일정 참석 답변과 댓글만 다시 받는다. 실패하면 null */
  async eventExtras(): Promise<{ replies: EventReply[]; comments: EventComment[] } | null> {
    if (!sb) return null;
    await writes;
    try {
      const [replies, comments] = await Promise.all([fetchAll<EventReply>("calendar_replies"), fetchAll<EventComment>("calendar_comments")]);
      return { replies, comments: comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt)) };
    } catch {
      return null;
    }
  },
  /** 최근 출석 기록만 다시 받는다 (앱으로 돌아왔을 때 맞추기용) */
  async recentMarks(fromDate: string) {
    const since: [string, string] = ["date", fromDate];
    const [s, t, ss] = await Promise.all([
      fetchAll<{ date: string; studentId: string; mark: Mark }>("student_marks", { since }),
      fetchAll<{ date: string; teacherId: string; mark: Mark }>("teacher_marks", { since }),
      fetchAll<{ date: string; target: string; completed: boolean; savedAt: string; savedBy: string }>("sessions", { since }),
    ]);
    return { s, t, ss };
  },
  async restore(): Promise<{ userId: string; data: Data } | null> {
    const { data } = await sb!.auth.getSession();
    if (!data.session) return null;
    try {
      return { userId: data.session.user.id, data: hideFor(await loadAll(), data.session.user.id) };
    } catch (e) {
      toast(`데이터를 불러오지 못했습니다. ${(e as Error).message}`, "error");
      return null;
    }
  },
  /** 서버 함수로 기기 푸시를 보낸다. 앱 안 알림 목록 기록은 호출하는 쪽에서 이미 남긴다. */
  async pushReminders(payload: { date: string; classId?: string; teachers?: boolean }) {
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    if (!data.session) return;
    try {
      const r = await fetch("/api/push-reminders", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify(payload) });
      if (!r.ok) toast("기기 푸시 발송에 실패했습니다. 앱 안의 알림 목록에는 표시됩니다.", "error");
    } catch {
      toast("기기 푸시 발송에 실패했습니다. 앱 안의 알림 목록에는 표시됩니다.", "error");
    }
  },
  /** 로그인한 사용자 토큰으로 서버 함수(api/…)를 부른다. 실패하면 오류 문구를 돌려준다. */
  async api<T>(path: string, method: "GET" | "POST" = "POST", payload?: unknown): Promise<T | string> {
    await writes; // 방금 저장한 내용(노트·메세지 등)을 서버가 읽을 수 있도록 먼저 끝낸다
    const { data } = await sb!.auth.getSession();
    if (!data.session) return "로그인이 만료되었습니다. 다시 로그인해 주세요.";
    try {
      const r = await fetch(`/api/${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` }, body: payload === undefined ? undefined : JSON.stringify(payload) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return json.error ?? `서버 오류가 났습니다. (${r.status})`;
      return json as T;
    } catch {
      return "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.";
    }
  },
  /** 계정 생성·비밀번호 초기화는 secret 키가 필요해 서버 함수(api/admin-users.js)가 처리한다. */
  async adminUsers<T>(payload: Record<string, unknown>): Promise<T | string> {
    const { data } = await sb!.auth.getSession();
    if (!data.session) return "로그인이 만료되었습니다. 다시 로그인해 주세요.";
    try {
      const r = await fetch("/api/admin-users", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify(payload) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) return json.error ?? `서버 오류가 났습니다. (${r.status})`;
      return json as T;
    } catch {
      return "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.";
    }
  },
  /** 메세지 사진을 비공개 저장소에 올린다. 성공하면 저장 경로 목록을 돌려준다 */
  async uploadMessageImages(messageId: string, files: Blob[]): Promise<string[] | string> {
    if (!sb) return [];
    const paths: string[] = [];
    for (const [i, f] of files.entries()) {
      const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
      const path = `${messageId}/${i + 1}.${ext}`;
      const { error } = await sb.storage.from(MSG_BUCKET).upload(path, f, { contentType: f.type, upsert: false });
      if (error) {
        if (paths.length) await sb.storage.from(MSG_BUCKET).remove([...paths, ...paths.map(thumbPath)]);
        return `사진 업로드 실패: ${error.message}`;
      }
      paths.push(path);
      // 팝업용 작은 사진도 함께 올린다. 실패해도 팝업이 원본을 쓰면 되니 메세지는 그대로 보낸다.
      const t = await makeThumb(f);
      if (t) await sb.storage.from(MSG_BUCKET).upload(thumbPath(path), t, { contentType: "image/jpeg", upsert: false });
    }
    return paths;
  },
  /** 화면 선택 배경. 없으면 null, 읽지 못하면 undefined */
  async themeBg(): Promise<ThemeBg | null | undefined> {
    if (!sb) return undefined;
    const { data, error } = await sb.from("theme_background").select("image,width,height,bytes,updated_at").maybeSingle();
    if (error) return undefined;
    return data ? (mapKeys(data, camel) as unknown as ThemeBg) : null;
  },
  async saveThemeBg(row: ThemeBg): Promise<string | null> {
    if (!sb) return null;
    const { error } = await sb.from("theme_background").upsert({ id: 1, ...mapKeys({ ...row }, snake) });
    return error ? error.message : null;
  },
  async removeThemeBg(): Promise<string | null> {
    if (!sb) return null;
    // 권한이 없으면 오류 없이 0건이 되므로 지운 줄을 확인한다
    const { data, error } = await sb.from("theme_background").delete().eq("id", 1).select("id");
    return error ? error.message : data.length ? null : "이미 삭제되었거나 권한이 없습니다.";
  },
  /** 저장소에서 사진 파일을 완전히 지운다 */
  async removeMessageImages(paths: string[]): Promise<string | null> {
    if (!sb || !paths.length) return null;
    // 팝업용 작은 사진도 같이 지운다 (없는 파일은 그냥 넘어간다)
    const { error } = await sb.storage.from(MSG_BUCKET).remove([...paths, ...paths.map(thumbPath)]);
    return error ? error.message : null;
  },
  /** 비공개 사진을 잠시(1시간) 볼 수 있는 주소로 바꾼다 */
  async messageImageUrls(paths: string[]): Promise<Record<string, string>> {
    if (!sb || !paths.length) return {};
    const { data } = await sb.storage.from(MSG_BUCKET).createSignedUrls(paths, 3600);
    return Object.fromEntries((data ?? []).filter((x) => x.signedUrl && x.path).map((x) => [x.path!, x.signedUrl as string]));
  },
  /** 메세지와 받는 사람을 저장하고 결과를 기다린다 */
  async sendMessage(m: TeacherMessage, userIds: string[]): Promise<string | null> {
    if (!sb) return null;
    await writes;
    const a = await sb.from("teacher_messages").insert(mapKeys(m as unknown as Record<string, unknown>, snake));
    if (a.error) return a.error.message;
    const b = await sb.from("teacher_message_recipients").insert(userIds.map((u) => ({ message_id: m.id, user_id: u })));
    if (b.error) {
      await sb.from("teacher_messages").delete().eq("id", m.id);
      return b.error.message;
    }
    return null;
  },
  async signOut() {
    await writes; // 로그아웃 전에 남은 저장을 마친다
    await sb?.auth.signOut();
  },
  async changePassword(user: User, current: string, next: string): Promise<string | null> {
    const check = await sb!.auth.signInWithPassword({ email: `${user.loginId}@${EMAIL_DOMAIN}`, password: current });
    if (check.error) return "현재 비밀번호가 올바르지 않습니다.";
    const { error } = await sb!.auth.updateUser({ password: next });
    return error ? error.message : null;
  },
};
