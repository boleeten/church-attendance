import { useCareLogIds } from "../lib/careLog";
import { useEffect, useRef, useState } from "react";
import { bibleTagsOf, bibleTitlesOf } from "../lib/bible";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { addWeeks, currentSunday, todayISO, fmtBirth, fmtDateTimeKo, fmtDot, fmtKo, fmtMD, fmtStamp, sundaysOfMonth, ym } from "../lib/date";
import { enablePush, pushPermission, sendTestNotification } from "../lib/push";
import { headBirthdays, remoteEnabled, toast } from "../lib/remote";
import { classSummary, consecutiveAbsences, monthBirthdays, newFriendsReady, NEW_FRIEND_WEEKS, groupTeachers, personRate, pctText, roster, teacherDuty, teacherSummary, yearSundays } from "../lib/stats";
import { classLabel, logout, markAllRead, markRead, setPushAllowed, setUserPhone, setStudentInfo, setStudentPhoto, type StudentInfo, useData, useMe } from "../lib/store";
import type { Gender, Student } from "../lib/types";
import { Avatar, Badge, Button, Icon, MarkDot, Note, PhotoAvatar, Progress, Sheet } from "../ui";
import { PhotoCropper, photoKB } from "../ui/PhotoCropper";
import { NoteSheet } from "./Attendance";
import { PasswordForm } from "./Auth";
import { MonthEvents } from "./Calendar";
import { InboxMenuRow, MessagePopup } from "./Messages";
import { inboxOf, visibleNotifications } from "../lib/messages";
import { formatPhone } from "../lib/phone";
import { noteStatus } from "../lib/notes";
import { NoteThread } from "../ui/NoteThread";
import { CareLogSection } from "../ui/CareLog";
import { UserAvatar, UserPhotoButtons } from "../ui/UserPhoto";
import { BUILD_TIME, checkAndReload } from "../lib/update";
import { DateDial } from "../ui/DateDial";
import { InstallGuide } from "../ui/InstallGuide";
import { AppBar, ClassPicker, currentTeacherGroup, HEAD_TABS, isAdmin, Phone, setTeacherGroup, TEACHER_TABS, teacherGroups, useMyClass } from "./Shell";

function Bell({ base }: { base: string }) {
  const d = useData();
  const u = useMe()!;
  const unread = visibleNotifications(d, u.id).some((n) => !n.read);
  return (
    <Link to={`${base}/notifications`} className="icon-btn bordered" aria-label={unread ? "알림, 읽지 않은 알림 있음" : "알림"}>
      <Icon name="bell" size={22} />
      {unread && <span className="dot" />}
    </Link>
  );
}

/** 홈 카드: 위쪽 날짜 다이얼로 지난 주일을 돌려 볼 수 있다 (Figma 199:2349, 113:896) */
function Hero({ tone, date, dates, onDate, sum, unit, cta, to }: { tone: "teacher" | "head"; date: string; dates: string[]; onDate: (d: string) => void; sum: ReturnType<typeof classSummary>; unit: string; cta: string; to: string }) {
  const done = sum.total ? Math.round(((sum.p + sum.a) / sum.total) * 100) : 0;
  const cur = currentSunday();
  const isCur = date === cur;
  return (
    <section className={`hero ${tone}`}>
      <div className="hero-dial">
        <DateDial dates={[...dates, addWeeks(dates[dates.length - 1] ?? cur, 1)]} selectable={dates.length} value={date} onChange={onDate} label={(iso) => `${ym(iso).m}월 ${ym(iso).d}일`} />
      </div>
      <div className="hero-body">
        <div className="stat4">
          <div><strong>{sum.total}</strong><span>{unit}</span></div>
          <div><strong className="c-success">{sum.p}</strong><span>출석</span></div>
          <div><strong className="c-error">{sum.a}</strong><span>결석</span></div>
          <div><strong className="c-neutral">{sum.u}</strong><span>미확인</span></div>
        </div>
        <div className="col g8">
          <div className="row between t-xs"><span className="hero-label">완료율</span><strong>{done}%</strong></div>
          <Progress value={done} />
        </div>
        <Link to={isCur ? to : `${to}?date=${date}`} className="btn secondary l block">{cta}</Link>
      </div>
    </section>
  );
}

/** 부서 전체 학생의 이번 달 생일 (반 없는 교사 홈, 부장 홈) */
function MonthBirthdays() {
  const d = useData();
  const u = useMe()!;
  const today = todayISO();
  const month = +today.slice(5, 7);
  const active = d.students.filter((s) => s.status !== "졸업" && s.status !== "교회이동" && s.status !== "진급예정");
  // 운영에서 관리자가 아닌 부장교사는 학생 명단을 받지 않으므로 생일만 따로 받는다
  const ask = remoteEnabled && !isAdmin(u) && u.roles.includes("head");
  const [far, setFar] = useState<Awaited<ReturnType<typeof headBirthdays>> | undefined>();
  useEffect(() => {
    if (!ask) return;
    let live = true;
    void headBirthdays(month).then((x) => live && setFar(x), () => live && setFar(null));
    return () => { live = false; };
  }, [ask, month]);
  const birthdays = ask
    ? (far ?? []).map((b) => ({ s: { id: b.id, name: b.name, classId: b.classId, photo: undefined }, day: b.day, isToday: b.day === +today.slice(8, 10) }))
    : monthBirthdays(active, month, today);
  const empty = !ask || far ? `${month}월에 생일인 학생이 없습니다.` : far === null ? "생일을 불러오지 못했습니다." : "불러오는 중입니다.";
  return (
    <>
      <div className="row between">
        <h2 className="t-base b">이번 달 생일</h2>
        <strong className="c-primary">{birthdays.length}명</strong>
      </div>
      <div className="card pad col g16">
        {birthdays.length === 0 && <p className="muted" style={{ textAlign: "center" }}>{empty}</p>}
        {birthdays.map(({ s, day, isToday }) => {
          const c = d.classes.find((x) => x.id === s.classId);
          return (
            <div key={s.id} className="row g12">
              <Avatar name={s.name} photo={s.photo} />
              <div className="col g2 grow">
                <strong className="t-base sb">{s.name}</strong>
                <span className="t-xs muted">{c ? `${classLabel(c)} · ` : ""}{month}월 {day}일</span>
              </div>
              {isToday && <Badge tone="error">오늘</Badge>}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** 반을 맡지 않은 교사·행정팀의 교사 홈: 교사 공지, 일정, 이번 달 생일, 관리자 화면 바로가기 */
function StaffHome() {
  const d = useData();
  const u = useMe()!;
  const nav = useNavigate();
  const admin = isAdmin(u);
  const inbox = inboxOf(d, u.id);
  // 받은 메세지가 없는 관리자는 보낸 교사 공지 전체에서 최근 것을 본다
  // 받은 공지 + (관리자는) 부서에서 보낸 교사별 메세지까지 최근 순으로
  const mineIds = new Set(inbox.map((m) => m.id));
  const notices = [...inbox, ...(admin ? (d.messages ?? []).filter((m) => !mineIds.has(m.id)) : [])]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);
  return (
    <div className="mbody col g16">
      {admin && (
        <button type="button" className="entry-card" onClick={() => nav("/admin")}>
          <span className="entry-ico"><Icon name="shield" size={24} /></span>
          <span className="col g4 grow" style={{ textAlign: "left" }}>
            <strong className="t-lg b">관리자 화면으로</strong>
            <span className="t-xs muted">학생·교사·출결 관리 업무</span>
          </span>
          <Icon name="right" size={20} />
        </button>
      )}
      {!admin && !u.roles.includes("head") && <p className="empty">배정된 담당 반이 없습니다. 관리자에게 문의해 주세요.</p>}
      <div className="row between">
        <h2 className="t-base b">교사 공지</h2>
        <Link to={admin && !inbox.length ? "/admin/messages" : "/t/messages"} className="t-xs c-primary">모두 보기</Link>
      </div>
      <div className="card pad col g12">
        {notices.length === 0 && <p className="muted" style={{ textAlign: "center" }}>교사 공지가 없습니다.</p>}
        {notices.map((m) => (
          <Link key={m.id} to={mineIds.has(m.id) ? `/t/messages/${m.id}` : `/admin/messages?open=${m.id}`} className="col g2">
            <strong className="t-base sb ellipsis">{m.title || m.body.split("\n")[0]}</strong>
            <span className="t-xs muted">{fmtStamp(m.createdAt)}</span>
          </Link>
        ))}
      </div>
      <MonthEvents base="/t" />
      <MonthBirthdays />
      <TeacherFaces />
    </div>
  );
}

export function TeacherHome() {
  const d = useData();
  const u = useMe()!;
  const { cls } = useMyClass();
  const [date, setDate] = useState(currentSunday);
  if (!cls)
    return (
      <Phone tabs={TEACHER_TABS}>
        <AppBar title={`${u.name} 선생님`} right={<Bell base="/t" />} />
        <StaffHome />
        <MessagePopup base="/t" />
      </Phone>
    );
  const dates = yearSundays(d);
  const kind = d.assignments.find((a) => a.userId === u.id && a.classId === cls.id)?.kind ?? "담임";
  const streaks = roster(d, cls.id)
    .map((s) => ({ s, ...consecutiveAbsences(d.studentMarks, s.id, dates) }))
    .filter((x) => x.count >= 2)
    .sort((a, b) => b.count - a.count);
  const today = todayISO();
  const month = +today.slice(5, 7);
  const birthdays = monthBirthdays(roster(d, cls.id), month, today);
  const ready = cls.grade === 0 ? newFriendsReady(d).filter(({ s }) => s.classId === cls.id) : [];
  return (
    <Phone tabs={TEACHER_TABS}>
      <header className="row between" style={{ padding: "12px 20px" }}>
        <div className="col g2">
          <span className="muted">{classLabel(cls)} {kind}</span>
          <h1 className="t-2xl b">{u.name} 선생님</h1>
        </div>
        <Bell base="/t" />
      </header>
      <div className="mbody">
        <Hero tone="teacher" date={date} dates={dates} onDate={setDate} sum={classSummary(d, date, cls.id)} unit="전체" cta="출석체크 하기" to="/t/check" />
        {ready.length > 0 && (
          <div className="nf-alert col" style={{ alignItems: "stretch", gap: 10 }}>
            <strong className="sb">반 배정 대상 {ready.length}명</strong>
            <span className="t-sm">{NEW_FRIEND_WEEKS}주 연속 출석했습니다. 관리자(부장교사)에게 학년 반 배정을 요청해 주세요.</span>
            {ready.map(({ s, weeks }) => (
              <Link key={s.id} to={`/t/students/${s.id}`} className="row g10" style={{ color: "inherit" }}>
                <Avatar name={s.name} photo={s.photo} size={32} />
                <strong className="sb grow">{s.name}</strong>
                <span className="t-xs">{weeks}주 연속 출석</span>
              </Link>
            ))}
          </div>
        )}
        <div className="row between">
          <h2 className="t-base b">최근 연속 결석 학생</h2>
          <strong className="c-error">{streaks.length}명</strong>
        </div>
        <div className="card pad col g16">
          {streaks.length === 0 && <p className="muted" style={{ textAlign: "center" }}>2주 이상 연속으로 결석한 학생이 없습니다.</p>}
          {streaks.map(({ s, count, lastPresent }) => (
            <div key={s.id} className="row g12">
              <Link to={`/t/students/${s.id}`} className="row g12 grow">
                <Avatar name={s.name} photo={s.photo} />
                <div className="col g2 grow">
                  <strong className="t-base sb">{s.name}</strong>
                  <span className="t-xs muted">{count}주 연속 결석 · 마지막 출석 {lastPresent ? fmtMD(lastPresent) : "기록 없음"}</span>
                </div>
              </Link>
              <a className="icon-btn soft" href={`tel:${s.guardianPhone}`} aria-label={`${s.name} 보호자에게 전화`}><Icon name="phone" /></a>
            </div>
          ))}
        </div>
        <div className="row between">
          <h2 className="t-base b">이번 달 생일</h2>
          <strong className="c-primary">{birthdays.length}명</strong>
        </div>
        <div className="card pad col g16">
          {birthdays.length === 0 && <p className="muted" style={{ textAlign: "center" }}>{month}월에 생일인 학생이 없습니다.</p>}
          {birthdays.map(({ s, day, isToday }) => (
            <Link key={s.id} to={`/t/students/${s.id}`} className="row g12">
              <Avatar name={s.name} photo={s.photo} />
              <div className="col g2 grow">
                <strong className="t-base sb">{s.name}</strong>
                <span className="t-xs muted">{month}월 {day}일 · {fmtBirth(s.birthDate)}</span>
              </div>
              {isToday && <Badge tone="error">오늘</Badge>}
            </Link>
          ))}
        </div>
        <MonthEvents base="/t" />
        <TeacherFaces />
      </div>
      <MessagePopup base="/t" />
    </Phone>
  );
}

export function HeadHome() {
  const d = useData();
  const u = useMe()!;
  const g = u.group ?? 1;
  const [date, setDate] = useState(currentSunday);
  const dates = yearSundays(d);
  const pending = groupTeachers(d, g).filter((t) => !d.teacherMarks[`${date}|${t.id}`]);
  return (
    <Phone tabs={HEAD_TABS}>
      <header className="row between" style={{ padding: "12px 20px" }}>
        <div className="col g2">
          <span className="muted">{g}부 부장교사</span>
          <h1 className="t-2xl b">{u.name} 부장님</h1>
        </div>
        <Bell base="/h" />
      </header>
      <div className="mbody">
        <Hero tone="head" date={date} dates={dates} onDate={setDate} sum={teacherSummary(d, date, g)} unit="전체 교사" cta="교사 출석체크 하기" to="/h/check" />
        <Note>부장님 본인과 {g}부 소속 교사의 출석을 체크할 수 있습니다.</Note>
        <div className="row between">
          <h2 className="t-base b">미확인 교사</h2>
          <strong className="muted">{pending.length}명</strong>
        </div>
        <div className="card pad col g16">
          {pending.length === 0 && <p className="muted" style={{ textAlign: "center" }}>모든 교사의 출석을 확인했습니다.</p>}
          {pending.map((t) => (
            <div key={t.id} className="row g12">
              <Avatar name={t.name} size={36} />
              <div className="col g2 grow">
                <strong className="sb">{t.name}</strong>
                <span className="t-xs muted">{g}부 {teacherDuty(d, t)}</span>
              </div>
              <Badge>미확인</Badge>
            </div>
          ))}
        </div>
        <MonthEvents base="/h" />
        <MonthBirthdays />
      </div>
      <MessagePopup base="/h" />
    </Phone>
  );
}

export function Notifications({ base }: { base: "/t" | "/h" }) {
  const d = useData();
  const u = useMe()!;
  const nav = useNavigate();
  const mine = visibleNotifications(d, u.id);
  const group = (label: string, list: typeof mine) =>
    list.length > 0 && (
      <>
        <span className="t-xs sb muted">{label}</span>
        <div className="card list">
          {list.map((n) => (
            <button
              key={n.id}
              type="button"
              className="row g12"
              style={{ padding: 16, alignItems: "flex-start", textAlign: "left", width: "100%" }}
              onClick={() => {
                markRead(n.id);
                nav(n.link ?? `${base}/check?date=${n.date}`);
              }}
            >
              <span className="icon-btn" style={{ width: 40, height: 40, borderRadius: 20, background: n.read ? "var(--soft)" : n.kind === "reply" || n.kind === "message" ? "var(--soft)" : "var(--error-soft)", color: n.read ? "var(--text)" : n.kind === "reply" || n.kind === "message" ? "var(--primary)" : "var(--error)" }}>
                <Icon name={n.kind === "reply" ? "note" : n.kind === "message" ? "mail" : "bell"} />
              </span>
              <span className="col g4 grow">
                <span className="row g6">
                  <strong className="sb grow">{n.title}</strong>
                  {!n.read && <i style={{ width: 8, height: 8, borderRadius: 4, background: "var(--error)" }} aria-label="안 읽음" />}
                </span>
                <span className={n.read ? "muted" : ""} style={{ lineHeight: 1.4 }}>{n.body}</span>
                <span className="t-xs muted">{fmtDateTimeKo(n.createdAt)}</span>
              </span>
            </button>
          ))}
        </div>
      </>
    );
  return (
    <Phone>
      <AppBar back title="알림" right={<button type="button" className="sb c-primary" onClick={markAllRead}>모두 읽음</button>} />
      <div className="mbody" style={{ gap: 12 }}>
        {mine.length === 0 && <p className="empty">받은 알림이 없습니다.</p>}
        {group("새 알림", mine.filter((n) => !n.read))}
        {group("지난 알림", mine.filter((n) => n.read))}
        <p className="row g6 t-xs muted"><Icon name="info" size={14} />출석 알림은 해당 주일 {base === "/h" ? "교사 " : ""}출석체크 화면으로, 심방 답변 알림은 그 학생의 심방노트로, 새 메세지 알림은 그 메세지로 이동합니다.</p>
      </div>
    </Phone>
  );
}

export function StudentList() {
  const d = useData();
  const { cls } = useMyClass();
  const careIds = useCareLogIds();
  const [q, setQ] = useState("");
  const list = cls ? roster(d, cls.id).filter((s) => s.name.includes(q.trim())) : [];
  return (
    <Phone tabs={TEACHER_TABS}>
      <AppBar title="우리 반 학생" right={<span className="muted sb">{cls ? roster(d, cls.id).length : 0}명</span>} />
      <div className="mbody">
        <div className="input">
          <Icon name="search" size={18} />
          <input placeholder="이름으로 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="학생 이름 검색" />
        </div>
        <div className="card list">
          {list.length === 0 && <p className="empty">{q ? "검색 결과가 없습니다." : "등록된 학생이 없습니다."}</p>}
          {list.map((s) => {
            return (
              <div key={s.id} className="col g12" style={{ padding: "14px 16px" }}>
                <div className="row g12">
                  <Avatar name={s.name} photo={s.photo} />
                  <div className="col g4 grow" style={{ minWidth: 0 }}>
                    <span className="row g6" style={{ minWidth: 0 }}><strong className="t-base sb ellipsis">{s.name}</strong>{careIds.has(s.id) && <Badge tone="info">양육</Badge>}{bibleTagsOf(d, s.id).map((t) => <Badge key={t} tone="fresh">{t}</Badge>)}</span>
                  </div>
                  <Link to={`/t/students/${s.id}`} className="btn outline s" aria-label={`${s.name} 학생 상세정보`}>학생 상세정보</Link>
                </div>
                {(s.phone || s.guardianPhone) && (
                  <div className="row g8">
                    {s.phone && <a className="call-btn" href={`tel:${s.phone}`} aria-label={`${s.name} 학생에게 전화`}><Icon name="phone" size={16} />학생 전화</a>}
                    {s.guardianPhone && <a className="call-btn warm" href={`tel:${s.guardianPhone}`} aria-label={`${s.name} 보호자에게 전화`}><Icon name="phone" size={16} />보호자 전화</a>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Phone>
  );
}

export function StudentDetail() {
  const d = useData();
  const { id } = useParams();
  const file = useRef<HTMLInputElement>(null);
  const [noteFor, setNoteFor] = useState<Student | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [edit, setEdit] = useState<StudentInfo | null>(null);
  const s = d.students.find((x) => x.id === id);
  const u = useMe()!;
  const allowed = s && (isAdmin(u) || d.assignments.some((a) => a.userId === u.id && a.classId === s.classId));
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash.startsWith("#note-")) return;
    const t = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    return () => window.clearTimeout(t);
  }, [hash]);
  if (!s || !allowed)
    return (
      <Phone>
        <AppBar back title="학생 상세" />
        <p className="empty">담당 반 학생만 조회할 수 있습니다.</p>
      </Phone>
    );
  const cls = d.classes.find((c) => c.id === s.classId)!;
  const dates = yearSundays(d);
  const cur = currentSunday();
  const { y, m } = ym(cur);
  const monthDates = sundaysOfMonth(y, m).filter((x) => x <= cur);
  const month = personRate(d.studentMarks, s.id, monthDates);
  const year = personRate(d.studentMarks, s.id, dates);
  const streak = consecutiveAbsences(d.studentMarks, s.id, dates);
  const notes = d.notes.filter((n) => n.studentId === s.id);
  const contact = (label: string, num: string) => (
    <div className="row between" style={{ padding: 16 }}>
      <div className="col g4">
        <span className="t-xs muted">{label}</span>
        <strong className="t-base sb num">{num || "등록된 번호 없음"}</strong>
      </div>
      {num && <a className="btn secondary s" href={`tel:${num}`}>전화 걸기</a>}
    </div>
  );
  return (
    <Phone>
      <AppBar back title="학생 상세" />
      <div className="mbody">
        <div className="col center g8">
          <Avatar name={s.name} photo={s.photo} size={88} />
          <strong className="t-xl b">{s.name}</strong>
          <div className="row g6">
            <Badge tone="info">{classLabel(cls)}</Badge>
            <Badge tone={s.status === "등록" ? "success" : s.status === "새친구" ? "fresh" : s.status === "장결자" ? "warning" : "neutral"}>{s.status}</Badge>
            {bibleTitlesOf(d, s.id).map((t) => <Badge key={t} tone="fresh">{t} 신청</Badge>)}
          </div>
          <div className="row g8">
            <Button variant="outline" size="s" onClick={() => file.current?.click()}><Icon name="camera" size={14} />{s.photo ? "사진 변경" : "사진 등록"}</Button>
            {s.photo && <Button variant="outline" size="s" onClick={() => window.confirm("등록된 사진을 삭제할까요?") && (setStudentPhoto(s.id, null), toast("사진을 삭제했습니다."))}>삭제</Button>}
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (!f.type.startsWith("image/")) return toast("사진 파일만 등록할 수 있습니다.", "error");
              setCropFile(f);
            }}
          />
        </div>
        <div className="card list">
          <div className="row between g12" style={{ padding: 16 }}>
            <div className="row g24 grow">
              <div className="col g4">
                <span className="t-xs muted">생년월일</span>
                <strong className={`t-base sb num ${s.birthDate ? "" : "c-error"}`}>{fmtBirth(s.birthDate) || "미입력"}</strong>
              </div>
              <div className="col g4">
                <span className="t-xs muted">성별</span>
                <strong className={`t-base sb ${s.gender ? "" : "c-error"}`}>{s.gender ?? "미입력"}</strong>
              </div>
            </div>
            <Button variant="secondary" size="s" onClick={() => setEdit({ birthDate: s.birthDate ?? null, gender: s.gender ?? null, phone: s.phone, guardianPhone: s.guardianPhone, guardianRel: s.guardianRel })}>정보 수정</Button>
          </div>
          {contact("학생", s.phone)}
          {contact(`보호자 (${s.guardianRel})`, s.guardianPhone)}
          <p className="row g6 t-xs muted" style={{ padding: "12px 16px" }}><Icon name="lock" size={14} />이름·소속 반·상태는 관리자만 변경할 수 있습니다.</p>
        </div>
        <div className="row g12">
          <div className="card pad col g4 grow">
            <span className="t-xs muted">{m}월 출석률</span>
            <strong className={`t-2xl b ${month.rate !== null && month.rate < 50 ? "c-error" : ""}`}>{pctText(month.rate)}</strong>
            <span className="t-xs muted">{month.p} / {month.total}주</span>
          </div>
          <div className="card pad col g4 grow">
            <span className="t-xs muted">{y}년 출석률</span>
            <strong className="t-2xl b">{pctText(year.rate)}</strong>
            <span className="t-xs muted">{year.p} / {year.total}주</span>
          </div>
        </div>
        <div className="row between">
          <h2 className="t-base b">최근 출석 기록</h2>
          {streak.count >= 2 && <strong className="t-xs c-error">{streak.count}주 연속 결석</strong>}
        </div>
        <div className="card pad row between">
          {dates.slice(-6).map((dt) => (
            <div key={dt} className="col center g8">
              <span className="t-xs muted">{fmtMD(dt)}</span>
              <MarkDot mark={d.studentMarks[`${dt}|${s.id}`]} />
            </div>
          ))}
        </div>
        <CareLogSection studentId={s.id} />
        <div className="row between">
          <h2 className="t-base b">심방노트</h2>
          <Button variant="secondary" size="s" onClick={() => setNoteFor(s)}>노트 작성</Button>
        </div>
        {notes.length === 0 && <p className="card pad muted" style={{ textAlign: "center" }}>작성된 심방노트가 없습니다.</p>}
        {notes.map((n) => {
          const st = noteStatus(d, n);
          return (
            <div key={n.id} id={`note-${n.id}`} className={`card pad col g8 ${hash === `#note-${n.id}` ? "flash" : ""}`}>
              <div className="row g8">
                {n.reason && <Badge tone="error">{n.reason}</Badge>}
                <span className="t-xs muted grow">{fmtDot(n.date)}</span>
                {st !== "wait" && <Badge tone="info">답변 완료</Badge>}
              </div>
              <p style={{ lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{n.content || "(내용 없음)"}</p>
              <span className="t-xs muted">{d.users.find((x) => x.id === n.authorId)?.name ?? "-"} · {fmtStamp(n.createdAt)}</span>
              <NoteThread note={n} compose />
            </div>
          );
        })}
      </div>
      {noteFor && <NoteSheet student={noteFor} date={cur} onClose={() => setNoteFor(null)} />}
      {edit && (
        <Sheet onClose={() => setEdit(null)}>
          <h2 className="t-lg b">{s.name} 정보 수정</h2>
          <form
            className="col g12"
            onSubmit={(e) => {
              e.preventDefault();
              const err = setStudentInfo(s.id, edit);
              toast(err ?? "학생 정보를 저장했습니다.", err ? "error" : "info");
              if (!err) setEdit(null);
            }}
          >
            <div className="field"><label htmlFor="si-birth">생년월일</label>
              <div className="input m"><input id="si-birth" type="date" value={edit.birthDate ?? ""} max={todayISO()} onChange={(e) => setEdit({ ...edit, birthDate: e.target.value || null })} /></div>
            </div>
            <div className="field"><label>성별</label>
              <div className="row g8" role="radiogroup" aria-label="성별">
                {(["남", "여"] as Gender[]).map((g) => (
                  <button key={g} type="button" role="radio" aria-checked={edit.gender === g} className={`chip ${edit.gender === g ? "on" : ""}`} style={{ minWidth: 72 }} onClick={() => setEdit({ ...edit, gender: edit.gender === g ? null : g })}>{g}</button>
                ))}
              </div>
            </div>
            <div className="field"><label htmlFor="si-phone">학생 연락처</label>
              <div className="input m"><input id="si-phone" type="tel" inputMode="numeric" placeholder="010-0000-0000" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: formatPhone(e.target.value) })} /></div>
            </div>
            <div className="row g8">
              <div className="field grow"><label htmlFor="si-gphone">보호자 연락처</label>
                <div className="input m"><input id="si-gphone" type="tel" inputMode="numeric" placeholder="010-0000-0000" value={edit.guardianPhone} onChange={(e) => setEdit({ ...edit, guardianPhone: formatPhone(e.target.value) })} /></div>
              </div>
              <div className="field" style={{ width: 96 }}><label htmlFor="si-rel">관계</label>
                <div className="input m"><input id="si-rel" placeholder="모 / 부" value={edit.guardianRel} onChange={(e) => setEdit({ ...edit, guardianRel: e.target.value })} /></div>
              </div>
            </div>
            <div className="row g8" style={{ marginTop: 4 }}>
              <Button type="button" variant="outline" block onClick={() => setEdit(null)}>취소</Button>
              <Button type="submit" block>저장</Button>
            </div>
          </form>
        </Sheet>
      )}
      {cropFile && (
        <PhotoCropper
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onDone={(photo) => {
            const err = setStudentPhoto(s.id, photo);
            toast(err ?? `사진을 저장했습니다. (약 ${photoKB(photo)}KB)`, err ? "error" : "info");
            setCropFile(null);
          }}
        />
      )}
    </Phone>
  );
}

/** 내 정보 › 전화번호 (본인이 직접 등록·수정) */
function MyPhoneRow() {
  const u = useMe()!;
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(u.phone ?? "");
  const save = () => {
    const err = setUserPhone(u.id, formatPhone(v));
    if (err) return toast(err, "error");
    toast(v.trim() ? "전화번호를 저장했습니다." : "전화번호를 지웠습니다.");
    setOpen(false);
  };
  return (
    <>
      <button type="button" className="menu-row" onClick={() => { setV(u.phone ?? ""); setOpen(true); }}>
        <Icon name="phone" /><span className="grow sb">전화번호</span><span className="t-xs muted num">{u.phone || "미등록"}</span><Icon name="right" size={16} />
      </button>
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          <form className="col g12" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <h2 className="t-lg b">전화번호</h2>
            <div className="input m"><input inputMode="tel" value={v} onChange={(e) => setV(e.target.value)} placeholder="010-1234-5678" aria-label="전화번호" autoFocus /></div>
            <p className="t-xs muted">교사 관리 화면에서 관리자가 볼 수 있습니다.</p>
            <div className="row g8">
              <Button type="button" variant="outline" block onClick={() => setOpen(false)}>취소</Button>
              <Button type="submit" block>저장</Button>
            </div>
          </form>
        </Sheet>
      )}
    </>
  );
}

/** 교사 홈 맨 아래: 목사님·행정팀과 1부·2부 교사(반이 없는 교사 포함)의 사진과 이름, 4열 */
const FOLD_KEY = "ca-faces-folded";
function TeacherFaces() {
  const d = useData();
  // 접은 부는 이 기기에 기억한다
  const [folded, setFolded] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]"); } catch { return []; } });
  const all = d.users
    .filter((u) => u.active)
    .sort((a, b) => Number(b.roles.includes("owner")) - Number(a.roles.includes("owner")) || Number(b.roles.includes("head")) - Number(a.roles.includes("head")) || a.name.localeCompare(b.name, "ko"));
  const teaches = (u: (typeof all)[number]) => (u.roles.includes("teacher") || u.roles.includes("head")) && (u.group === 1 || u.group === 2);
  // 교역자·행정팀(1부·2부 교사가 아닌 계정)은 1부 교사 맨 앞에 둔다
  // 앱 관리용 계정(이름이나 직함에 '관리자'가 들어간 계정)은 교사 목록에서 뺀다
  const appAdmin = (u: { name: string; title?: string }) => /관리자/.test(u.name) || /관리자/.test(u.title ?? "");
  const staff = all.filter((u) => !teaches(u) && !appAdmin(u));
  const groups = ([1, 2] as const)
    .map((g) => ({ key: String(g), title: `${g}부 교사`, list: [...(g === 1 ? staff : []), ...all.filter((u) => teaches(u) && u.group === g)] }))
    .filter((x) => x.list.length);
  if (!groups.length) return null;
  const toggle = (key: string) => setFolded((x) => {
    const next = x.includes(key) ? x.filter((k) => k !== key) : [...x, key];
    localStorage.setItem(FOLD_KEY, JSON.stringify(next));
    return next;
  });
  return (
    <>
      {groups.map(({ key, title, list }) => {
        const canFold = true;
        const shut = canFold && folded.includes(key);
        return (
        <section key={key} className="col g12 faces-sec">
          <div className="row between">
            {canFold ? (
              <button type="button" className="row g6 fold-head" aria-expanded={!shut} onClick={() => toggle(key)}>
                <h2 className="t-base b">{title}</h2>
                <span className={`care-caret${shut ? "" : " open"}`} aria-hidden><Icon name="down" size={16} /></span>
                <span className="t-xs muted">{shut ? "펼치기" : "접기"}</span>
              </button>
            ) : <h2 className="t-base b">{title}</h2>}
            <strong className="c-primary">{list.length}명</strong>
          </div>
          {!shut && <div className="card pad faces">
            {list.map((u) => (
              <div key={u.id} className="face">
                <PhotoAvatar name={u.name} photo={u.photo} phone={u.phone} size={56} always />
                <span className="t-xs sb ellipsis">{u.name}</span>
                {u.title && u.title !== "목사님" && <span className="t-xs muted ellipsis">{u.title}</span>}
              </div>
            ))}
          </div>}
        </section>
        );
      })}
    </>
  );
}

export function MyInfo({ base }: { base: "/t" | "/h" }) {
  const d = useData();
  const u = useMe()!;
  const nav = useNavigate();
  const [sheet, setSheet] = useState<"pw" | null>(null);
  const perm = pushPermission();
  const pushOn = u.pushAllowed && perm === "granted";
  const askPush = async () => {
    const r = await enablePush(u.id);
    setPushAllowed(r.ok);
    toast(r.message, r.ok ? "info" : "error");
  };
  const testPush = async () => {
    const r = await sendTestNotification(`${base}/check`);
    toast(r.message, r.ok ? "info" : "error");
  };
  const curGroup = currentTeacherGroup(u.id);
  const otherGroups = base === "/t" ? teacherGroups(u.id).filter((g) => g !== curGroup) : [];
  const other = base === "/t" && u.roles.includes("head") ? "/h" : base === "/h" ? "/t" : null;
  const hasClass = d.assignments.some((a) => a.userId === u.id);
  return (
    <Phone tabs={base === "/t" ? TEACHER_TABS : HEAD_TABS}>
      <AppBar title="내 정보" />
      <div className="mbody">
        <div className="card pad row g16">
          <UserAvatar user={u} size={64} />
          <div className="col g6">
            <strong className="t-lg b">{u.name}</strong>
            <span className="t-xs muted">아이디 {u.loginId}</span>
            <UserPhotoButtons user={u} />
            <div className="row g6 wrap">
              {base === "/t" ? <ClassPicker /> : <Badge tone="info">{u.group}부 부장교사</Badge>}
              {u.roles.includes("super") && <Badge tone="warning">최고 관리자</Badge>}
              {!u.roles.includes("super") && u.roles.includes("admin") && <Badge tone="warning">일반 관리자</Badge>}
            </div>
          </div>
        </div>
        {isAdmin(u) && (
          <Link to="/admin" className="row g12" style={{ background: "var(--primary)", color: "#fff", borderRadius: 16, padding: 16 }}>
            <span className="icon-btn" style={{ background: "var(--secondary)", color: "#fff", borderRadius: 12 }}><Icon name="shield" /></span>
            <span className="col g2 grow">
              <strong className="sb">관리자 모드로 전환</strong>
              <span className="t-xs" style={{ opacity: 0.8 }}>전체 학생·교사 출결과 계정을 관리합니다</span>
            </span>
            <Icon name="right" />
          </Link>
        )}
        <div className="card list">
          {other && (
            <Link to={other} className="menu-row"><Icon name="refresh" /><span className="grow sb">{other === "/h" ? "부장교사 화면으로 전환" : hasClass ? "담당 반 화면으로 전환" : "교사 홈으로 전환"}</span><Icon name="right" size={16} /></Link>
          )}
          {otherGroups.map((g) => (
            <button key={g} type="button" className="menu-row" onClick={() => { setTeacherGroup(g); toast(`${g}부 담당 반으로 이동했습니다.`); nav("/t", { replace: true }); }}>
              <Icon name="refresh" /><span className="grow sb">{g}부 담당 반으로 이동</span><Icon name="right" size={16} />
            </button>
          ))}
          <MyPhoneRow />
          <InboxMenuRow base={base} />
          <button type="button" className="menu-row" onClick={() => setSheet("pw")}><Icon name="lock" /><span className="grow sb">비밀번호 변경</span><Icon name="right" size={16} /></button>
          <button type="button" className="menu-row" onClick={askPush}><Icon name="bell" /><span className="grow sb">푸시 알림</span><Badge tone={pushOn ? "success" : "neutral"}>{pushOn ? "허용됨" : "미허용"}</Badge></button>
          {pushOn && <button type="button" className="menu-row" onClick={testPush}><Icon name="check" /><span className="grow sb">테스트 알림 받아 보기</span><Icon name="right" size={16} /></button>}
          <button type="button" className="menu-row" onClick={async () => { if (!(await checkAndReload())) toast("최신 버전입니다."); }}><Icon name="info" /><span className="grow sb" style={{ textAlign: "left" }}>앱 버전</span><span className="muted">{BUILD_TIME}</span><span className="sb c-primary t-sm">업데이트 확인</span></button>
        </div>
        <InstallGuide />
        <Note icon="bell">매주 일요일 오후 3시, 출석이 완료되지 않으면 알림을 보내드립니다. 아이폰은 홈 화면에 설치한 앱에서 알림을 허용해야 합니다.</Note>
        <Button variant="danger" size="l" block onClick={() => { logout(); nav("/login", { replace: true }); }}>로그아웃</Button>
      </div>
      {sheet === "pw" && (
        <Sheet onClose={() => setSheet(null)}>
          <h2 className="t-lg b">비밀번호 변경</h2>
          <PasswordForm onDone={() => setSheet(null)} />
        </Sheet>
      )}
    </Phone>
  );
}
