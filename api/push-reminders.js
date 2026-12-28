// 출석 미완료 푸시 알림 발송 (Vercel 서버 함수)
// - 매주 일요일 오후 3시(KST)에 Vercel Cron이 호출한다 (vercel.json).
// - 관리자가 앱에서 "알림 보내기"를 누르면 같은 함수를 호출해 기기 푸시만 추가로 보낸다.
// 필요한 환경 변수: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET
// body.test 가 있으면 로그인한 본인 기기로 테스트 푸시만, body.reply(노트 ID)가 있으면 심방 답변 푸시만,
// body.message(메세지 ID)가 있으면 그 메세지를 받은 교사 기기로 새 메세지 푸시만 보낸다.
import * as webpushModule from "web-push";
import { createClient } from "@supabase/supabase-js";
import { classLongLabel, classShortLabel, getDept } from "../src/config/departments.js";

// 이 배포의 부서 (환경 변수 VITE_DEPT, 없으면 초등부)
const DEPT = getDept(process.env.VITE_DEPT);

// 번들 방식에 따라 default 내보내기가 없을 수 있어 둘 다 받는다
const webpush = webpushModule.default ?? webpushModule;

const uid = () => Math.random().toString(36).slice(2, 12);

/** 한국 시간 기준으로 오늘이 일요일이면 오늘, 아니면 가장 최근 일요일 */
function currentSundayKST() {
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  kst.setUTCDate(kst.getUTCDate() - kst.getUTCDay());
  return kst.toISOString().slice(0, 10);
}

/** 활성 관리자(일반·최고) 중 기기를 등록한 사람에게 푸시. except 는 보내지 않을 사람 ID */
async function pushAdmins(sb, payload, except, roles = ["admin", "super"]) {
  const { data: people } = await sb.from("profiles").select("id, roles, active").eq("active", true);
  const ids = (people || []).filter((p) => p.id !== except && (p.roles || []).some((r) => roles.includes(r))).map((p) => p.id);
  if (!ids.length) return { sent: 0, devices: 0 };
  const { data: subs } = await sb.from("push_subscriptions").select("user_id, endpoint, subscription").in("user_id", ids);
  let sent = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify(payload));
      sent++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await sb.from("push_subscriptions").delete().match({ user_id: s.user_id, endpoint: s.endpoint });
    }
  }
  return { sent, devices: (subs || []).length };
}

export default async function handler(req, res) {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    return res.status(503).json({ error: "푸시 알림에 필요한 환경 변수가 설정되지 않았습니다." });
  }
  const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  webpush.setVapidDetails("https://lord-admin.vercel.app", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};

  // ── 테스트: 로그인한 본인 기기로만 서버 푸시를 한 번 보낸다 (교사도 가능) ──
  if (body.test) {
    const { data: me } = token ? await sb.auth.getUser(token) : { data: null };
    if (!me?.user) return res.status(401).json({ error: "로그인이 필요합니다." });
    const { data: subs } = await sb.from("push_subscriptions").select("endpoint, subscription").eq("user_id", me.user.id);
    if (!subs?.length) return res.status(400).json({ error: "이 계정에 등록된 기기가 없습니다. 내 정보에서 '푸시 알림'을 한 번 더 눌러 이 기기를 등록해 주세요." });
    let sent = 0;
    let lastError = "";
    for (const s of subs) {
      try {
        await webpush.sendNotification(s.subscription, JSON.stringify({ title: "주일 출석체크 안내 (테스트)", body: "서버에서 보낸 테스트 알림입니다. 누르면 앱이 열립니다.", url: body.url || "/", tag: "attendance-test" }));
        sent++;
      } catch (e) {
        lastError = e.body || e.message || String(e.statusCode);
        if (e.statusCode === 404 || e.statusCode === 410) await sb.from("push_subscriptions").delete().match({ user_id: me.user.id, endpoint: s.endpoint });
      }
    }
    if (!sent) return res.status(502).json({ error: `기기로 보내지 못했습니다. 내 정보에서 '푸시 알림'을 한 번 더 눌러 기기를 다시 등록해 주세요. (${lastError})` });
    return res.status(200).json({ sent, devices: subs.length });
  }

  // ── 심방 답변: 최고 관리자가 답변을 보내면 노트를 쓴 교사 기기로 푸시 ──
  if (body.reply) {
    const { data: me } = token ? await sb.auth.getUser(token) : { data: null };
    if (!me?.user) return res.status(401).json({ error: "로그인이 필요합니다." });
    const { data: actor } = await sb.from("profiles").select("name, title, roles, active").eq("id", me.user.id).single();
    if (!actor?.active || !actor.roles.includes("super")) return res.status(403).json({ error: "최고 관리자만 보낼 수 있습니다." });
    const { data: note } = await sb.from("visit_notes").select("id, author_id, student_id").eq("id", String(body.reply)).single();
    if (!note) return res.status(404).json({ error: "심방노트를 찾을 수 없습니다." });
    if (note.author_id === me.user.id) return res.status(200).json({ sent: 0 });
    const [{ data: student }, { data: subs }] = await Promise.all([
      sb.from("students").select("name").eq("id", note.student_id).single(),
      sb.from("push_subscriptions").select("endpoint, subscription").eq("user_id", note.author_id),
    ]);
    const text = String(body.text || "").trim();
    const payload = JSON.stringify({
      title: body.edited ? "심방 답변이 수정되었습니다" : "심방노트에 답변이 왔습니다",
      body: `[${student?.name ?? "학생"}] ${actor.title || actor.name}: ${text.length > 80 ? text.slice(0, 80) + "…" : text}`,
      url: `/t/students/${note.student_id}#note-${note.id}`,
      tag: `reply-${note.id}`,
    });
    let sent = 0;
    for (const s of subs || []) {
      try {
        await webpush.sendNotification(s.subscription, payload);
        sent++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) await sb.from("push_subscriptions").delete().match({ user_id: note.author_id, endpoint: s.endpoint });
      }
    }
    return res.status(200).json({ sent, devices: (subs || []).length });
  }

  // ── 새 심방노트: 교사가 노트를 쓰면 관리자 기기로 푸시 ──
  if (body.note) {
    const { data: me } = token ? await sb.auth.getUser(token) : { data: null };
    if (!me?.user) return res.status(401).json({ error: "로그인이 필요합니다." });
    const { data: note } = await sb.from("visit_notes").select("id, author_id, student_id, reason, content").eq("id", String(body.note)).single();
    if (!note) return res.status(404).json({ error: "심방노트를 찾을 수 없습니다." });
    if (note.author_id !== me.user.id) return res.status(403).json({ error: "본인이 쓴 노트만 알릴 수 있습니다." });
    const [{ data: student }, { data: author }] = await Promise.all([
      sb.from("students").select("name, class_id").eq("id", note.student_id).single(),
      sb.from("profiles").select("name").eq("id", me.user.id).single(),
    ]);
    const { data: cls } = student?.class_id ? await sb.from("classes").select("group, grade, no").eq("id", student.class_id).single() : { data: null };
    const where = cls ? (cls.grade ? `${cls.group}부 ${classShortLabel(DEPT, cls.grade, cls.no).replace(/반$/, "")} ` : `${cls.group}부 새친구반 `) : "";
    const text = String(note.content || "").replace(/\s+/g, " ").trim();
    const r = await pushAdmins(sb, {
      title: "새 심방노트가 등록되었습니다",
      body: `[${where}${student?.name ?? "학생"}] ${author?.name ?? "교사"} 선생님${note.reason ? ` · ${note.reason}` : ""}${text ? `: ${text.length > 70 ? text.slice(0, 70) + "…" : text}` : ""}`,
      url: `/admin/notes?note=${note.id}`,
      tag: `note-${note.id}`,
    }, me.user.id);
    return res.status(200).json(r);
  }

  // ── 심방노트 대화: 교사가 답글을 남기면 목사님(최고 관리자) 기기로 푸시 ──
  if (body.comment) {
    const { data: me } = token ? await sb.auth.getUser(token) : { data: null };
    if (!me?.user) return res.status(401).json({ error: "로그인이 필요합니다." });
    const { data: c } = await sb.from("note_comments").select("id, note_id, author_id, body").eq("id", String(body.comment)).single();
    if (!c) return res.status(404).json({ error: "글을 찾을 수 없습니다." });
    if (c.author_id !== me.user.id) return res.status(403).json({ error: "본인이 쓴 글만 알릴 수 있습니다." });
    const { data: note } = await sb.from("visit_notes").select("id, student_id").eq("id", c.note_id).single();
    const [{ data: student }, { data: author }] = await Promise.all([
      note ? sb.from("students").select("name").eq("id", note.student_id).single() : { data: null },
      sb.from("profiles").select("name").eq("id", me.user.id).single(),
    ]);
    const text = String(c.body || "").replace(/\s+/g, " ").trim();
    const r = await pushAdmins(sb, {
      title: "심방노트에 교사 답글이 왔습니다",
      body: `[${student?.name ?? "학생"}] ${author?.name ?? "교사"} 선생님: ${text.length > 80 ? text.slice(0, 80) + "…" : text}`,
      url: `/admin/notes?note=${c.note_id}`,
      tag: `comment-${c.id}`,
    }, me.user.id, ["super"]);
    return res.status(200).json(r);
  }

  // ── 교사별 메세지: 관리자가 메세지를 보내면 받는 교사 기기로 푸시 ──
  if (body.message) {
    const { data: me } = token ? await sb.auth.getUser(token) : { data: null };
    if (!me?.user) return res.status(401).json({ error: "로그인이 필요합니다." });
    const { data: actor } = await sb.from("profiles").select("roles, active").eq("id", me.user.id).single();
    if (!actor?.active || !actor.roles.some((r) => r === "admin" || r === "super")) return res.status(403).json({ error: "관리자만 보낼 수 있습니다." });
    const { data: msg } = await sb.from("teacher_messages").select("id, title, body").eq("id", String(body.message)).single();
    if (!msg) return res.status(404).json({ error: "메세지를 찾을 수 없습니다." });
    const { data: rcpts } = await sb.from("teacher_message_recipients").select("user_id").eq("message_id", msg.id).is("deleted_at", null);
    const ids = (rcpts || []).map((r) => r.user_id);
    if (!ids.length) return res.status(200).json({ sent: 0, devices: 0 });
    const [{ data: subs }, { data: assigns }, { data: profs }] = await Promise.all([
      sb.from("push_subscriptions").select("user_id, endpoint, subscription").in("user_id", ids),
      sb.from("teacher_assignments").select("user_id").in("user_id", ids),
      sb.from("profiles").select("id, name, roles").in("id", ids),
    ]);
    const hasClass = new Set((assigns || []).map((a) => a.user_id));
    // 담당 반이 있으면 교사 화면(/t), 반 없는 부장교사는 부장교사 화면(/h)
    const base = (u) => (hasClass.has(u) || !(profs || []).find((p) => p.id === u)?.roles?.includes("head") ? "/t" : "/h");
    const text = String(msg.body || "").replace(/\s+/g, " ").trim();
    let sent = 0;
    let lastError = "";
    const reached = new Set();
    for (const s of subs || []) {
      try {
        await webpush.sendNotification(s.subscription, JSON.stringify({
          title: "새 메세지가 도착했습니다",
          body: text ? `[${msg.title}] ${text.length > 80 ? text.slice(0, 80) + "…" : text}` : `[${msg.title}]`,
          url: `${base(s.user_id)}/messages/${msg.id}`,
          tag: `msg-${msg.id}`,
        }));
        sent++;
        reached.add(s.user_id);
      } catch (e) {
        lastError = e.body || e.message || String(e.statusCode);
        console.error("[message push] 전송 실패", e.statusCode, lastError);
        if (e.statusCode === 404 || e.statusCode === 410) await sb.from("push_subscriptions").delete().match({ user_id: s.user_id, endpoint: s.endpoint });
      }
    }
    // 알림을 받지 못한 교사: 기기 등록이 없거나 모든 기기 전송이 실패한 사람
    const nameOf = (u) => (profs || []).find((p) => p.id === u)?.name ?? "교사";
    const missed = ids.filter((u) => !reached.has(u)).map(nameOf);
    console.log(`[message push] ${msg.id} 받는 교사 ${ids.length}명, 기기 ${(subs || []).length}대, 전송 ${sent}대, 못 받음 ${missed.length}명`);
    return res.status(200).json({ sent, devices: (subs || []).length, recipients: ids.length, missed, error: lastError || undefined });
  }

  // ── 캘린더: 관리자가 일정을 저장하며 '교사에게 알림'을 켰을 때 교사·부장교사 기기로 푸시 ──
  if (body.event) {
    const { data: me } = token ? await sb.auth.getUser(token) : { data: null };
    if (!me?.user) return res.status(401).json({ error: "로그인이 필요합니다." });
    const { data: actor } = await sb.from("profiles").select("roles, active").eq("id", me.user.id).single();
    if (!actor?.active || !actor.roles.some((r) => r === "admin" || r === "super")) return res.status(403).json({ error: "관리자만 보낼 수 있습니다." });
    const { data: ev } = await sb.from("calendar_events").select("*").eq("id", String(body.event)).single();
    if (!ev) return res.status(404).json({ error: "일정을 찾을 수 없습니다." });
    const [{ data: profs }, { data: assigns }] = await Promise.all([
      sb.from("profiles").select("id, roles").eq("active", true),
      sb.from("teacher_assignments").select("user_id"),
    ]);
    const hasClass = new Set((assigns || []).map((a) => a.user_id));
    const people = (profs || []).filter((p) => p.id !== me.user.id && (p.roles || []).some((r) => r === "teacher" || r === "head"));
    if (!people.length) return res.status(200).json({ recipients: 0, reached: 0 });
    const baseOf = new Map(people.map((p) => [p.id, hasClass.has(p.id) || !p.roles.includes("head") ? "/t" : "/h"]));
    const { data: subs } = await sb.from("push_subscriptions").select("user_id, endpoint, subscription").in("user_id", people.map((p) => p.id));
    const md = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
    const when = `${md(ev.start_date)}${ev.end_date !== ev.start_date ? ` ~ ${md(ev.end_date)}` : ""}${ev.start_time ? ` ${ev.start_time.slice(0, 5)}` : ""}`;
    const reached = new Set();
    await Promise.all((subs || []).map(async (s) => {
      try {
        await webpush.sendNotification(s.subscription, JSON.stringify({ title: `일정 안내: ${ev.title}`, body: `${when}${ev.place ? ` · ${ev.place}` : ""}`, url: `${baseOf.get(s.user_id)}/calendar?event=${ev.id}`, tag: `event-${ev.id}` }));
        reached.add(s.user_id);
      } catch (e) {
        console.error("[event push] 전송 실패", e.statusCode, e.body || e.message);
        if (e.statusCode === 404 || e.statusCode === 410) await sb.from("push_subscriptions").delete().match({ user_id: s.user_id, endpoint: s.endpoint });
      }
    }));
    return res.status(200).json({ recipients: people.length, reached: reached.size });
  }

  // ── 호출자 확인: Vercel Cron(비밀 값) 또는 로그인한 관리자 ──
  const isCron = Boolean(CRON_SECRET) && token === CRON_SECRET;
  if (!isCron) {
    const { data: auth } = await sb.auth.getUser(token);
    const { data: profile } = auth?.user ? await sb.from("profiles").select("roles, active").eq("id", auth.user.id).single() : { data: null };
    const ok = profile?.active && profile.roles.some((r) => r === "admin" || r === "super");
    if (!ok) return res.status(401).json({ error: "권한이 없습니다." });
  }

  // 매주 자동 실행 때 1개월이 지난 알림은 DB에서 지운다 (앱 목록에서는 이미 숨겨짐)
  if (isCron) {
    const cut = new Date();
    cut.setMonth(cut.getMonth() - 1);
    await sb.from("notifications").delete().lt("created_at", cut.toISOString());
  }

  const date = body.date || currentSundayKST();
  const mode = isCron ? "자동" : "수동";

  const [{ data: classes }, { data: sessions }, { data: assigns }, { data: settingsRow }, { data: heads }] = await Promise.all([
    sb.from("classes").select("*"),
    sb.from("sessions").select("target, completed").eq("date", date),
    sb.from("teacher_assignments").select("user_id, class_id, kind").eq("kind", "담임"),
    sb.from("settings").select("data").eq("id", 1).single(),
    sb.from("profiles").select("id, group, roles, active").contains("roles", ["head"]),
  ]);
  const settings = settingsRow?.data || {};
  const done = new Set((sessions || []).filter((s) => s.completed).map((s) => s.target));

  // ── 보낼 알림 목록 만들기 ──
  const items = [];
  if (!isCron || settings.studentNotifyOn !== false) {
    for (const c of classes || []) {
      if (body.classId && c.id !== body.classId) continue;
      if (done.has(`class:${c.id}`)) continue;
      const label = `${c.group}부 ${classLongLabel(DEPT, c.grade, c.no)}`;
      for (const a of (assigns || []).filter((x) => x.class_id === c.id)) {
        items.push({ userId: a.user_id, kind: "student", target: label, title: "주일 출석체크 안내", body: `${label}의 출석체크가 완료되지 않았습니다. 출석 등록을 부탁드립니다.`, url: `/t/check?date=${date}` });
      }
    }
  }
  if ((isCron && settings.teacherNotifyOn) || body.teachers) {
    for (const g of DEPT.groups) {
      if (done.has(`group:${g}`)) continue;
      for (const h of (heads || []).filter((x) => x.active && x.group === g)) {
        items.push({ userId: h.id, kind: "teacher", target: `${g}부 교사`, title: "교사 출석체크 안내", body: `${g}부 교사 출석체크가 완료되지 않았습니다. 출석 등록을 부탁드립니다.`, url: `/h/check?date=${date}` });
      }
    }
  }
  // 점검용 기록: 누구에게 무엇을 보내는지 (이름·연락처 없이 개수만)
  console.log(`[reminders] ${mode} ${date} 학생 알림 ${items.filter((i) => i.kind === "student").length}건, 교사 알림 ${items.filter((i) => i.kind === "teacher").length}건 · 교사 출석 완료: ${DEPT.groups.map((g) => `${g}부 ${done.has(`group:${g}`) ? "완료" : "미완료"}`).join(", ")} · 부장교사 ${DEPT.groups.map((g) => `${g}부 ${(heads || []).filter((h) => h.active && h.group === g).length}명`).join(", ")}${(heads || []).some((h) => h.active && !h.group) ? ` · 소속 없는 부장교사 ${(heads || []).filter((h) => h.active && !h.group).length}명` : ""} · 교사 알림 설정 ${settings.teacherNotifyOn ? "켜짐" : "꺼짐"}`);
  // 자동 실행(주일 오후) 때 관리자에게 미완료 현황 요약
  if (isCron) {
    const left = (classes || []).filter((c) => !done.has(`class:${c.id}`)).sort((a, b) => a.group - b.group || a.grade - b.grade || a.no - b.no);
    const short = (c) => (c.grade ? `${c.group}부 ${classShortLabel(DEPT, c.grade, c.no).replace(/반$/, "")}` : `${c.group}부 새친구반`);
    const teacherLeft = settings.teacherNotifyOn ? DEPT.groups.filter((g) => !done.has(`group:${g}`)) : [];
    const parts = [];
    if (left.length) parts.push(`학생 출석 미완료 ${left.length}개 반: ${left.slice(0, 6).map(short).join(", ")}${left.length > 6 ? ` 외 ${left.length - 6}개` : ""}`);
    if (teacherLeft.length) parts.push(`교사 출석 미완료: ${teacherLeft.map((g) => `${g}부`).join(", ")}`);
    await pushAdmins(sb, {
      title: parts.length ? "이번 주 출석 미완료 현황" : "이번 주 출석이 모두 완료되었습니다",
      body: parts.length ? parts.join(" / ") : "모든 반의 출석체크가 끝났습니다. 수고 많으셨습니다.",
      url: "/admin",
      tag: `admin-summary-${date}`,
    });
  }
  if (!items.length) return res.status(200).json({ date, sent: 0, failed: 0, message: "미완료 출석부가 없습니다." });

  const userIds = [...new Set(items.map((i) => i.userId))];
  const { data: subs } = await sb.from("push_subscriptions").select("user_id, endpoint, subscription").in("user_id", userIds);

  let sent = 0;
  let failed = 0;
  const logs = [];
  const notifications = [];
  for (const item of items) {
    const mine = (subs || []).filter((s) => s.user_id === item.userId);
    let result = mine.length ? "실패" : "권한 미허용";
    for (const s of mine) {
      try {
        await webpush.sendNotification(s.subscription, JSON.stringify({ title: item.title, body: item.body, url: item.url, tag: `reminder-${date}` }));
        result = "성공";
      } catch (e) {
        // 만료된 기기 등록은 지운다
        if (e.statusCode === 404 || e.statusCode === 410) await sb.from("push_subscriptions").delete().match({ user_id: s.user_id, endpoint: s.endpoint });
      }
    }
    if (result === "성공") sent++;
    else failed++;
    // 수동 발송은 앱이 이미 알림 목록·발송 결과를 기록했으므로 자동 발송일 때만 남긴다
    if (isCron) {
      notifications.push({ id: uid(), user_id: item.userId, kind: item.kind, title: item.title, body: item.body, date, read: false });
      logs.push({ id: uid(), mode, user_id: item.userId, target: item.target, result });
    }
  }
  if (notifications.length) await sb.from("notifications").insert(notifications);
  if (logs.length) await sb.from("notification_logs").insert(logs);
  return res.status(200).json({ date, sent, failed });
}
