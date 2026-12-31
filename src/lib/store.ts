import { useSyncExternalStore } from "react";
import { addDays, diffDays, newSeriesId, repeatDates, repeatLabel, seriesFrom, type Repeat } from "./calendar";
import { classLong, classShort as deptClassShort, gradeName, gradesText, GRADES, GROUPS, LAST_GRADE, LOWER_GRADES } from "../config/dept";
import { buildSeed, defaultSettings, TEMP_PASSWORD } from "./seed";
import { flushWrites, openBibleRound, remote, remoteEnabled, submitBibleApp, toast, type LiveChange } from "./remote";
import { BIBLE_HOPE_MAX, BIBLE_ROUNDS_PER_YEAR, dupKey, matchStudent, roundOrder, BIBLE_INTRO_MAX } from "./bible";
import { fmtDot, todayISO } from "./date";
import { blobToDataUrl } from "./image";
import { formatPhone } from "./phone";
import { attendsClass, type MessageLink, type TeacherMessage, type AppNotification, type AssignKind, type BibleApp, type BibleRound, type ClassRoom, type CalendarEvent, type Data, type EventComment, type EventReply, type ReplyAnswer, type Mark, type Note, type NoteComment, type Role, type Student, type StudentStatus, type User } from "./types";

const DATA_KEY = "ca-demo-v14";
const SESSION_KEY = "ca-session";

let data: Data = load();
let userId: string | null = localStorage.getItem(SESSION_KEY);
let version = 0;
const listeners = new Set<() => void>();

/** 알림은 1개월이 지나면 목록에서 뺀다. (DB에서는 매주 서버 작업이 지운다: api/push-reminders.js) */
export function notifCutoff(): number {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return d.getTime();
}
function pruneNotifications(d: Data): Data {
  const cut = notifCutoff();
  d.notifications = d.notifications.filter((n) => new Date(n.createdAt).getTime() >= cut);
  return d;
}

function load(): Data {
  if (remoteEnabled) return emptyData();
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw) {
      const d = JSON.parse(raw) as Data;
      if (d.version === 1) {
        d.settings.year = Math.max(d.settings.year, defaultSettings().year);
        // 성경통독 기능 이전에 만든 데모 데이터: 신청을 받는 회차 하나를 넣어 둔다
        if (!d.bibleRounds) d.bibleRounds = [{ id: "br_demo", title: "2027년 6기 주빛", year: d.settings.year, no: 1, open: true, createdAt: new Date().toISOString() }];
        d.bibleRounds.forEach((r) => { if (r.id === "br_demo" && /성경통독$/.test(r.title)) r.title = "2027년 6기 주빛"; if (r.id === "br_demo" && (r.intro === undefined || r.intro.includes("(예시)") || r.intro.includes("구글폼으로 신청"))) r.intro = "샬롬~~~\n주님의 교회 초등부 하루한장 성경읽기\n'주님을 따르는 말씀의 빛'\n2026년도 하반기 여정을 시작하고자 합니다.\n\n아래의 내용을 잘 읽어보시고\n함께 할 초등부 친구들과 부모님들께서는\n신청기한 내에 꼭 신청해주세요.\n\n기      간 : 2026. 8. 31(월) ~ 12. 12(토)\n              / 총 85일\n내      용 : 하루 한장 말씀읽기\n본      문 : 사사기, 룻기, 잠언, 고린도전후서\n              / 총 85장\n신청기한 : 8. 31(월) ~ 12. 12(토)\n신청방법 : 현재 접속한 신청페이지로 신청\n문      의 : 목청김쌤(010-0000-0000)"; });
        d.bibleApps ??= [];
        return pruneNotifications(d);
      }
    }
  } catch {
    /* 손상된 저장값은 무시하고 새로 만든다 */
  }
  const d = buildSeed();
  persist(d);
  return d;
}

function emptyData(): Data {
  const s = buildSeed();
  return { ...s, users: [], classes: [], assignments: [], students: [], studentMarks: {}, teacherMarks: {}, sessions: {}, notes: [], notifications: [], notifLogs: [], audits: [], events: [] };
}

function persist(d: Data) {
  if (remoteEnabled) return;
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(d));
  } catch {
    /* 저장 공간이 부족해도 화면은 계속 동작한다 */
  }
}

function emit() {
  version++;
  persist(data);
  listeners.forEach((l) => l());
}

// 데모 모드: 같은 브라우저의 다른 탭(예: 관리자 탭)에서 바꾼 내용을 바로 받아온다.
// 이것이 없으면 열려 있던 탭이 옛 데이터를 들고 있다가 다음 저장 때 다른 탭의 변경(답변 등)을 덮어쓴다.
if (!remoteEnabled && typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key !== DATA_KEY || !e.newValue) return;
    try {
      data = JSON.parse(e.newValue) as Data;
      version++;
      listeners.forEach((l) => l());
    } catch {
      /* 손상된 값은 무시 */
    }
  });

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** 데이터가 바뀔 때마다 다시 그리는 훅 */
// 데이터가 바뀔 때마다 새 겉껍데기 객체를 돌려준다.
// 같은 객체를 계속 돌려주면 화면의 useMemo([d])가 바뀐 줄 모르고 옛 목록을 보여 준다(예: 졸업·반 이동 직후 목록).
let snap: Data = data;
let snapVersion = -1;
export function useData(): Data {
  useSyncExternalStore(subscribe, () => version);
  if (snapVersion !== version || snap.students !== data.students) {
    snap = { ...data };
    snapVersion = version;
  }
  return snap;
}

export function useMe(): User | null {
  useSyncExternalStore(subscribe, () => version);
  return data.users.find((u) => u.id === userId) ?? null;
}

export const getData = () => data;
export const me = () => data.users.find((u) => u.id === userId) ?? null;
const uid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();

// ───────── 인증 ─────────
export async function login(loginId: string, password: string): Promise<string | null> {
  if (remoteEnabled) {
    const res = await remote.signIn(loginId.trim(), password);
    if (typeof res === "string") return res;
    data = pruneNotifications(res.data);
    userId = res.userId;
    localStorage.setItem(SESSION_KEY, userId);
    emit();
    void loadPhotosLater();
    startLive();
    return null;
  }
  const u = data.users.find((x) => x.loginId === loginId.trim());
  if (!u || u.password !== password) return "아이디 또는 비밀번호가 올바르지 않습니다.";
  if (!u.active) return "비활성화된 계정입니다. 관리자에게 문의해 주세요.";
  userId = u.id;
  localStorage.setItem(SESSION_KEY, u.id);
  emit();
  return null;
}

/** 학생 사진은 첫 화면이 뜬 뒤 받아서 채운다 (그동안은 이름 첫 글자 아바타) */
async function loadPhotosLater() {
  await new Promise((r) => setTimeout(r, 0));
  const photos = await remote.studentPhotos();
  let changed = false;
  for (const s of data.students) {
    // 그사이 사용자가 사진을 바꾸거나 지운 학생('photo' 칸이 이미 있음)은 건드리지 않는다
    if (!("photo" in s) && photos[s.id]) { s.photo = photos[s.id]; changed = true; }
  }
  if (changed) data = { ...data, students: [...data.students] };
  const uphotos = await remote.userPhotos();
  let uchanged = false;
  for (const u of data.users) if (!("photo" in u) && uphotos[u.id]) { u.photo = uphotos[u.id]; uchanged = true; }
  if (uchanged) data = { ...data, users: [...data.users] };
  if (changed || uchanged) emit();
}

/** 앱으로 돌아왔을 때 다른 사람이 새로 등록·바꾼·지운 교사 사진을 반영한다 (본인 사진 포함) */
async function refreshUserPhotos() {
  const photos = await remote.userPhotos();
  let changed = false;
  for (const u of data.users) {
    const p = photos[u.id];
    if (p && u.photo !== p) { u.photo = p; changed = true; }
    else if (!p && u.photo && remoteEnabled && Object.keys(photos).length) { u.photo = undefined; changed = true; }
  }
  if (changed) { data = { ...data, users: [...data.users] }; emit(); }
}

// ───────── 실시간 반영 ─────────
// 교사가 출석을 체크하면 열려 있는 다른 화면(관리자 등)에도 몇 초 안에 반영된다.
// 화면이 꺼졌다 돌아오거나 연결이 다시 이어지면 최근 8주 기록을 다시 받아 놓친 변경을 맞춘다.
let unlive: (() => void) | null = null;
let hiddenAt = 0;
const RESYNC_WEEKS = 8;

function applyLive(c: LiveChange) {
  const r = c.row;
  if (!r?.date) return;
  if (c.table === "student_marks" && r.student_id) {
    const k = `${r.date}|${r.student_id}`;
    if (c.deleted) delete data.studentMarks[k]; else if (r.mark) data.studentMarks[k] = r.mark;
    data = { ...data, studentMarks: { ...data.studentMarks } };
  } else if (c.table === "teacher_marks" && r.teacher_id) {
    const k = `${r.date}|${r.teacher_id}`;
    if (c.deleted) delete data.teacherMarks[k]; else if (r.mark) data.teacherMarks[k] = r.mark;
    data = { ...data, teacherMarks: { ...data.teacherMarks } };
  } else if (c.table === "sessions" && r.target) {
    const k = `${r.date}|${r.target}`;
    if (c.deleted) delete data.sessions[k];
    else data.sessions[k] = { completed: Boolean(r.completed), savedAt: r.saved_at ?? now(), savedBy: r.saved_by ?? "" };
    data = { ...data, sessions: { ...data.sessions } };
  } else return;
  emit();
}

async function resync() {
  if (!userId) return;
  await flushWrites(); // 내가 보낸 저장이 끝난 뒤에 받아야 방금 체크한 것이 되돌아가지 않는다
  const from = new Date(Date.now() - RESYNC_WEEKS * 7 * 86400000).toISOString().slice(0, 10);
  try {
    const { s, t, ss } = await remote.recentMarks(from);
    const keep = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => k.slice(0, 10) < from));
    data = {
      ...data,
      studentMarks: { ...keep(data.studentMarks), ...Object.fromEntries(s.map((m) => [`${m.date}|${m.studentId}`, m.mark])) },
      teacherMarks: { ...keep(data.teacherMarks), ...Object.fromEntries(t.map((m) => [`${m.date}|${m.teacherId}`, m.mark])) },
      sessions: { ...keep(data.sessions), ...Object.fromEntries(ss.map((x) => [`${x.date}|${x.target}`, { completed: x.completed, savedAt: x.savedAt, savedBy: x.savedBy }])) },
    };
    emit();
  } catch {
    /* 다음 기회에 다시 맞춘다 */
  }
}

const onVisible = () => {
  if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
  if (hiddenAt && Date.now() - hiddenAt > 15000) { void resync(); void refreshUserPhotos(); }
  hiddenAt = 0;
};

function startLive() {
  if (!remoteEnabled || unlive) return;
  unlive = remote.live(applyLive, () => void resync());
  document.addEventListener("visibilitychange", onVisible);
}
function stopLive() {
  unlive?.();
  unlive = null;
  document.removeEventListener("visibilitychange", onVisible);
}

/** Supabase 모드에서 새로고침 후 세션 복구 */
export async function restoreSession(): Promise<void> {
  if (!remoteEnabled) return;
  const res = await remote.restore();
  if (res) {
    data = pruneNotifications(res.data);
    userId = res.userId;
    void loadPhotosLater();
    startLive();
  } else {
    userId = null;
    localStorage.removeItem(SESSION_KEY);
  }
  emit();
}

export function logout() {
  userId = null;
  localStorage.removeItem(SESSION_KEY);
  stopLive();
  if (remoteEnabled) void remote.signOut();
  emit();
}

export function passwordRules(pw: string, confirm: string, current: string) {
  return [
    { label: "8자 이상", ok: pw.length >= 8 },
    { label: "영문과 숫자 포함", ok: /[A-Za-z]/.test(pw) && /\d/.test(pw) },
    { label: "현재 비밀번호와 다르게 설정", ok: pw.length > 0 && pw !== current },
    { label: "새 비밀번호 확인 일치", ok: pw.length > 0 && pw === confirm },
  ];
}

export async function changePassword(current: string, next: string): Promise<string | null> {
  const u = me();
  if (!u) return "로그인이 필요합니다.";
  if (remoteEnabled) {
    const err = await remote.changePassword(u, current, next);
    if (err) return err;
  } else if (u.password !== current) return "현재 비밀번호가 올바르지 않습니다.";
  u.password = remoteEnabled ? "" : next;
  u.mustChangePassword = false;
  remote.update("profiles", { id: u.id }, stripPw(u));
  audit("비밀번호 변경", u.loginId, "-", "본인 변경");
  emit();
  return null;
}

// 사진은 setUserPhoto 로만 따로 저장한다 (다른 정보를 고칠 때마다 사진을 다시 보내지 않게)
const stripPw = (u: User) => ({ ...u, password: undefined, photo: undefined });

// ───────── 교사별 메세지 ─────────
export const MSG_MAX_IMAGES = 5;
export const MSG_MAX_LINKS = 5;

/** 사진(500KB 이하로 줄인 것)과 링크를 담아 여러 교사에게 한 번에 보낸다 */
export async function sendMessage(input: { title: string; body: string; images: Blob[]; links: MessageLink[]; userIds: string[] }): Promise<string | null> {
  const title = input.title.trim();
  if (!title) return "제목을 입력해 주세요.";
  if (!input.userIds.length) return "받는 교사를 선택해 주세요.";
  if (input.images.length > MSG_MAX_IMAGES) return `사진은 ${MSG_MAX_IMAGES}장까지 보낼 수 있습니다.`;
  const id = `msg_${Date.now().toString(36)}${uid()}`;
  let images: string[];
  if (remoteEnabled) {
    const up = await remote.uploadMessageImages(id, input.images);
    if (typeof up === "string") return up;
    images = up;
  } else images = await Promise.all(input.images.map(blobToDataUrl));
  const m: TeacherMessage = { id, title, body: input.body.trim(), images, links: input.links, senderId: userId, createdAt: now() };
  if (remoteEnabled) {
    const err = await remote.sendMessage(m, input.userIds);
    if (err) {
      await remote.removeMessageImages(images); // 저장에 실패하면 올린 사진도 남기지 않는다
      return `보내지 못했습니다. ${err}`;
    }
  }
  data.messages = [m, ...(data.messages ?? [])];
  data.receipts = [...(data.receipts ?? []), ...input.userIds.map((u) => ({ messageId: id, userId: u, readAt: null }))];
  // 알림 목록에도 '새 메세지' 항목을 남기고, 기기 푸시도 보낸다
  const preview = m.body.replace(/\s+/g, " ").trim();
  for (const u of input.userIds) {
    const row: AppNotification = { id: uid(), userId: u, kind: "message", title: "새 메세지가 도착했습니다", body: preview ? `[${title}] ${preview.length > 60 ? preview.slice(0, 60) + "…" : preview}` : `[${title}]`, date: todayISO(), createdAt: now(), read: false, link: `${messageBase(u)}/messages/${id}` };
    data.notifications.unshift(row);
    remote.upsert("notifications", row);
  }
  if (remoteEnabled)
    void remote.api<{ sent: number; recipients: number; missed: string[] }>("push-reminders", "POST", { message: id }).then((r) => {
      if (typeof r === "string") return toast(`기기 푸시는 보내지 못했습니다. 앱 안의 알림 목록에는 표시됩니다. (${r})`, "error");
      if (!r.missed?.length) return toast(`${r.recipients}명 모두의 휴대폰으로 알림을 보냈습니다.`);
      const who = r.missed.length > 3 ? `${r.missed.slice(0, 3).join(", ")} 외 ${r.missed.length - 3}명` : r.missed.join(", ");
      toast(`휴대폰 알림을 받지 못한 교사: ${who}. 이 분들은 앱의 내 정보 → 푸시 알림을 다시 허용해야 합니다. (앱 안 알림 목록에는 표시됩니다)`, "error");
    });
  const names = input.userIds.map((u) => data.users.find((x) => x.id === u)?.name ?? u);
  audit("메세지 발송", title, "-", names.length > 3 ? `${names.slice(0, 3).join(", ")} 외 ${names.length - 3}명` : names.join(", "));
  emit();
  return null;
}

/** 받는 사람이 메세지를 열 화면: 담당 반이 있으면 교사 화면(/t), 없으면 부장교사 화면(/h) */
function messageBase(userId: string): "/t" | "/h" {
  const u = data.users.find((x) => x.id === userId);
  return data.assignments.some((a) => a.userId === userId) || !u?.roles.includes("head") ? "/t" : "/h";
}

/** 메세지와 사진을 완전히 지운다 (내부용). 사진을 먼저 지우고, 실패하면 메세지는 남겨 둔다 */
async function purgeMessages(ids: string[]): Promise<string | null> {
  const ms = (data.messages ?? []).filter((x) => ids.includes(x.id));
  if (!ms.length) return "이미 삭제된 메세지입니다.";
  if (remoteEnabled) {
    const imgErr = await remote.removeMessageImages(ms.flatMap((m) => m.images));
    if (imgErr) return `사진을 지우지 못해 작업을 멈췄습니다. ${imgErr}`;
    const r = await remote.removeIn("teacher_messages", ms.map((m) => m.id));
    if (typeof r === "string") return r;
    if (r < ms.length) return "권한이 없거나 일부가 이미 삭제되었습니다.";
  }
  const gone = new Set(ms.map((m) => m.id));
  data.messages = (data.messages ?? []).filter((x) => !gone.has(x.id));
  data.receipts = (data.receipts ?? []).filter((r) => !gone.has(r.messageId));
  return null;
}

const titles = (ms: TeacherMessage[]) => (ms.length === 1 ? ms[0].title : `${ms[0].title} 외 ${ms.length - 1}건`);

/** 관리자 '회수': 교사 메세지함에서도 사라지고, 첨부 사진은 저장소에서 완전히 삭제한다 */
export async function recallMessages(ids: string[]): Promise<string | null> {
  const ms = (data.messages ?? []).filter((x) => ids.includes(x.id));
  const pics = ms.reduce((n, m) => n + m.images.length, 0);
  const err = await purgeMessages(ids);
  if (err) return err;
  audit("메세지 회수", titles(ms), `사진 ${pics}장`, "회수(교사 메세지함에서도 삭제, 사진 영구 삭제)");
  emit();
  return null;
}

/** 관리자 '삭제': 관리자 목록에서만 지운다. 교사는 계속 볼 수 있다 */
export async function hideMessages(ids: string[]): Promise<string | null> {
  const ms = (data.messages ?? []).filter((x) => ids.includes(x.id) && !x.hiddenAt);
  if (!ms.length) return "이미 삭제된 메세지입니다.";
  const at = now();
  if (remoteEnabled) {
    const err = await remote.updateIn("teacher_messages", ms.map((m) => m.id), { hiddenAt: at });
    if (err) return err;
  }
  const set = new Set(ms.map((m) => m.id));
  data.messages = (data.messages ?? []).map((m) => (set.has(m.id) ? { ...m, hiddenAt: at } : m));
  audit("메세지 삭제", titles(ms), "-", "관리자 목록에서 삭제(교사는 계속 보관)");
  emit();
  await purgeOrphanMessages();
  return null;
}

/** 관리자도 지우고 받은 교사도 모두 지운 메세지는 아무도 볼 수 없으므로 사진까지 완전히 정리한다 (관리자 화면에서 실행) */
export async function purgeOrphanMessages(): Promise<number> {
  const orphan = (data.messages ?? []).filter((m) => {
    if (!m.hiddenAt) return false;
    const rs = (data.receipts ?? []).filter((r) => r.messageId === m.id);
    return rs.every((r) => r.deletedAt);
  });
  if (!orphan.length) return 0;
  const err = await purgeMessages(orphan.map((m) => m.id));
  if (err) return 0;
  emit();
  return orphan.length;
}

/** 교사 '삭제': 자기 메세지함에서만 지운다. 관리자의 읽음 기록은 남는다 */
export function deleteMyMessages(ids: string[]): number {
  const at = now();
  let n = 0;
  data.receipts = (data.receipts ?? []).map((r) => {
    if (r.userId !== userId || !ids.includes(r.messageId) || r.deletedAt) return r;
    n++;
    remote.update("teacher_message_recipients", { messageId: r.messageId, userId: r.userId }, { deletedAt: at });
    return { ...r, deletedAt: at };
  });
  if (n) emit();
  return n;
}

/** 교사가 메세지를 열면 읽음으로 기록한다 */
export function markMessageRead(messageId: string) {
  const r = data.receipts?.find((x) => x.messageId === messageId && x.userId === userId);
  if (!r || r.readAt) return;
  r.readAt = now();
  data.receipts = [...data.receipts!];
  remote.update("teacher_message_recipients", { messageId, userId: r.userId }, { readAt: r.readAt });
  // 이 메세지의 '새 메세지' 알림도 읽음으로
  for (const n of data.notifications) {
    if (n.userId === userId && n.kind === "message" && !n.read && n.link?.endsWith(`/messages/${messageId}`)) {
      n.read = true;
      remote.update("notifications", { id: n.id }, { read: true });
    }
  }
  emit();
}

// ───────── 감사 로그 ─────────
export function audit(type: string, target: string, before: string, after: string) {
  const row = { id: uid(), at: now(), actorId: userId ?? "system", type, target, before, after };
  data.audits.unshift(row);
  remote.insert("audit_logs", row);
}

// ───────── 출석 ─────────
const markLabel = (m: Mark | undefined) => (m === "P" ? "출석" : m === "A" ? "결석" : "미확인");

export function setStudentMark(date: string, studentId: string, mark: Mark | null) {
  const key = `${date}|${studentId}`;
  const before = data.studentMarks[key];
  if (before === (mark ?? undefined)) return;
  if (mark) data.studentMarks[key] = mark;
  else delete data.studentMarks[key];
  if (mark) remote.upsert("student_marks", { date, studentId, mark });
  else remote.remove("student_marks", { date, studentId });
  const s = data.students.find((x) => x.id === studentId);
  audit("학생 출석", `${s?.name ?? studentId} · ${date.slice(5).replace("-", "/")} 출석부`, markLabel(before), markLabel(mark ?? undefined));
  emit();
}

/**
 * 지난 출석 가져오기 (엑셀 업로드). 출석·결석을 한꺼번에 저장하고,
 * 기록이 들어간 주일·반의 출석부는 아직 저장된 적이 없으면 '완료'로 둔다.
 */
export async function importStudentMarks(marks: { date: string; studentId: string; mark: Mark }[], fileName: string): Promise<string | null> {
  if (!marks.length) return "가져올 출석 기록이 없습니다.";
  const err = await remote.upsertMany("student_marks", marks);
  if (err) return err;
  for (const m of marks) data.studentMarks[`${m.date}|${m.studentId}`] = m.mark;
  const sessions: { date: string; target: string; completed: boolean; savedAt: string; savedBy: string }[] = [];
  const seen = new Set<string>();
  for (const m of marks) {
    const cls = data.students.find((s) => s.id === m.studentId)?.classId;
    const key = `${m.date}|class:${cls}`;
    if (!cls || seen.has(key) || data.sessions[key]) continue;
    seen.add(key);
    const row = { completed: true, savedAt: now(), savedBy: userId ?? "system" };
    data.sessions[key] = row;
    sessions.push({ date: m.date, target: `class:${cls}`, ...row });
  }
  if (sessions.length) {
    const e2 = await remote.upsertMany("sessions", sessions);
    if (e2) toast(`출석 기록은 저장했지만 출석부 완료 표시는 일부 실패했습니다. (${e2})`, "error");
  }
  const dates = [...new Set(marks.map((m) => m.date))].sort();
  const p = marks.filter((m) => m.mark === "P").length;
  audit("지난 출석 가져오기", fileName, "-", `${dates[0]} ~ ${dates[dates.length - 1]} · ${dates.length}주 · 출석 ${p} · 결석 ${marks.length - p}`);
  emit();
  return null;
}

export function setTeacherMark(date: string, teacherId: string, mark: Mark | null) {
  const key = `${date}|${teacherId}`;
  const before = data.teacherMarks[key];
  if (before === (mark ?? undefined)) return;
  if (mark) data.teacherMarks[key] = mark;
  else delete data.teacherMarks[key];
  if (mark) remote.upsert("teacher_marks", { date, teacherId, mark });
  else remote.remove("teacher_marks", { date, teacherId });
  const t = data.users.find((x) => x.id === teacherId);
  audit("교사 출석", `${t?.name ?? teacherId} · ${date.slice(5).replace("-", "/")} 출석부`, markLabel(before), markLabel(mark ?? undefined));
  emit();
}

/** target: `class:${id}` 또는 `group:${n}` */
export function saveSession(date: string, target: string, completed: boolean) {
  const row = { completed, savedAt: now(), savedBy: userId ?? "system" };
  data.sessions[`${date}|${target}`] = row;
  remote.upsert("sessions", { date, target, ...row });
  emit();
}

// ───────── 심방노트 ─────────
export function addNote(studentId: string, date: string, reason: string | null, content: string) {
  const note: Note = { id: uid(), studentId, date, reason, content: content.trim(), authorId: userId ?? "system", createdAt: now() };
  data.notes.unshift(note);
  remote.upsert("visit_notes", note);
  // 관리자(목사님 등) 휴대폰으로 새 노트 알림. 실패해도 노트 저장에는 영향이 없다.
  if (remoteEnabled) void remote.api("push-reminders", "POST", { note: note.id });
  emit();
}

export function updateNote(id: string, reason: string | null, content: string) {
  const n = data.notes.find((x) => x.id === id);
  if (!n) return;
  n.reason = reason;
  n.content = content.trim();
  remote.upsert("visit_notes", n);
  emit();
}

/** 최고 관리자가 심방노트에 답변을 달거나 고친다. 빈 값이면 답변을 지운다. 작성 교사에게 앱 알림이 간다. */
export function replyNote(id: string, text: string | null): string | null {
  const me = data.users.find((u) => u.id === userId);
  if (!me?.roles.includes("super")) return "심방 답변은 최고 관리자만 작성할 수 있습니다.";
  const n = data.notes.find((x) => x.id === id);
  if (!n) return "심방노트를 찾을 수 없습니다.";
  const body = text?.trim() || null;
  const edited = !!n.reply;
  n.reply = body;
  n.replyBy = body ? me.id : null;
  n.replyAt = body ? now() : null;
  remote.update("visit_notes", { id: n.id }, { reply: n.reply, replyBy: n.replyBy, replyAt: n.replyAt });
  const author = data.users.find((u) => u.id === n.authorId);
  const s = data.students.find((x) => x.id === n.studentId);
  if (body && author && author.active && author.id !== me.id) {
    const row: AppNotification = {
      id: uid(),
      userId: author.id,
      kind: "reply",
      title: edited ? "심방 답변이 수정되었습니다" : "심방노트에 답변이 왔습니다",
      body: `[${s?.name ?? "학생"}] ${me.title ?? me.name}: ${body.length > 60 ? body.slice(0, 60) + "…" : body}`,
      date: n.date,
      createdAt: now(),
      read: false,
      link: `/t/students/${n.studentId}#note-${n.id}`,
    };
    data.notifications.unshift(row);
    remote.insert("notifications", row);
    // 노트를 쓴 교사의 휴대폰으로도 푸시 (알림을 허용한 기기만). 실패해도 앱 안 알림 목록에는 남는다.
    if (remoteEnabled) void remote.api("push-reminders", "POST", { reply: n.id, text: body, edited });
  }
  audit(body ? (edited ? "심방 답변 수정" : "심방 답변") : "심방 답변 삭제", `${s?.name ?? "-"} · ${fmtDot(n.date)} 심방노트`, edited ? "답변 있음" : "-", body ? "답변 등록" : "삭제");
  emit();
  return null;
}

// ───────── 심방노트 대화 ─────────
/** 노트를 볼 수 있는(=대화에 글을 쓸 수 있는) 사람: 최고 관리자, 그 학생 반을 맡은 교사 */
export function canTalkOnNote(noteId: string, uid_: string | null = userId): boolean {
  const me = data.users.find((u) => u.id === uid_);
  const n = data.notes.find((x) => x.id === noteId);
  if (!me || !n) return false;
  if (me.roles.includes("super")) return true;
  const s = data.students.find((x) => x.id === n.studentId);
  return !!s && data.assignments.some((a) => a.userId === me.id && a.classId === s.classId);
}

/** 대화에 글을 남긴다. 목사님 글은 노트 작성 교사에게, 교사 글은 목사님(최고 관리자)에게 알림이 간다. */
export function addNoteComment(noteId: string, text: string): string | null {
  const me = data.users.find((u) => u.id === userId);
  const n = data.notes.find((x) => x.id === noteId);
  const body = text.trim();
  if (!me || !n) return "심방노트를 찾을 수 없습니다.";
  if (!body) return "내용을 입력해 주세요.";
  if (body.length > 1000) return "1000자까지 쓸 수 있습니다.";
  if (!canTalkOnNote(noteId)) return "이 심방노트에 글을 쓸 권한이 없습니다.";
  const row: NoteComment = { id: uid(), noteId, authorId: me.id, body, createdAt: now() };
  (data.comments ??= []).push(row);
  remote.insert("note_comments", row);
  const s = data.students.find((x) => x.id === n.studentId);
  const pastor = me.roles.includes("super");
  const author = data.users.find((u) => u.id === n.authorId);
  if (pastor && author && author.active && author.id !== me.id) {
    const note: AppNotification = {
      id: uid(),
      userId: author.id,
      kind: "reply",
      title: "심방노트에 답변이 왔습니다",
      body: `[${s?.name ?? "학생"}] ${me.title ?? me.name}: ${body.length > 60 ? body.slice(0, 60) + "…" : body}`,
      date: n.date,
      createdAt: now(),
      read: false,
      link: `/t/students/${n.studentId}#note-${n.id}`,
    };
    data.notifications.unshift(note);
    remote.insert("notifications", note);
    if (remoteEnabled) void remote.api("push-reminders", "POST", { reply: n.id, text: body });
  }
  // 교사 답글 → 목사님 휴대폰으로 푸시
  if (!pastor && remoteEnabled) void remote.api("push-reminders", "POST", { comment: row.id });
  audit(pastor ? "심방 답변" : "심방 답글", `${s?.name ?? "-"} · ${fmtDot(n.date)} 심방노트`, "-", body.length > 40 ? body.slice(0, 40) + "…" : body);
  emit();
  return null;
}

/** 내가 쓴 대화 글을 고치거나(text) 지운다(null). 예전 방식 답변('r-'로 시작하고 표에 없는 글)은 답변 칸을 고친다. */
export function editNoteComment(id: string, text: string | null): string | null {
  const list = data.comments ?? [];
  const c = list.find((x) => x.id === id);
  if (!c) {
    const noteId = id.startsWith("r-") ? id.slice(2) : "";
    return noteId ? replyNote(noteId, text) : "글을 찾을 수 없습니다.";
  }
  if (c.authorId !== userId) return "내가 쓴 글만 고칠 수 있습니다.";
  const n = data.notes.find((x) => x.id === c.noteId);
  const s = n ? data.students.find((x) => x.id === n.studentId) : undefined;
  const where = `${s?.name ?? "-"} · ${n ? fmtDot(n.date) : ""} 심방노트`;
  if (text === null) {
    data.comments = list.filter((x) => x.id !== id);
    remote.remove("note_comments", { id });
    audit("심방 대화 삭제", where, c.body.slice(0, 40), "-");
  } else {
    const body = text.trim();
    if (!body) return "내용을 입력해 주세요.";
    audit("심방 대화 수정", where, c.body.slice(0, 40), body.slice(0, 40));
    c.body = body;
    c.updatedAt = now();
    remote.update("note_comments", { id }, { body, updatedAt: c.updatedAt });
  }
  emit();
  return null;
}

// ───────── 알림 ─────────
export function markRead(id: string) {
  const n = data.notifications.find((x) => x.id === id);
  if (!n || n.read) return;
  n.read = true;
  remote.update("notifications", { id: n.id }, { read: true });
  emit();
}

export function markAllRead() {
  const mine = data.notifications.filter((n) => n.userId === userId && !n.read);
  mine.forEach((n) => {
    n.read = true;
    remote.update("notifications", { id: n.id }, { read: true });
  });
  if (mine.length) emit();
}

function pushNotification(n: Omit<AppNotification, "id" | "createdAt" | "read">, mode: "자동" | "수동", target: string) {
  const row: AppNotification = { ...n, id: uid(), createdAt: now(), read: false };
  data.notifications.unshift(row);
  remote.upsert("notifications", row);
  const user = data.users.find((u) => u.id === n.userId);
  const log = { id: uid(), at: now(), mode, userId: n.userId, target, result: (user?.pushAllowed ? "성공" : "권한 미허용") as "성공" | "권한 미허용" };
  data.notifLogs.unshift(log);
  remote.upsert("notification_logs", log);
}

/** 새친구반: 부마다 하나, 학년 0으로 둔다. 담임 배정·출석체크는 다른 반과 같고 진급·졸업에서는 빠진다. */
export const isNewFriend = (c?: ClassRoom | null) => c?.grade === 0;
export const newFriendClassId = (g: 1 | 2) => `g${g}-new`;
export const classLabel = (c: ClassRoom) => (isNewFriend(c) ? `${c.group}부 새친구반` : `${c.group}부 ${classLong(c.grade, c.no)}`);
export const classShort = (c: ClassRoom) => (isNewFriend(c) ? "새친구반" : deptClassShort(c.grade, c.no));

/** 해당 주일 출석이 미완료인 반의 담당 교사에게 앱 알림을 보낸다. classId를 주면 그 반만. */
export function sendStudentReminders(date: string, classId?: string): number {
  let count = 0;
  for (const c of data.classes) {
    if (classId && c.id !== classId) continue;
    if (data.sessions[`${date}|class:${c.id}`]?.completed) continue;
    for (const a of data.assignments.filter((x) => x.classId === c.id && x.kind === "담임")) {
      pushNotification(
        { userId: a.userId, kind: "student", title: "주일 출석체크 안내 (재발송)", body: `${classLabel(c)}의 출석체크가 완료되지 않았습니다. 출석 등록을 부탁드립니다.`, date },
        "수동",
        classLabel(c),
      );
      count++;
    }
  }
  if (count) {
    void remote.pushReminders({ date, classId });
    emit();
  }
  return count;
}

export function sendTeacherReminders(date: string): number {
  let count = 0;
  for (const g of GROUPS) {
    if (data.sessions[`${date}|group:${g}`]?.completed) continue;
    for (const h of data.users.filter((u) => u.roles.includes("head") && u.group === g && u.active)) {
      pushNotification({ userId: h.id, kind: "teacher", title: "교사 출석체크 안내 (재발송)", body: `${g}부 교사 출석체크가 완료되지 않았습니다. 출석 등록을 부탁드립니다.`, date }, "수동", `${g}부 교사`);
      count++;
    }
  }
  if (count) {
    void remote.pushReminders({ date, classId: "-", teachers: true }); // "-": 학생 반은 건너뛰고 부장교사에게만
    emit();
  }
  return count;
}

// ───────── 학생 ─────────
/** 새친구반 학생은 '새친구', 새친구반을 떠나면 '등록'. 장결자·교회이동·졸업은 그대로 둔다. */
export function statusForClass(classId: string, status: StudentStatus): StudentStatus {
  const nf = data.classes.find((c) => c.id === classId)?.grade === 0;
  if (nf && status === "등록") return "새친구";
  if (!nf && status === "새친구") return "등록";
  return status;
}

export function upsertStudent(input: Omit<Student, "id"> & { id?: string }) {
  const s = { ...input, status: statusForClass(input.classId, input.status) };
  const cls = (id: string) => {
    const c = data.classes.find((x) => x.id === id);
    return c ? classLabel(c) : "-";
  };
  if (s.id) {
    const cur = data.students.find((x) => x.id === s.id)!;
    if (cur.classId !== s.classId) audit("반 이동", s.name, cls(cur.classId), cls(s.classId));
    if (cur.status !== s.status) audit("학생 상태", s.name, cur.status, s.status);
    Object.assign(cur, s);
    remote.upsert("students", cur);
  } else {
    const row: Student = { ...s, id: "s" + uid() };
    data.students.push(row);
    remote.upsert("students", row);
    audit("학생 등록", s.name, "-", cls(s.classId));
  }
  emit();
}

export function classCount(classId: string) {
  const nf = data.classes.find((c) => c.id === classId)?.grade === 0;
  return data.students.filter((s) => s.classId === classId && (attendsClass(s.status) || (nf && s.status === "장결자"))).length;
}

/** 장결자반: 부마다 하나. 따로 반을 만들지 않고 상태가 '장결자'인 학생을 그 부의 장결자반으로 본다.
 *  교사 배정·출석체크가 없고, 학생의 원래 반(classId)은 복귀할 반으로 남겨 둔다. */
export const LONG_PREFIX = "long-";
export const longClassId = (g: 1 | 2) => `${LONG_PREFIX}${g}`;
export const longGroupOf = (id: string): 1 | 2 | null => (id === "long-1" ? 1 : id === "long-2" ? 2 : null);
export const longLabel = (g: 1 | 2) => `${g}부 장결자반`;

export function moveStudents(ids: string[], classId: string): string | null {
  const lg = longGroupOf(classId);
  if (lg) {
    const picked = data.students.filter((s) => ids.includes(s.id));
    const other = picked.filter((s) => data.classes.find((x) => x.id === s.classId)?.group !== lg);
    if (other.length) return `${other.map((s) => s.name).slice(0, 3).join(", ")} 학생은 ${lg}부 학생이 아니라 ${longLabel(lg)}으로 옮길 수 없습니다.`;
    for (const s of picked.filter((x) => x.status !== "장결자")) {
      // 새친구반 학생은 새친구반 명단에 남은 채 상태만 '장결자'가 된다
      audit("장결자반 이동", s.name, s.status, data.classes.find((c) => c.id === s.classId)?.grade === 0 ? "장결자 (새친구반 유지)" : longLabel(lg));
      s.status = "장결자";
      remote.upsert("students", s);
    }
    emit();
    return null;
  }
  const c = data.classes.find((x) => x.id === classId);
  if (!c) return "반을 선택해 주세요.";
  // 장결자반에서 일반 반으로 옮기면 '등록'으로 복귀한다
  const moving = data.students.filter((s) => ids.includes(s.id) && (s.classId !== classId || s.status === "장결자"));
  for (const s of moving) {
    const from = data.classes.find((x) => x.id === s.classId);
    if (s.status === "장결자" && c.grade === 0) {
      audit("반 이동", s.name, from ? longLabel(from.group) : "장결자반", `${classLabel(c)} (장결자 유지)`);
    } else if (s.status === "장결자") {
      audit("장결자반 복귀", s.name, from ? longLabel(from.group) : "장결자반", classLabel(c));
      s.status = "등록";
    } else audit("반 이동", s.name, from ? classLabel(from) : "-", classLabel(c));
    s.classId = classId;
    const next = statusForClass(classId, s.status);
    if (next !== s.status) { audit("학생 상태", s.name, s.status, next); s.status = next; }
    remote.upsert("students", s);
  }
  emit();
  return null;
}

/** 사진은 잘라서 줄인 작은 이미지(약 12KB 이하)만 받는다. 학생당 1장이며 바꾸면 이전 사진은 덮어쓴다. */
export const PHOTO_LIMIT_CHARS = 100000; // 480×480, 약 70KB

export function setStudentPhoto(id: string, photo: string | null): string | null {
  const s = data.students.find((x) => x.id === id);
  if (!s) return "학생을 찾을 수 없습니다.";
  if (photo && (!photo.startsWith("data:image/") || photo.length > PHOTO_LIMIT_CHARS)) return "사진 용량이 너무 큽니다. 다시 시도해 주세요.";
  s.photo = photo ?? undefined;
  remote.update("students", { id: s.id }, { photo });
  emit();
  return null;
}

/** 교사 사진은 크게 보기에서 선명하도록 학생 사진보다 크게(약 70KB 이하) 받는다 */
export const USER_PHOTO_LIMIT_CHARS = 100000;
/** 교사 사진: 본인과 계정 총괄만 등록·삭제할 수 있다 */
export const canEditUserPhoto = (actor: User | null | undefined, targetId: string) => !!actor && (actor.id === targetId || actor.roles.includes("owner"));
export function setUserPhoto(id: string, photo: string | null): string | null {
  const u = data.users.find((x) => x.id === id);
  if (!u) return "교사를 찾을 수 없습니다.";
  if (!canEditUserPhoto(me(), id)) return "사진은 본인이나 계정 총괄만 등록할 수 있습니다.";
  if (photo && (!photo.startsWith("data:image/") || photo.length > USER_PHOTO_LIMIT_CHARS)) return "사진 용량이 너무 큽니다. 다시 시도해 주세요.";
  u.photo = photo ?? undefined;
  data = { ...data, users: [...data.users] };
  remote.update("profiles", { id: u.id }, { photo });
  emit();
  return null;
}
/** 교사 전화번호: 본인과 관리자가 고칠 수 있다. 빈 값이면 지운다 */
export function setUserPhone(id: string, phone: string): string | null {
  const u = data.users.find((x) => x.id === id);
  const actor = me();
  if (!u) return "교사를 찾을 수 없습니다.";
  if (!actor || (actor.id !== id && !actor.roles.some((r) => r === "admin" || r === "super" || r === "owner"))) return "전화번호를 고칠 권한이 없습니다.";
  const v = phone.trim();
  if (v && !/^[0-9-]{9,13}$/.test(v)) return "전화번호는 숫자와 - 로 적어 주세요. (예: 010-1234-5678)";
  if ((u.phone ?? "") === v) return null;
  u.phone = v;
  data = { ...data, users: [...data.users] };
  remote.update("profiles", { id: u.id }, { phone: v });
  emit();
  return null;
}

/** 생년월일 저장. 관리자와 그 반 교사가 고칠 수 있다(교사 권한은 DB 정책·트리거가 허용). */
/** 담당 교사가 고칠 수 있는 학생 기본 정보 (이름·반·상태는 관리자만) */
export type StudentInfo = Pick<Student, "birthDate" | "gender" | "phone" | "guardianPhone" | "guardianRel">;

export function setStudentInfo(id: string, info: StudentInfo): string | null {
  const s = data.students.find((x) => x.id === id);
  if (!s) return "학생을 찾을 수 없습니다.";
  const next: StudentInfo = { birthDate: info.birthDate || null, gender: info.gender ?? null, phone: formatPhone(info.phone), guardianPhone: formatPhone(info.guardianPhone), guardianRel: info.guardianRel.trim() || "모" };
  const show = (x: StudentInfo) => [x.gender ?? "성별 없음", x.birthDate || "생일 없음", x.phone || "-", `${x.guardianRel} ${x.guardianPhone || "-"}`].join(" / ");
  const before = show({ birthDate: s.birthDate ?? null, gender: s.gender ?? null, phone: s.phone, guardianPhone: s.guardianPhone, guardianRel: s.guardianRel });
  Object.assign(s, next);
  remote.update("students", { id: s.id }, next);
  audit("학생 정보 수정", s.name, before, show(next));
  emit();
  return null;
}

// ───────── 반·교사 ─────────
export function addClass(group: 1 | 2, grade: number): string | null {
  const nos = data.classes.filter((c) => c.group === group && c.grade === grade).map((c) => c.no);
  const no = Math.max(0, ...nos) + 1;
  const row: ClassRoom = { id: `g${group}-${grade}-${no}`, group, grade, no, capacity: 10 };
  data.classes.push(row);
  data.classes.sort((a, b) => a.group - b.group || a.grade - b.grade || a.no - b.no);
  remote.upsert("classes", row);
  audit("반 추가", classLabel(row), "-", "추가");
  emit();
  return null;
}

/** 반 삭제. 이 반에 소속된 학생(장결자·교회이동 포함)이 있으면 지우지 않는다. 담당 교사 배정과 출석부 완료 기록도 함께 지운다. */
export function deleteClass(classId: string): string | null {
  const c = data.classes.find((x) => x.id === classId);
  if (!c) return "반을 찾을 수 없습니다.";
  const members = data.students.filter((s) => s.classId === classId);
  if (members.length) return `${classLabel(c)}에 학생 ${members.length}명이 있어 삭제할 수 없습니다. 먼저 학생을 다른 반으로 이동해 주세요.`;
  const teachers = data.assignments.filter((a) => a.classId === classId).map((a) => data.users.find((u) => u.id === a.userId)?.name).filter(Boolean);
  data.assignments = data.assignments.filter((a) => a.classId !== classId);
  for (const key of Object.keys(data.sessions)) if (key.endsWith(`|class:${classId}`)) delete data.sessions[key];
  data.classes = data.classes.filter((x) => x.id !== classId);
  remote.remove("teacher_assignments", { classId });
  remote.remove("sessions", { target: `class:${classId}` });
  remote.remove("classes", { id: classId });
  audit("반 삭제", classLabel(c), teachers.length ? `배정 교사: ${teachers.join(", ")}` : "배정 교사 없음", "삭제");
  emit();
  return null;
}

/**
 * 반 배정 원칙: 한 교사는 같은 부에서 반을 하나만 맡는다(담임·보조 합쳐서). 다른 부의 반은 하나 더 맡을 수 있다.
 * 이 반과 같은 부의 다른 반을 이미 맡고 있으면 그 반을 돌려준다.
 */
export function sameGroupClass(userId: string, classId: string): ClassRoom | null {
  const c = data.classes.find((x) => x.id === classId);
  if (!c) return null;
  const other = data.assignments.find((a) => a.userId === userId && a.classId !== classId && data.classes.find((x) => x.id === a.classId)?.group === c.group);
  return other ? data.classes.find((x) => x.id === other.classId) ?? null : null;
}

/** 원칙을 어긴 기존 배정: 같은 부에서 반을 2개 이상 맡은 교사 */
export function assignmentViolations(): { user: User; group: 1 | 2; classes: ClassRoom[] }[] {
  const out: { user: User; group: 1 | 2; classes: ClassRoom[] }[] = [];
  for (const u of data.users) {
    for (const g of GROUPS) {
      const cls = data.classes.filter((c) => c.group === g && data.assignments.some((a) => a.userId === u.id && a.classId === c.id));
      if (cls.length > 1) out.push({ user: u, group: g, classes: cls });
    }
  }
  return out;
}

export function setAssignment(classId: string, kind: AssignKind, userIds: string[]): string | null {
  const c = data.classes.find((x) => x.id === classId)!;
  for (const userId of userIds) {
    const other = sameGroupClass(userId, classId);
    if (other) return `${data.users.find((u) => u.id === userId)?.name ?? "교사"} 교사는 ${c.group}부 ${classShort(other)}을(를) 이미 맡고 있습니다. 같은 부에서는 반을 하나만 맡을 수 있습니다.`;
  }
  const name = (ids: string[]) => ids.map((i) => data.users.find((u) => u.id === i)?.name).join(", ") || "미배정";
  const before = data.assignments.filter((a) => a.classId === classId && a.kind === kind).map((a) => a.userId);
  data.assignments = data.assignments.filter((a) => !(a.classId === classId && a.kind === kind));
  remote.remove("teacher_assignments", { classId, kind });
  for (const userId of userIds) {
    const row = { userId, classId, kind };
    data.assignments.push(row);
    remote.upsert("teacher_assignments", row);
  }
  audit("교사 배정", `${classLabel(c)} ${kind}`, name(before), name(userIds));
  emit();
  return null;
}

export async function upsertUser(u: Partial<User> & { name: string; loginId: string; roles: Role[]; group: 1 | 2 | null }): Promise<string | { tempPassword: string } | null> {
  if (u.id) {
    const cur = data.users.find((x) => x.id === u.id)!;
    if (data.users.some((x) => x.loginId === u.loginId && x.id !== u.id)) return "이미 사용 중인 아이디입니다.";
    const before = cur.roles.join(",");
    Object.assign(cur, u);
    if (before !== cur.roles.join(",")) audit("권한 변경", cur.name, before, cur.roles.join(","));
    remote.update("profiles", { id: cur.id }, stripPw(cur));
    emit();
    return null;
  }
  if (data.users.some((x) => x.loginId === u.loginId)) return "이미 사용 중인 아이디입니다.";
  if (remoteEnabled) {
    const r = await remote.adminUsers<{ user: Record<string, unknown>; tempPassword: string }>({ action: "create", loginId: u.loginId, name: u.name, group: u.group, roles: u.roles });
    if (typeof r === "string") return r;
    const p = r.user;
    data.users.push({ id: String(p.id), loginId: String(p.login_id), name: String(p.name), roles: p.roles as Role[], group: (p.group as 1 | 2 | null) ?? null, password: "", active: true, mustChangePassword: true, pushAllowed: false });
    audit("계정 등록", `${u.name} (${u.loginId})`, "-", "임시 비밀번호 발급");
    emit();
    return { tempPassword: r.tempPassword };
  }
  const row: User = { password: TEMP_PASSWORD, active: true, mustChangePassword: true, pushAllowed: false, ...u, id: "u_" + uid() } as User;
  data.users.push(row);
  audit("계정 등록", `${row.name} (${row.loginId})`, "-", "임시 비밀번호 발급");
  emit();
  return { tempPassword: TEMP_PASSWORD };
}

/** 권한 규칙: 목사님 계정은 누구도 초기화할 수 없고, 최고 관리자 계정은 최고 관리자만 초기화할 수 있다. */
export function canResetPassword(actor: User, target: User): boolean {
  if (target.roles.includes("owner")) return false;
  if (target.id === actor.id) return false;
  if (target.roles.includes("super")) return actor.roles.includes("super");
  return actor.roles.includes("super") || actor.roles.includes("admin");
}

/** 최고 관리자 계정의 정보·권한·활성 상태는 목사님만 바꿀 수 있다. */
export function canManageAccount(actor: User, target: User): boolean {
  if (target.roles.includes("owner")) return false;
  if (target.roles.includes("super")) return actor.roles.includes("owner");
  if (target.roles.includes("admin")) return actor.roles.includes("super");
  return actor.roles.includes("super") || actor.roles.includes("admin");
}

/** 계정 삭제 권한: 계정 총괄(owner)이거나, 계정 총괄이 지정한 사람(관리자 계정 관리 → 계정 삭제 권한) */
export function canDeleteAccounts(actor: User): boolean {
  return actor.roles.includes("owner") || (data.settings.accountDeleters ?? []).includes(actor.id);
}

/** 이 계정에 남아 있는 기록. 하나라도 있으면 삭제 대신 비활성화해야 한다. */
export function accountRecords(userId: string): string[] {
  const out: string[] = [];
  if (!userId) return out;
  const marks = Object.keys(data.teacherMarks).filter((k) => k.endsWith(`|${userId}`)).length;
  if (marks) out.push(`교사 출석 기록 ${marks}건`);
  const notes = data.notes.filter((n) => n.authorId === userId || (!!n.replyBy && n.replyBy === userId)).length + (data.comments ?? []).filter((c) => c.authorId === userId).length;
  if (notes) out.push(`심방노트·답변 ${notes}건`);
  const saved = Object.values(data.sessions).filter((x) => x.savedBy === userId).length;
  if (saved) out.push(`출석부 저장 ${saved}건`);
  return out;
}

/** 이 교사가 맡은 반 (있으면 삭제 불가 — 먼저 그룹·반 관리에서 배정을 해제해야 한다) */
export function accountClasses(userId: string): string[] {
  return data.assignments
    .filter((a) => a.userId === userId)
    .map((a) => {
      const c = data.classes.find((x) => x.id === a.classId);
      return c ? `${classShort(c)} ${a.kind}` : a.kind;
    });
}

/**
 * 계정 삭제. 반이 배정된 교사는 지울 수 없다.
 * 출석·심방 기록이 있으면 기록은 작성자 이름과 함께 남기고 계정만 없앤다(로그인 불가, 목록에서 사라짐, 아이디 재사용 가능).
 * 기록이 없으면 완전히 지운다.
 */
export async function deleteAccount(targetId: string): Promise<string | null> {
  const actor = me();
  const t = data.users.find((x) => x.id === targetId);
  if (!actor || !t) return "대상을 찾을 수 없습니다.";
  if (!canDeleteAccounts(actor)) return "계정 삭제 권한이 없습니다.";
  if (t.roles.includes("owner") || t.id === actor.id) return "이 계정은 삭제할 수 없습니다.";
  if (t.roles.includes("super") && !actor.roles.includes("super")) return "최고 관리자 계정은 최고 관리자만 삭제할 수 있습니다.";
  const cls = accountClasses(t.id);
  if (cls.length) return `${t.name} 교사는 담당 반(${cls.join(", ")})이 있어 삭제할 수 없습니다. 그룹·반 관리에서 배정을 해제한 뒤 삭제해 주세요.`;
  const keep = accountRecords(t.id).length > 0;
  if (remoteEnabled) {
    const r = await remote.adminUsers<{ ok: boolean; mode: "hard" | "soft"; loginId?: string }>({ action: "delete", userId: t.id });
    if (typeof r === "string") return r;
    if (r.mode === "soft") Object.assign(t, { roles: [], active: false, loginId: r.loginId ?? t.loginId });
    else data.users = data.users.filter((x) => x.id !== t.id);
  } else if (keep) {
    Object.assign(t, { roles: [], active: false, loginId: `deleted_${t.id.replace(/^u_/, "").slice(0, 8)}` });
  } else {
    data.users = data.users.filter((x) => x.id !== t.id);
  }
  data.notifications = data.notifications.filter((n) => n.userId !== t.id);
  if (data.settings.accountDeleters?.includes(t.id)) data.settings.accountDeleters = data.settings.accountDeleters.filter((x) => x !== t.id);
  audit("계정 삭제", `${t.name}`, "-", keep ? "삭제 (지난 기록은 보존)" : "삭제");
  emit();
  return null;
}

export async function resetPassword(targetId: string): Promise<string | { tempPassword: string }> {
  const actor = me();
  const t = data.users.find((x) => x.id === targetId);
  if (!actor || !t) return "대상을 찾을 수 없습니다.";
  if (!canResetPassword(actor, t)) return "이 계정의 비밀번호를 초기화할 권한이 없습니다.";
  if (remoteEnabled) {
    const r = await remote.adminUsers<{ tempPassword: string }>({ action: "reset", userId: t.id });
    if (typeof r === "string") return r;
    t.mustChangePassword = true;
    audit("비밀번호 초기화", t.loginId, "-", "임시 비밀번호 발급");
    emit();
    return { tempPassword: r.tempPassword };
  }
  const temp = "tmp" + Math.random().toString(36).slice(2, 8) + Math.floor(Math.random() * 90 + 10);
  t.password = temp;
  t.mustChangePassword = true;
  audit("비밀번호 초기화", t.loginId, "-", "임시 비밀번호 발급");
  emit();
  return { tempPassword: temp };
}

export function setUserActive(targetId: string, active: boolean): string | null {
  const actor = me();
  const t = data.users.find((x) => x.id === targetId);
  if (!actor || !t) return "대상을 찾을 수 없습니다.";
  if (!canManageAccount(actor, t)) return "이 계정을 변경할 권한이 없습니다.";
  t.active = active;
  remote.update("profiles", { id: t.id }, stripPw(t));
  audit(active ? "계정 활성화" : "계정 비활성화", `${t.name} (${t.loginId})`, active ? "비활성" : "활성", active ? "활성" : "비활성");
  emit();
  return null;
}

export function setPushAllowed(allowed: boolean) {
  const u = me();
  if (!u || u.pushAllowed === allowed) return;
  u.pushAllowed = allowed;
  remote.update("profiles", { id: u.id }, stripPw(u));
  emit();
}

// ───────── 설정·운영 ─────────
export function updateSettings(patch: Partial<Data["settings"]>) {
  Object.assign(data.settings, patch);
  remote.upsert("settings", { id: 1, data: data.settings });
  emit();
}

/** 아직 졸업 처리하지 않은 마지막 학년 학생 (등록·장결자) */
export const pendingGraduates = () => data.students.filter((s) => (s.status === "등록" || s.status === "장결자") && data.classes.find((c) => c.id === s.classId)?.grade === LAST_GRADE);

/** 마지막 학년 학생을 졸업 처리한다. 기록(출석·심방노트)은 남고, 학생 목록·출석부·통계에서는 빠진다. */
/** 학생 영구 삭제(관리자 전용). 출석 기록·심방노트도 함께 지워진다. */
export async function deleteStudent(id: string): Promise<string | null> {
  return deleteStudents([id]);
}

export async function deleteStudents(ids: string[]): Promise<string | null> {
  const picked = data.students.filter((s) => ids.includes(s.id));
  if (!picked.length) return "삭제할 학생을 선택해 주세요.";
  if (remoteEnabled) {
    for (let i = 0; i < picked.length; i += 200) {
      const r = await remote.removeIn("students", picked.slice(i, i + 200).map((s) => s.id));
      if (typeof r === "string") return `학생 삭제에 실패했습니다. (${r})`;
      if (r === 0) return "학생 삭제 권한이 없습니다.";
    }
  }
  const gone = new Set(picked.map((s) => s.id));
  data.students = data.students.filter((s) => !gone.has(s.id));
  for (const k of Object.keys(data.studentMarks)) if (gone.has(k.slice(k.indexOf("|") + 1))) delete data.studentMarks[k];
  data.notes = data.notes.filter((n) => !gone.has(n.studentId));
  if (picked.length === 1) {
    const st = picked[0];
    const c = data.classes.find((x) => x.id === st.classId);
    audit("학생 삭제", `${st.name}${c ? ` (${classLabel(c)})` : ""}`, st.status, "삭제");
  } else audit("학생 삭제", `${picked.length}명 (${picked.slice(0, 3).map((s) => s.name).join(", ")}${picked.length > 3 ? " 외" : ""})`, "-", "삭제");
  emit();
  return null;
}

export async function graduateStudents(ids: string[]): Promise<string | null> {
  const picked = data.students.filter((s) => ids.includes(s.id) && s.status !== "졸업");
  if (!picked.length) return "졸업 처리할 학생을 선택해 주세요.";
  const wrong = picked.filter((s) => data.classes.find((c) => c.id === s.classId)?.grade !== LAST_GRADE);
  if (wrong.length) return `${gradeName(LAST_GRADE)} 학생만 졸업 처리할 수 있습니다. (${wrong.slice(0, 3).map((s) => s.name).join(", ")}${wrong.length > 3 ? ` 외 ${wrong.length - 3}명` : ""})`;
  if (remoteEnabled) {
    const err = await remote.updateIn("students", picked.map((s) => s.id), { status: "졸업" });
    if (err) return /check|constraint/i.test(err) ? "DB에 '졸업' 상태가 아직 추가되지 않았습니다. Supabase SQL Editor에서 안내된 SQL을 먼저 실행해 주세요." : `졸업 처리에 실패했습니다. (${err})`;
  }
  for (const s of picked) s.status = "졸업";
  audit("졸업 처리", `${gradeName(LAST_GRADE)} ${picked.length}명`, "등록", "졸업");
  emit();
  return null;
}

export function promoteGrades(): number {
  let n = 0;
  for (const s of data.students) {
    if (s.status !== "등록" && s.status !== "장결자") continue;
    const c = data.classes.find((x) => x.id === s.classId);
    if (!c || !c.grade || c.grade >= LAST_GRADE) continue;
    const up = GRADES[GRADES.indexOf(c.grade) + 1];
    if (!up) continue;
    const next = data.classes.find((x) => x.group === c.group && x.grade === up && x.no === c.no) ?? data.classes.find((x) => x.group === c.group && x.grade === up);
    if (!next) continue;
    s.classId = next.id;
    remote.upsert("students", s);
    n++;
  }
  audit("진급 처리", `${gradesText(LOWER_GRADES)} ${n}명`, "현재 학년", "다음 학년");
  emit();
  return n;
}

/** 진급예정 학생 (다음 학년도 첫 학년) */
export const preRegistered = () => data.students.filter((s) => s.status === "진급예정");
/** 첫 학년 반에 아직 재학생(등록·장결자)이 남아 있으면 진급예정 학생을 넣지 않는다 */
export const firstGradeOccupied = () => data.students.filter((s) => (s.status === "등록" || s.status === "장결자") && data.classes.find((c) => c.id === s.classId)?.grade === GRADES[0]).length;

export async function activatePreRegistered(): Promise<string | null> {
  const picked = preRegistered();
  if (!picked.length) return "진급예정 학생이 없습니다.";
  if (firstGradeOccupied()) return `${gradeName(GRADES[0])} 반에 아직 재학생이 있습니다. 진급 처리를 먼저 해 주세요.`;
  // 반을 정하지 않은 학생은 '반 미배정'인 채로 등록한다 (학생 관리 > 반: 미배정에서 나중에 배정)
  if (remoteEnabled) {
    const err = await remote.updateIn("students", picked.map((s) => s.id), { status: "등록" });
    if (err) return `진급예정 학생 등록에 실패했습니다. (${err})`;
  }
  for (const s of picked) s.status = "등록";
  audit("진급예정 등록", `${gradeName(GRADES[0])} ${picked.length}명`, "진급예정", "등록");
  emit();
  return null;
}

export function exportBackup(): string {
  updateSettings({ lastBackup: now() });
  return JSON.stringify(data);
}

export function importBackup(json: string): string | null {
  if (remoteEnabled) return "실제 DB 모드에서는 Supabase 대시보드의 백업 기능을 사용해 주세요.";
  try {
    const d = JSON.parse(json) as Data;
    if (d.version !== 1 || !Array.isArray(d.students)) return "출석관리 백업 파일이 아닙니다.";
    data = d;
    audit("백업 복구", "전체 데이터", "-", "복구 완료");
    emit();
    return null;
  } catch {
    return "파일을 읽을 수 없습니다.";
  }
}

// ───────── 캘린더 (기획: docs/캘린더-기획안.md) ─────────
export type EventInput = Pick<CalendarEvent, "title" | "category" | "place" | "memo" | "startDate" | "endDate" | "startTime" | "endTime" | "rsvp">;

const eventError = (err: string) =>
  /calendar_events/.test(err) && /exist|schema cache|find the table/i.test(err)
    ? "DB에 캘린더 표나 반복 칸이 아직 없습니다. Supabase SQL Editor에서 안내된 SQL을 먼저 실행해 주세요."
    : `일정을 저장하지 못했습니다. (${err})`;
const eventWhen = (e: EventInput) => `${e.startDate}${e.endDate !== e.startDate ? ` ~ ${e.endDate}` : ""}${e.startTime ? ` ${e.startTime}` : ""}`;

/**
 * 일정을 등록하거나 고친다. 화면을 먼저 바꾸고, 저장에 실패하면 되돌린 뒤 오류 문구를 돌려준다.
 * repeat: 정한 날까지 반복 일정을 함께 만든다 / following: 같은 반복의 이후 일정도 함께 고친다
 */
export async function saveEvent(input: EventInput, id?: string, opt: { repeat?: { kind: Repeat; until: string }; following?: boolean } = {}): Promise<string | CalendarEvent> {
  const title = input.title.trim();
  if (!title) return "제목을 입력해 주세요.";
  if (input.endDate < input.startDate) return "종료일이 시작일보다 빠릅니다.";
  if (input.startDate === input.endDate && input.startTime && input.endTime && input.endTime <= input.startTime) return "종료 시간이 시작 시간보다 빠릅니다.";
  const before = (data.events ?? []).find((e) => e.id === id);
  if (id && !before) return "이미 삭제된 일정입니다.";
  const newId = () => `ev_${Date.now().toString(36)}${uid()}`;
  const ev: CalendarEvent = {
    ...input,
    title,
    place: input.place?.trim() || null,
    memo: input.memo?.trim() || null,
    endTime: input.startTime ? input.endTime : null,
    id: id ?? newId(),
    seriesId: before?.seriesId ?? null,
    createdBy: before ? before.createdBy : userId,
    createdAt: before?.createdAt ?? now(),
    updatedAt: now(),
  };
  const span = diffDays(ev.startDate, ev.endDate);
  if (opt.repeat && !ev.seriesId) {
    const { kind, until } = opt.repeat;
    const days = repeatDates(kind, ev.startDate, until);
    if (days.length < 2) return "반복 종료일까지 반복할 날이 없습니다. 종료일을 더 뒤로 골라 주세요.";
    if (diffDays(days[0], days[1]) <= span) return "일정 기간이 반복 간격보다 깁니다.";
    ev.seriesId = newSeriesId(kind, uid());
    const rest = days.slice(1).map((day) => ({ ...ev, id: newId(), startDate: day, endDate: addDays(day, span), createdBy: userId, createdAt: now() }));
    return putEvents([ev, ...rest], ` · ${repeatLabel(kind, ev.startDate)} ${days.length}번`);
  }
  if (opt.following && before) {
    const move = diffDays(before.startDate, ev.startDate);
    const { category, place, memo, startTime, endTime, updatedAt, rsvp } = ev;
    const rest = seriesFrom(data, before).filter((e) => e.id !== ev.id).map((e) => {
      const startDate = addDays(e.startDate, move);
      return { ...e, title, category, place, memo, startTime, endTime, updatedAt, rsvp, startDate, endDate: addDays(startDate, span) };
    });
    return putEvents([ev, ...rest], ` · 이후 반복 ${rest.length}개 포함`);
  }
  return putEvents([ev]);
}

/** 여러 일정을 한 번에 저장한다 (전부 저장되거나 전부 안 된다). 첫 일정을 돌려준다 */
async function putEvents(list: CalendarEvent[], note = ""): Promise<string | CalendarEvent> {
  const ids = new Set(list.map((e) => e.id));
  const before = (data.events ?? []).filter((e) => ids.has(e.id));
  const without = () => (data.events ?? []).filter((e) => !ids.has(e.id));
  data.events = [...without(), ...list];
  emit();
  const err = await remote.upsertMany("calendar_events", list);
  if (err) {
    data.events = [...without(), ...before];
    emit();
    return eventError(err);
  }
  const ev = list[0];
  const old = before.find((e) => e.id === ev.id);
  audit(old ? "일정 수정" : "일정 등록", ev.title, old ? `${old.title} · ${eventWhen(old)}` : "-", eventWhen(ev) + note);
  emit();
  return ev;
}

/** 되돌리기: 옮기거나 지우기 전의 일정으로 다시 저장한다 */
export const restoreEvents = (list: CalendarEvent[]) => putEvents(list, list.length > 1 ? ` · 외 ${list.length - 1}개` : "");

/** 일정을 지운다. 실제로 지운 줄 수가 다르면 최신 목록을 다시 받는다 */
export async function deleteEvents(list: CalendarEvent[]): Promise<string | null> {
  const r = await remote.removeIn("calendar_events", list.map((e) => e.id));
  if (typeof r === "string") return `일정을 지우지 못했습니다. (${r})`;
  if (r === 0) {
    void refreshEvents();
    return "삭제 권한이 없거나 이미 삭제되었습니다.";
  }
  const ids = new Set(list.map((e) => e.id));
  data.events = (data.events ?? []).filter((e) => !ids.has(e.id));
  audit("일정 삭제", list[0].title, eventWhen(list[0]), list.length > 1 ? `삭제 · 이후 반복 ${list.length - 1}개 포함` : "삭제");
  emit();
  return null;
}

/** 다른 사람이 바꾼 일정을 다시 받는다 (홈·캘린더를 열 때) */
export async function refreshEvents() {
  const [list, extras] = await Promise.all([remote.events(), remote.eventExtras()]);
  if (list) data.events = list;
  if (extras) {
    data.eventReplies = extras.replies;
    data.eventComments = extras.comments;
  }
  if (list || extras) emit();
}

// ── 참석 확인·일정 댓글 ──
export const EVENT_COMMENT_MAX = 500;
const extraError = (what: string, err: string) =>
  /bible_(rounds|applications)/.test(err) && /exist|schema cache|find the table/i.test(err)
    ? "DB에 성경통독 표가 아직 없습니다. Supabase SQL Editor에서 안내된 SQL을 먼저 실행해 주세요."
    : /calendar_(replies|comments)/.test(err) && /exist|schema cache|find the table/i.test(err)
    ? "DB에 참석 확인·댓글 표가 아직 없습니다. Supabase SQL Editor에서 안내된 SQL을 먼저 실행해 주세요."
    : `${what}을 저장하지 못했습니다. (${err})`;

/** 내 참석 답변을 저장한다. 같은 답을 다시 누르면 답변을 지운다 */
export async function replyEvent(eventId: string, answer: ReplyAnswer): Promise<string | null> {
  if (!userId) return "로그인이 필요합니다.";
  const id = `${eventId}:${userId}`;
  const before = data.eventReplies ?? [];
  const cur = before.find((r) => r.id === id);
  if (cur?.answer === answer) {
    data.eventReplies = before.filter((r) => r.id !== id);
    emit();
    const r = await remote.removeIn("calendar_replies", [id]);
    if (typeof r === "string") { data.eventReplies = before; emit(); return extraError("답변", r); }
    return null;
  }
  const row: EventReply = { id, eventId, userId, answer, updatedAt: now() };
  data.eventReplies = [...before.filter((r) => r.id !== id), row];
  emit();
  const err = await remote.upsertMany("calendar_replies", [row]);
  if (err) { data.eventReplies = before; emit(); return extraError("답변", err); }
  return null;
}

export async function addEventComment(eventId: string, body: string): Promise<string | null> {
  if (!userId) return "로그인이 필요합니다.";
  const text = body.trim();
  if (!text) return "댓글을 입력해 주세요.";
  if (text.length > EVENT_COMMENT_MAX) return `댓글은 ${EVENT_COMMENT_MAX}자까지 쓸 수 있습니다.`;
  const row: EventComment = { id: `ec_${Date.now().toString(36)}${uid()}`, eventId, userId, body: text, createdAt: now() };
  const before = data.eventComments ?? [];
  data.eventComments = [...before, row];
  emit();
  const err = await remote.upsertMany("calendar_comments", [row]);
  if (err) { data.eventComments = before; emit(); return extraError("댓글", err); }
  return null;
}

// ───────── 성경통독 신청 ─────────

/** 회차를 만들거나 고친다 (관리자). 신청 받기를 켜면 다른 회차는 닫는다 */
export async function saveBibleRound(r: Omit<BibleRound, "id" | "createdAt"> & { id?: string }): Promise<string | null> {
  const title = r.title.trim();
  if (!title) return "회차 이름을 입력해 주세요.";
  const before = data.bibleRounds ?? [];
  const old = before.find((x) => x.id === r.id);
  const no = r.no ?? 1;
  if (!(no >= 1 && no <= BIBLE_ROUNDS_PER_YEAR)) return `회차는 1~${BIBLE_ROUNDS_PER_YEAR}회차 중에서 골라 주세요.`;
  const sameYear = before.filter((x) => x.id !== r.id && x.year === r.year);
  if (sameYear.some((x) => (x.no ?? 1) === no)) return `${r.year}년 ${no}회차는 이미 있습니다. 다른 회차를 골라 주세요.`;
  if (sameYear.length >= BIBLE_ROUNDS_PER_YEAR) return `${r.year}년에는 이미 ${BIBLE_ROUNDS_PER_YEAR}회차까지 있습니다. (1년에 최대 ${BIBLE_ROUNDS_PER_YEAR}회)`;
  const row: BibleRound = { id: r.id ?? `br_${Date.now().toString(36)}${uid()}`, title, year: r.year, no, intro: (r.intro ?? "").trim().slice(0, BIBLE_INTRO_MAX), open: r.open, createdAt: old?.createdAt ?? now() };
  const closed = row.open ? before.filter((x) => x.id !== row.id && x.open).map((x) => ({ ...x, open: false })) : [];
  data.bibleRounds = [row, ...before.filter((x) => x.id !== row.id).map((x) => closed.find((c) => c.id === x.id) ?? x)].sort(roundOrder);
  emit();
  const err = await remote.upsertMany("bible_rounds", [row, ...closed]);
  if (err) { data.bibleRounds = before; emit(); return extraError("성경통독 회차", err); }
  return null;
}

export async function deleteBibleRound(id: string): Promise<string | null> {
  const before = { r: data.bibleRounds ?? [], a: data.bibleApps ?? [] };
  data.bibleRounds = before.r.filter((x) => x.id !== id);
  data.bibleApps = before.a.filter((x) => x.roundId !== id);
  emit();
  const r = await remote.removeIn("bible_rounds", [id]);
  if (typeof r === "string" || r === 0) {
    data.bibleRounds = before.r; data.bibleApps = before.a; emit();
    return typeof r === "string" ? `회차를 지우지 못했습니다. (${r})` : "삭제 권한이 없거나 이미 삭제되었습니다.";
  }
  return null;
}

async function saveBibleApps(rows: BibleApp[], label: string): Promise<string | null> {
  if (!rows.length) return null;
  const before = data.bibleApps ?? [];
  const ids = new Set(rows.map((r) => r.id));
  data.bibleApps = [...before.filter((x) => !ids.has(x.id)), ...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  emit();
  const err = await remote.upsertMany("bible_applications", rows);
  if (err) { data.bibleApps = before; emit(); return extraError(label, err); }
  return null;
}

/** 신청서를 학생에 연결하거나(studentId) 연결을 푼다(null) */
export function linkBibleApp(id: string, studentId: string | null) {
  const a = (data.bibleApps ?? []).find((x) => x.id === id);
  return a ? saveBibleApps([{ ...a, studentId }], "신청서 연결") : Promise.resolve("신청서를 찾지 못했습니다.");
}

/** 아직 연결되지 않은 신청서를 규칙대로 학생에 연결하고, 연결한 수를 돌려준다 */
export async function autoLinkBibleApps(roundId: string): Promise<{ linked: number; error: string | null }> {
  const round = (data.bibleRounds ?? []).find((r) => r.id === roundId);
  const rows = (data.bibleApps ?? []).filter((a) => a.roundId === roundId && !a.studentId && !a.canceled)
    .map((a) => ({ a, m: matchStudent(data, a, round) })).filter((x) => x.m.student).map(({ a, m }) => ({ ...a, studentId: m.student!.id }));
  return { linked: rows.length, error: await saveBibleApps(rows, "자동 연결") };
}

/** 신청서를 지우지 않고 '취소됨'으로 표시하거나 되돌린다 */
export function setBibleCanceled(id: string, canceled: boolean) {
  const a = (data.bibleApps ?? []).find((x) => x.id === id);
  return a ? saveBibleApps([{ ...a, canceled }], canceled ? "신청 취소" : "취소 풀기") : Promise.resolve("신청서를 찾지 못했습니다.");
}

export async function deleteBibleApps(ids: string[]): Promise<string | null> {
  const before = data.bibleApps ?? [];
  data.bibleApps = before.filter((x) => !ids.includes(x.id));
  emit();
  const r = await remote.removeIn("bible_applications", ids);
  if (typeof r === "string" || r === 0) {
    data.bibleApps = before; emit();
    return typeof r === "string" ? `신청서를 지우지 못했습니다. (${r})` : "삭제 권한이 없거나 이미 삭제되었습니다.";
  }
  return null;
}

/**
 * 예전 구글폼 응답을 넣는다. 같은 회차에 같은 아이(이름+연락처 또는 연결된 학생)가 이미 있으면
 * 새 줄을 만들지 않고 '기대하는 점'만 최신 것으로 바꾼다. 넣은 뒤 규칙대로 학생에 연결한다.
 */
export async function importBibleApps(roundId: string, rows: BibleApp[]): Promise<{ added: number; merged: number; linked: number; error: string | null }> {
  const round = (data.bibleRounds ?? []).find((r) => r.id === roundId);
  const pool = new Map((data.bibleApps ?? []).filter((a) => a.roundId === roundId).map((a) => [dupKey(a), a]));
  const out = new Map<string, BibleApp>();
  let added = 0, merged = 0;
  for (const r0 of rows) {
    const m = matchStudent(data, r0, round);
    const r = { ...r0, studentId: m.student?.id ?? null };
    const k = dupKey(r);
    const prev = out.get(k) ?? pool.get(k);
    if (prev) {
      merged++;
      out.set(k, { ...prev, hope: r.hope || prev.hope, phone: prev.phone || r.phone, studentId: prev.studentId ?? r.studentId });
    } else { added++; out.set(k, r); }
  }
  const list = [...out.values()];
  const error = await saveBibleApps(list, "구글폼 응답 가져오기");
  return { added, merged, linked: list.filter((a) => a.studentId).length, error };
}

/** 공개 신청 페이지: 지금 신청을 받는 회차 (데모는 이 브라우저의 데모 데이터에서) */
export async function bibleOpenRound(): Promise<BibleRound | null | "error"> {
  if (remoteEnabled) return openBibleRound();
  return (data.bibleRounds ?? []).find((r) => r.open) ?? null;
}

/** 공개 신청 페이지에서 신청서를 넣는다 */
export async function submitBible(roundId: string, f: { name: string; groupNo: number | null; grade: number | null; newFriend: boolean; classNo: number | null; phone: string; hope: string; pledgeStudent: string; pledgeParent: string }): Promise<string | null> {
  const name = f.name.trim();
  if (!f.groupNo) return "몇 시 예배에 참석하는지 골라 주세요.";
  if (!f.newFriend && !f.grade) return "학년을 골라 주세요. 처음 온 친구라면 '새친구'를 골라 주세요.";
  if (!f.newFriend && !f.classNo) return "반을 골라 주세요.";
  if (!name) return "이름을 입력해 주세요.";
  if (name.length > 30) return "이름이 너무 깁니다.";
  const phone = f.phone ? formatPhone(f.phone) : "";
  if (f.newFriend && phone.replace(/\D/g, "").length < 10) return "새친구는 연락드릴 보호자 연락처를 적어 주세요.";
  const hope = f.hope.trim().slice(0, BIBLE_HOPE_MAX);
  if (!hope) return "신청하게 된 동기를 적어 주세요.";
  const pledgeStudent = f.pledgeStudent.trim().slice(0, 30);
  if (!pledgeStudent) return "학생 서약에 학생 이름을 적어 주세요.";
  const pledgeParent = f.pledgeParent.trim().slice(0, 30);
  if (!pledgeParent) return "부모님 서약에 부모님 성함을 적어 주세요.";
  const row = { id: crypto.randomUUID(), roundId, name, groupNo: f.groupNo, grade: f.newFriend ? null : f.grade, classNo: f.newFriend ? null : f.classNo, newFriend: f.newFriend, phone, hope, pledgeStudent, pledgeParent, source: "form" as const };
  if (remoteEnabled) {
    const err = await submitBibleApp(row);
    return err ? `신청하지 못했습니다. 잠시 뒤 다시 시도해 주세요. (${err})` : null;
  }
  data.bibleApps = [...(data.bibleApps ?? []), { ...row, studentId: null, createdAt: now() }];
  emit();
  return null;
}

/** 댓글은 쓴 사람이나 관리자가 지운다 */
export async function deleteEventComment(id: string): Promise<string | null> {
  const before = data.eventComments ?? [];
  data.eventComments = before.filter((c) => c.id !== id);
  emit();
  const r = await remote.removeIn("calendar_comments", [id]);
  if (typeof r === "string" || r === 0) {
    data.eventComments = before;
    emit();
    return typeof r === "string" ? `댓글을 지우지 못했습니다. (${r})` : "삭제 권한이 없거나 이미 삭제되었습니다.";
  }
  return null;
}

/** 교사들의 휴대폰으로 일정 알림을 보내고 결과 문구를 돌려준다 */
export async function pushEvent(id: string): Promise<{ ok: boolean; message: string }> {
  if (!remoteEnabled) return { ok: true, message: "데모에서는 휴대폰 알림을 보내지 않습니다." };
  const r = await remote.api<{ recipients: number; reached: number }>("push-reminders", "POST", { event: id });
  if (typeof r === "string") return { ok: false, message: `일정은 저장했지만 알림은 보내지 못했습니다. (${r})` };
  return { ok: true, message: `교사 ${r.recipients}명 중 ${r.reached}명의 휴대폰으로 알림을 보냈습니다.` };
}


export function resetDemo() {
  data = buildSeed();
  userId = null;
  localStorage.removeItem(SESSION_KEY);
  emit();
}
