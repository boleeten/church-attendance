import { formatPhone } from "../lib/phone";
import { bibleTagsOf, bibleTitlesOf } from "../lib/bible";
import { classShort as deptClassShort, GRADES, GROUPS, GROUPS_TEXT, gradeName, gradeShortName, parseClassText, parseGrade } from "../config/dept";
import { lastPastorReply, threadText } from "../lib/notes";
import { saveCareLogs, useCareLogIds } from "../lib/careLog";
import { CARE_TEMPLATE_HEAD, careTemplateRows, parseCareCsv, type CareImport } from "../lib/careImport";
import { CareLogSection } from "../ui/CareLog";
import { UserPhotoButtons } from "../ui/UserPhoto";

/** 양육일지 일괄 등록·양식 버튼 표시 여부 (잠시 숨김. 다시 보이려면 true) */
const SHOW_CARE_UPLOAD = false;
import { Children, Fragment, isValidElement, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { currentSunday, todayISO, fmtBirth, parseBirth, fmtDot, fmtMD, fmtRelDay, fmtStamp, fmtTime12 } from "../lib/date";
import { toast } from "../lib/remote";
import { activeStudents, monthBirthdays, newFriendsReady, NEW_FRIEND_WEEKS, classSummary, consecutiveAbsences, download, groupTeachers, homeroomName, parseCSV, pctText, personRate, roster, studentsSummary, teacherDuty, teacherSummary, toCSV, yearSundays, type Summary } from "../lib/stats";
import { audit, deleteStudent, deleteStudents, graduateStudents, statusForClass, longClassId, longGroupOf, longLabel, accountClasses, accountRecords, addClass, assignmentViolations, sameGroupClass, canDeleteAccounts, deleteAccount, deleteClass, canManageAccount, getData, canResetPassword, classCount, classLabel, classShort, moveStudents, resetPassword, sendStudentReminders, setAssignment, setUserActive, setUserPhone, canEditUserPhoto, upsertStudent, upsertUser, useData, useMe } from "../lib/store";
import { attendsClass, type AssignKind, type ClassRoom, type Data, type Gender, type Role, type Student, type StudentStatus, type User } from "../lib/types";
import { Avatar, Badge, Button, Icon, MarkDot, Modal, Note, PhotoAvatar, Progress, Seg } from "../ui";
import { Page, useAdminDate } from "./AdminApp";

// ───────── 공용 조각 ─────────
export function Kpi({ label, value, sub, icon, tone, className }: { label: string; value: ReactNode; sub: string; icon: string; tone?: "success" | "error" | "warm"; className?: string }) {
  return (
    <div className={`kpi ${className ?? ""}`}>
      <div className="row between">
        <span className="muted">{label}</span>
        <span className={`ico ${tone ?? ""}`}><Icon name={icon} size={18} /></span>
      </div>
      <strong>{value}</strong>
      <span className="t-xs muted">{sub}</span>
    </div>
  );
}

export function GroupBar({ title, sum, provisional }: { title: string; sum: Summary; provisional: boolean }) {
  const w = (n: number) => `${sum.total ? (n / sum.total) * 100 : 0}%`;
  return (
    <div className="col g8">
      <div className="row between">
        <strong className="b">{title}</strong>
        <span className="row g6"><span className="muted num">(출석 {sum.p} / {sum.total}명)</span><strong className="sb">출석률 {pctText(sum.rate)}</strong></span>
      </div>
      <div className="stack">
        <i style={{ width: w(sum.p), background: "var(--success)" }} />
        <i style={{ width: w(sum.a), background: "var(--error)" }} />
      </div>
      <div className="legend">
        <span><i style={{ background: "var(--success)" }} />출석 {sum.p}</span>
        <span><i style={{ background: "var(--error)" }} />결석 {sum.a}</span>
        <span><i style={{ background: "var(--track)" }} />미확인 {sum.u}</span>
      </div>
    </div>
  );
}

/** 새친구 상태 학생 (재적 인원에는 넣지 않고 출석현황에서 따로 보여준다). g를 주면 그 부만 */
export const newFriendStudents = (d: Data, g?: 1 | 2) =>
  d.students.filter((s) => s.status === "새친구" && (!g || d.classes.find((c) => c.id === s.classId)?.group === g));

export const groupStudents = (d: Data, g: 1 | 2) => {
  const ids = new Set(d.classes.filter((c) => c.group === g).map((c) => c.id));
  return activeStudents(d).filter((s) => ids.has(s.classId));
};
export const incompleteClasses = (d: Data, date: string, g?: 1 | 2) => d.classes.filter((c) => (!g || c.group === g) && !d.sessions[`${date}|class:${c.id}`]?.completed);
export const classOf = (d: Data, s: Student) => d.classes.find((c) => c.id === s.classId);
/** 필터 선택 상자: 높이 40, 테두리, 오른쪽 꺾쇠(14px) */
/** 필터 선택 상자: 높이 40, 테두리, 오른쪽 꺾쇠(14px). 폭은 선택된 글자에 맞춘다(디자인의 hug). */
type SelOpt = { value: string; text: string };
const optText = (n: ReactNode): string => Children.toArray(n).map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : isValidElement<{ children?: ReactNode }>(c) ? optText(c.props.children) : "")).join("");
/**
 * 필터·폼 선택 상자. 기본 <select> 목록은 모바일에서 화면 전체를 덮고 높이를 정할 수 없어서,
 * 버튼 + 높이 제한(최대 280px)·스크롤 되는 목록으로 직접 그린다. 사용법은 <select> 와 같다(<option> 자식).
 */
function SelectBox({ value, onChange, children, label }: { value: string; onChange: (v: string) => void; children: ReactNode; label: string }) {
  const opts: SelOpt[] = Children.toArray(children).filter(isValidElement).map((c) => {
    const p = (c as ReactElement<{ value?: string | number; children?: ReactNode }>).props;
    const text = optText(p.children);
    return { value: p.value === undefined ? text : String(p.value), text };
  });
  const cur = opts.find((o) => o.value === value) ?? opts[0];
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const place = () => {
    const r = btn.current!.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 180), window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = window.innerHeight - r.bottom - 12;
    const maxHeight = Math.min(280, Math.max(below, r.top - 12));
    setPos(below >= Math.min(200, maxHeight) || below >= r.top ? { top: r.bottom + 4, left, width, maxHeight } : { bottom: window.innerHeight - r.top + 4, left, width, maxHeight });
  };
  useLayoutEffect(() => {
    if (!open) return;
    pop.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
    pop.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const scroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("touchstart", outside);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("touchstart", outside);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  const pick = (v: string) => {
    setOpen(false);
    btn.current?.focus();
    if (v !== value) onChange(v);
  };
  const keys = (e: React.KeyboardEvent) => {
    const items = [...(pop.current?.querySelectorAll<HTMLElement>("[role=option]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setOpen(false); btn.current?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(items.length - 1, i + 1)]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[Math.max(0, i - 1)]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); items[items.length - 1]?.focus(); }
  };
  return (
    <>
      <button ref={btn} type="button" className="selbox" aria-haspopup="listbox" aria-expanded={open} aria-label={cur?.text.startsWith(label) ? cur.text : `${label}: ${cur?.text ?? ""}`}
        onClick={() => { if (!open) place(); setOpen(!open); }}
        onKeyDown={(e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !open) { e.preventDefault(); place(); setOpen(true); } }}>
        <span className="selbox-text">{cur?.text}</span>
        <Icon name="down" size={14} />
      </button>
      {open && createPortal(
        <div ref={pop} className="sel-pop" role="listbox" aria-label={label} style={pos} onKeyDown={keys}>
          {opts.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} className={o.value === value ? "on" : ""} onClick={() => pick(o.value)}>
              {o.text}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
export { SelectBox };

// ───────── A01 통합 대시보드 ─────────
/** 대시보드: 이번 달 생일 (등록·장결자 학생) */
function BirthdayPanel() {
  const d = useData();
  const today = todayISO();
  const m = +today.slice(5, 7);
  const list = monthBirthdays(d.students.filter((s) => attendsClass(s.status) || s.status === "장결자"), m, today);
  const [detail, setDetail] = useState<Student | null>(null);
  return (
    <section className="panel">
      <div className="row between">
        <h2>이번 달 생일 <span className="muted sb t-base">{m}월 · {list.length}명</span></h2>
        <Link to="/admin/students?birth=this" className="btn outline s">학생 관리에서 보기</Link>
      </div>
      {list.length === 0 ? (
        <p className="muted">이번 달 생일인 학생이 없습니다.</p>
      ) : (
        <div className="bday-wrap"><div className="bday-grid">
          {list.map(({ s, day, isToday }) => {
            const c = classOf(d, s);
            return (
              <button key={s.id} type="button" className={`bday-item ${isToday ? "today" : ""}`} onClick={() => setDetail(s)}>
                <span className="bday-day num">{m}.{day}</span>
                <PhotoAvatar name={s.name} photo={s.photo} size={32} />
                <span className="col g2 grow" style={{ minWidth: 0, textAlign: "left" }}>
                  <strong className="sb ellipsis">{s.name}</strong>
                  <span className="t-xs muted ellipsis">{c ? classLabel(c) : "반 미배정"}</span>
                </span>
                {isToday && <Badge tone="error">오늘</Badge>}
              </button>
            );
          })}
        </div></div>
      )}
      {detail && <StudentDetailModal student={detail} onClose={() => setDetail(null)} />}
    </section>
  );
}

/** 새친구반에서 3주 연속 출석한 학생이 있으면 반 배정 안내 */
function NewFriendAlert() {
  const d = useData();
  const ready = newFriendsReady(d);
  if (!ready.length) return null;
  return (
    <div className="nf-alert">
      <Icon name="users" size={20} />
      <div className="col g4 grow">
        <strong className="sb">새친구반 반 배정 대상 {ready.length}명</strong>
        <span className="t-sm">{ready.map(({ s }) => `${s.name}(${classOf(d, s)?.group}부)`).join(", ")} — {NEW_FRIEND_WEEKS}주 연속 출석했습니다. 학년 반으로 배정해 주세요.</span>
      </div>
      <Link to="/admin/students?ready=1" className="btn primary m">반 배정하기</Link>
    </div>
  );
}

export function Dashboard() {
  const d = useData();
  const { date } = useAdminDate();
  const students = activeStudents(d);
  const newFriendCount = d.students.filter((s) => s.status === "새친구").length;
  const staff = d.users.filter((u) => u.roles.includes("teacher") && u.group !== null);
  const pending = incompleteClasses(d, date);
  const dates = yearSundays(d).filter((x) => x <= date).slice(-6);
  const logs = d.notifLogs.filter((l) => l.at.slice(0, 10) >= date);
  const noPush = staff.filter((u) => !u.pushAllowed && u.active);
  return (
    <Page title="통합 대시보드" sub={`${d.settings.year}학년도 · ${fmtDot(date)} 주일 기준`}>
      <NewFriendAlert />
      <div className="grid cols-2">
        <Kpi label="전체 학생" value={`${students.length}명`} sub={`${GROUPS.map((x) => `${x}부 ${groupStudents(d, x).length}명`).join(" · ")} (등록 기준)${newFriendCount ? ` · 새친구 ${newFriendCount}명 별도` : ""}`} icon="users" />
        <Kpi label="전체 교사" value={`${staff.length}명`} sub={GROUPS.map((x) => `${x}부 ${staff.filter((u) => u.group === x).length}명`).join(" · ")} icon="badge" />
      </div>
      <div className="grid cols-2">
        <section className="panel">
          <div className="row between"><h2>학생 출석현황</h2><Badge tone="success">실시간</Badge></div>
          {GROUPS.map((g) => (
            <Fragment key={g}>
              <GroupBar title={`${g}부`} sum={studentsSummary(d, date, groupStudents(d, g))} provisional={false} />
              {newFriendStudents(d, g).length > 0 && <GroupBar title={`${g}부 새친구`} sum={studentsSummary(d, date, newFriendStudents(d, g))} provisional={false} />}
            </Fragment>
          ))}
        </section>
        <section className="panel">
          <div className="row between"><h2>교사 출석현황</h2><Badge tone="success">실시간</Badge></div>
          {GROUPS.map((g) => <GroupBar key={g} title={`${g}부`} sum={teacherSummary(d, date, g)} provisional={false} />)}
        </section>
      </div>
      <div className="grid split">
        <section className="panel">
          <div className="row between">
            <h2>학생 출석 미완료 반</h2>
            <Button variant="secondary" size="s" disabled={!pending.length} onClick={() => toast(`${sendStudentReminders(date)}명의 담임 교사에게 알림을 보냈습니다.`)}>전체 알림 재발송</Button>
          </div>
          <div className="tablewrap">
            <table className="tbl">
              <thead><tr><th>반</th><th>담임</th><th>미확인</th><th>마지막 입력</th><th /></tr></thead>
              <tbody>
                {pending.map((c) => {
                  const s = d.sessions[`${date}|class:${c.id}`];
                  return (
                    <tr key={c.id}>
                      <td className="sb">{classLabel(c)}</td>
                      <td>{homeroomName(d, c.id)}</td>
                      <td className="c-error sb">{classSummary(d, date, c.id).u}명</td>
                      <td className="muted">{s ? `임시저장 ${fmtRelDay(s.savedAt)}` : "입력 없음"}</td>
                      <td><Button variant="outline" size="s" onClick={() => toast(sendStudentReminders(date, c.id) ? `${classLabel(c)} 담임에게 알림을 보냈습니다.` : "배정된 담임 교사가 없습니다.")}>알림 보내기</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!pending.length && <p className="empty">모든 반이 출석을 완료했습니다.</p>}
          </div>
        </section>
        <BirthdayPanel />
      </div>
      <div className="grid split">
        <section className="panel">
          <h2>최근 학생 출석률</h2>
          <div className="chart">
            {dates.map((dt) => {
              const r = studentsSummary(d, dt, students).rate ?? 0;
              return (
                <div key={dt}>
                  <strong className="t-xs sb">{r}%</strong>
                  <span className={`barv ${dt === date ? "cur" : ""}`} style={{ height: `${Math.max(4, r * 0.75)}%` }} />
                  <span className="t-xs muted">{fmtMD(dt)}</span>
                </div>
              );
            })}
          </div>
        </section>
        <section className="panel">
          <div className="row between"><h2>알림 발송 현황</h2><Link to="/admin/notify" className="btn outline s">설정</Link></div>
          <div className="row between"><span className="muted">자동 알림</span><strong className="sb">매주 일요일 {fmtTime12(d.settings.studentNotifyTime)}</strong></div>
          <div className="row between"><span className="muted">이 주일 발송</span><strong className="sb">{logs.filter((l) => l.result === "성공").length}건 성공 · {logs.filter((l) => l.result !== "성공").length}건 실패</strong></div>
          <Note>알림 권한 미설정 교사 {noPush.length}명 — 앱 안의 알림 목록(종 아이콘)으로 안내됩니다.</Note>
        </section>
      </div>
    </Page>
  );
}

// ───────── A02 학생 목록 및 관리 ─────────
const STATUSES: StudentStatus[] = ["등록", "새친구", "장결자", "교회이동", "졸업", "진급예정"];
const statusTone = (s: StudentStatus) => (s === "등록" ? "success" : s === "새친구" ? "fresh" : s === "장결자" ? "warning" : "neutral");

function StudentForm({ student, onClose }: { student: Student | null; onClose: () => void }) {
  const d = useData();
  const [f, setF] = useState<Omit<Student, "id">>(student ?? { name: "", classId: d.classes[0]?.id ?? "", gender: null, status: "등록", phone: "", guardianPhone: "", guardianRel: "모" });
  const [err, setErr] = useState("");
  const set = (k: keyof typeof f, v: string | null) => setF({ ...f, [k]: v });
  // 상태를 '새친구'로 고르면 고른 반과 같은 부의 새친구반으로 자동 배정. 다른 상태로 되돌리면 원래 고른 반으로
  const beforeNew = useRef<string | null>(null);
  const pickClass = (v: string) => { beforeNew.current = null; set("classId", v); };
  const pickStatus = (status: StudentStatus) => {
    const c = d.classes.find((x) => x.id === f.classId);
    let classId = f.classId;
    if (status === "새친구" && c?.grade !== 0) {
      const nf = d.classes.find((x) => x.grade === 0 && x.group === (c?.group ?? GROUPS[0]));
      if (nf) { beforeNew.current = classId; classId = nf.id; }
    } else if (status !== "새친구" && beforeNew.current !== null) {
      classId = beforeNew.current;
      beforeNew.current = null;
    }
    setF({ ...f, status, classId });
  };
  const newClass = d.classes.find((x) => x.id === f.classId && x.grade === 0);
  const save = () => {
    if (!f.name.trim()) return setErr("이름을 입력해 주세요.");
    const c = d.classes.find((x) => x.id === f.classId);
    if (!c && f.status === "장결자") return setErr("장결자는 복귀할 반을 선택해 주세요.");
    if (f.status === "진급예정" && c && c.grade !== GRADES[0]) return setErr(`진급예정 학생의 반은 ${gradeName(GRADES[0])} 반만 고를 수 있습니다. 아직 모르면 '반 미배정'으로 두세요.`);
    upsertStudent({ ...f, name: f.name.trim(), id: student?.id });
    toast(student ? "학생 정보를 수정했습니다." : "학생을 등록했습니다.");
    onClose();
  };
  const inp = (label: string, k: "name" | "phone" | "guardianPhone" | "guardianRel", ph: string) => {
    const tel = k === "phone" || k === "guardianPhone";
    return <div className="field"><label>{label}</label><div className="input m"><input value={f[k]} placeholder={ph} type={tel ? "tel" : "text"} inputMode={tel ? "numeric" : undefined} onChange={(e) => set(k, tel ? formatPhone(e.target.value) : e.target.value)} aria-label={label} /></div></div>;
  };
  return (
    <Modal title={student ? "학생 정보 수정" : "학생 등록"} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>취소</Button><Button onClick={save}>저장</Button></>}>
      <div className="grid cols-2" style={{ gap: 12 }}>
        {inp("이름", "name", "학생 이름")}
        <div className="field"><label>성별</label>
          <div className="row g8" role="radiogroup" aria-label="성별">
            {(["남", "여"] as Gender[]).map((g) => (
              <button key={g} type="button" role="radio" aria-checked={f.gender === g} className={`chip ${f.gender === g ? "on" : ""}`} style={{ minWidth: 64 }} onClick={() => set("gender", f.gender === g ? null : g)}>{g}</button>
            ))}
          </div>
        </div>
        <div className="field"><label>생년월일</label><div className="input m"><input type="date" value={f.birthDate ?? ""} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set("birthDate", e.target.value || null)} aria-label="생년월일" /></div></div>
        <div className="field"><label>{f.status === "장결자" && !newClass ? "원래 반 (복귀할 반)" : f.status === "진급예정" ? `${d.settings.year + 1}학년도에 들어갈 반` : "반"}</label>
          <SelectBox label="반" value={f.classId} onChange={pickClass}>
            <option value="">반 미배정</option>
            {d.classes.filter((c) => f.status !== "진급예정" || c.grade === GRADES[0]).map((c) => <option key={c.id} value={c.id}>{classLabel(c)} (현재 {classCount(c.id)}명)</option>)}
          </SelectBox>
        </div>
        <div className="field"><label>상태</label>
          <SelectBox label="상태" value={statusForClass(f.classId, f.status)} onChange={(v) => pickStatus(v as StudentStatus)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</SelectBox>
          {newClass && f.status === "장결자" ? <span className="t-xs muted">상태는 '장결자'로 두고 {classLabel(newClass)} 명단·출석부에 넣습니다</span> : newClass ? <span className="t-xs muted">{f.status === "새친구" ? `${classLabel(newClass)}으로 ${student ? "저장" : "등록"}됩니다. 다른 부 학생이면 반에서 바꿔 주세요` : "새친구반 학생은 '새친구' 상태가 됩니다"}</span> : f.status === "새친구" ? <span className="t-xs muted">새친구반이 아니면 '등록' 상태가 됩니다</span> : f.status === "진급예정" ? <span className="t-xs muted">{d.settings.year + 1}학년도 전환 때까지 출석부·통계·교사 화면에 나오지 않습니다. 반은 나중에 정해도 됩니다</span> : null}
        </div>
        {inp("학생 연락처", "phone", "010-0000-0000")}
        {inp("보호자 연락처", "guardianPhone", "010-0000-0000")}
        {inp("보호자 관계", "guardianRel", "모 / 부 / 조모 등")}
      </div>
      {err && <p className="c-error t-xs sb" role="alert">{err}</p>}
    </Modal>
  );
}

function CareResultModal({ r, onClose }: { r: CareImport; onClose: () => void }) {
  const list = (title: string, items: string[], tone: string) =>
    items.length > 0 && (
      <div className="col g6">
        <strong className={`sb ${tone}`}>{title} {items.length}줄</strong>
        <p className="t-sm" style={{ lineHeight: 1.6 }}>{items.join(", ")}</p>
      </div>
    );
  return (
    <Modal title="양육일지 일괄 등록 결과" onClose={onClose} footer={<Button onClick={onClose}>확인</Button>}>
      <strong className="t-lg b">{r.logs.length}명 등록</strong>
      {r.logs.length > 0 && <p className="t-sm muted">이미 양육일지가 있던 학생은 새 내용으로 바뀌었습니다.</p>}
      {list("학생을 찾지 못함", r.notFound, "c-error")}
      {list("같은 이름이 여럿이라 등록하지 않음 (그룹·학년·반을 적어 주세요)", r.ambiguous, "c-warning")}
      {list("6학년이라 건너뜀", r.skipped6, "muted")}
      {r.missingHead.length > 0 && <Note>파일에 없는 칸: {r.missingHead.join(", ")} — 이 항목은 비어 있는 채로 등록됩니다.</Note>}
    </Modal>
  );
}

export function StudentDetailModal({ student, onClose }: { student: Student; onClose: () => void }) {
  const d = useData();
  const dates = yearSundays(d);
  const c = classOf(d, student);
  const year = personRate(d.studentMarks, student.id, dates);
  const streak = consecutiveAbsences(d.studentMarks, student.id, dates);
  const notes = d.notes.filter((n) => n.studentId === student.id);
  return (
    <Modal title="학생 상세" onClose={onClose} wide>
      <div className="row g16">
        <PhotoAvatar name={student.name} photo={student.photo} size={64} />
        <div className="col g6 grow">
          <strong className="t-lg b">{student.name}</strong>
          <div className="row g6 wrap">
            {student.gender && <Badge>{student.gender}</Badge>}
            <Badge tone="info">{c ? classLabel(c) : "미배정"}</Badge>
            <Badge tone={statusTone(student.status)}>{student.status}</Badge>
            {bibleTitlesOf(d, student.id).map((t) => <Badge key={t} tone="fresh">{t} 신청</Badge>)}
            {streak.count >= 2 && <Badge tone="error">{streak.count}주 연속 결석</Badge>}
          </div>
        </div>
        <div className="col" style={{ textAlign: "right" }}>
          <span className="t-xs muted">{d.settings.year}년 출석률</span>
          <strong className="t-2xl b">{pctText(year.rate)}</strong>
          <span className="t-xs muted">{year.p} / {year.total}주</span>
        </div>
      </div>
      <div className="grid cols-4" style={{ gap: 12 }}>
        <div className="col g4"><span className="t-xs muted">생년월일</span><strong className="sb num">{fmtBirth(student.birthDate) || "-"}</strong></div>
        <div className="col g4"><span className="t-xs muted">담임교사</span><strong className="sb">{c ? homeroomName(d, c.id) : "-"}</strong></div>
        <div className="col g4"><span className="t-xs muted">학생 연락처</span><strong className="sb num">{student.phone || "-"}</strong></div>
        <div className="col g4"><span className="t-xs muted">보호자 ({student.guardianRel})</span><strong className="sb num">{student.guardianPhone || "-"}</strong></div>
      </div>
      <div className="row g12 wrap">
        {dates.slice(-10).map((dt) => (
          <div key={dt} className="col center g6"><span className="t-xs muted">{fmtMD(dt)}</span><MarkDot mark={d.studentMarks[`${dt}|${student.id}`]} /></div>
        ))}
      </div>
      <CareLogSection studentId={student.id} />
      <h3 className="t-base b">심방노트 {notes.length}건</h3>
      {notes.length === 0 && <p className="muted">작성된 심방노트가 없습니다.</p>}
      {notes.map((n) => (
        <div key={n.id} className="card pad col g6">
          <div className="row g8">{n.reason && <Badge tone="error">{n.reason}</Badge>}<span className="t-xs muted">{fmtDot(n.date)}</span></div>
          <p style={{ lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{n.content || "(내용 없음)"}</p>
          <span className="t-xs muted">{d.users.find((u) => u.id === n.authorId)?.name ?? "-"} · {fmtStamp(n.createdAt)}</span>
        </div>
      ))}
    </Modal>
  );
}


export function Students() {
  const d = useData();
  const { date } = useAdminDate();
  const [params] = useSearchParams();
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [grade, setGrade] = useState(params.get("grade") ?? "");
  const [classId, setClassId] = useState(params.get("class") ?? "");
  // 기본은 '등록'. 장결자반 바로가기는 '장결자', 새친구반 바로가기는 '새친구', 주소에 status를 주면 그 값(빈 값이면 졸업 제외 전체)
  const fromNewFriend = d.classes.find((c) => c.id === params.get("class"))?.grade === 0;
  const defaultStatus = params.get("status") ?? (longGroupOf(params.get("class") ?? "") ? "장결자" : params.get("ready") === "1" || fromNewFriend ? "새친구" : "등록");
  const [status, setStatus] = useState(defaultStatus);
  const [mark, setMark] = useState("");
  const [streakOnly, setStreakOnly] = useState(false);
  // 양육일지: "" 전체, "y" 있음, "n" 없음
  const [care, setCare] = useState("");
  const careIds = useCareLogIds();
  const careRef = useRef<HTMLInputElement>(null);
  const [careResult, setCareResult] = useState<CareImport | null>(null);
  // 생일: "" 전체, "this" 이번 달, "1"~"12" 그 달
  const [birth, setBirth] = useState(params.get("birth") ?? "");
  // 새친구반 반 배정 대상만 (대시보드 안내에서 들어올 때)
  const [readyOnly, setReadyOnly] = useState(params.get("ready") === "1");
  const readyIds = useMemo(() => new Set(newFriendsReady(d).map(({ s }) => s.id)), [d]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<Student | null | "new">(null);
  const [detail, setDetail] = useState<Student | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveTo, setMoveTo] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const dates = useMemo(() => yearSundays(d), [d]);
  const me = useMe();
  const canDeleteStudent = !!me && (me.roles.includes("admin") || me.roles.includes("super"));
  const removeStudent = async (s: Student) => {
    const marks = Object.keys(d.studentMarks).filter((k) => k.endsWith(`|${s.id}`)).length;
    const notes = d.notes.filter((n) => n.studentId === s.id).length;
    const extra = marks || notes ? `\n출석 기록 ${marks}건, 심방노트 ${notes}건도 함께 지워집니다.` : "";
    if (!window.confirm(`${s.name} 학생을 삭제할까요?${extra}\n삭제하면 되돌릴 수 없습니다.\n(기록을 남기려면 삭제 대신 상태를 '교회이동'으로 바꿔 주세요.)`)) return;
    const err = await deleteStudent(s.id);
    if (err) return toast(err, "error");
    setSel((prev) => { const n = new Set(prev); n.delete(s.id); return n; });
    toast(`${s.name} 학생을 삭제했습니다.`);
  };
  const removeSelected = async () => {
    const ids = [...sel];
    const marks = Object.keys(d.studentMarks).filter((k) => sel.has(k.slice(k.indexOf("|") + 1))).length;
    const notes = d.notes.filter((n) => sel.has(n.studentId)).length;
    const extra = marks || notes ? `\n출석 기록 ${marks}건, 심방노트 ${notes}건도 함께 지워집니다.` : "";
    if (!window.confirm(`선택한 학생 ${ids.length}명을 삭제할까요?${extra}\n삭제하면 되돌릴 수 없습니다.`)) return;
    const err = await deleteStudents(ids);
    if (err) return toast(err, "error");
    setSel(new Set());
    toast(`${ids.length}명을 삭제했습니다.`);
  };

  // 같은 이름·같은 생년월일 학생이 여러 명이면 양육일지가 있는 학생을 먼저, 그다음 기록이 많은(같으면 먼저 등록된) 한 명만 남긴다
  const dupExtra = useMemo(() => {
    const score = (id: string) => Object.keys(d.studentMarks).filter((k) => k.endsWith(`|${id}`)).length + d.notes.filter((n) => n.studentId === id).length * 10 + (careIds.has(id) ? 100000 : 0);
    const byKey = new Map<string, Student[]>();
    d.students.filter((x) => x.status !== "졸업").forEach((x) => { const k = `${x.name.trim()}|${x.birthDate ?? ""}`; byKey.set(k, [...(byKey.get(k) ?? []), x]); });
    const extra: { s: Student; score: number }[] = [];
    byKey.forEach((list) => {
      if (list.length < 2) return;
      const ranked = list.map((x, i) => ({ s: x, i, score: score(x.id) })).sort((p, q) => q.score - p.score || p.i - q.i);
      ranked.slice(1).forEach((r) => extra.push({ s: r.s, score: r.score }));
    });
    return extra;
  }, [d, careIds]);
  const removeDuplicates = async () => {
    const withRec = dupExtra.filter((x) => x.score > 0).length;
    const withCare = dupExtra.filter((x) => careIds.has(x.s.id)).length;
    const names = [...new Set(dupExtra.map((x) => x.s.name))];
    if (!window.confirm(`이름·생년월일이 같은 학생이 겹쳐 있습니다: ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` 외 ${names.length - 5}명` : ""}\n\n학생마다 양육일지가 있는 학생, 그다음 출석 기록이 가장 많은(같으면 먼저 등록된) 한 명만 남기고, 겹친 ${dupExtra.length}명을 삭제합니다.${withRec ? `\n그중 ${withRec}명에게는 출석 기록이나 심방노트가 있어 함께 지워집니다.` : "\n지워지는 학생에게는 출석 기록이 없습니다."}\n${withCare ? `\n주의: 같은 학생에게 양육일지가 두 개 이상 있어, 그중 ${withCare}개는 함께 지워집니다.` : ""}\n삭제하면 되돌릴 수 없습니다.`)) return;
    const err = await deleteStudents(dupExtra.map((x) => x.s.id));
    if (err) return toast(err, "error");
    setSel(new Set());
    toast(`겹친 학생 ${dupExtra.length}명을 정리했습니다.`);
  };

  const rows = useMemo(() => {
    const term = q.trim().replace(/-/g, "");
    return d.students
      .map((s) => ({ s, c: classOf(d, s), teacher: homeroomName(d, s.classId) }))
      .filter(({ s, c, teacher }) => {
        if (term && !(s.name.includes(term) || s.phone.replace(/-/g, "").includes(term) || s.guardianPhone.replace(/-/g, "").includes(term) || teacher.includes(term))) return false;
        if (group && String(c?.group) !== group) return false;
        if (grade && String(c?.grade) !== grade) return false;
        const lg = longGroupOf(classId);
        const lnf = s.status === "장결자" && c?.grade === 0;
        if (lg && (s.status !== "장결자" || lnf || c?.group !== lg)) return false;
        if (classId === "none" ? !!c : classId && !lg && (s.classId !== classId || (s.status === "장결자" && !lnf))) return false;
        if (status ? s.status !== status : s.status === "졸업" || s.status === "진급예정") return false; // 졸업생·진급예정은 상태 필터에서 골랐을 때만 보인다
        const m = d.studentMarks[`${date}|${s.id}`];
        if (mark && (mark === "U" ? !!m : m !== mark)) return false;
        if (streakOnly && consecutiveAbsences(d.studentMarks, s.id, dates).count < 2) return false;
        if (readyOnly && !readyIds.has(s.id)) return false;
        if (care && careIds.has(s.id) !== (care === "y")) return false;
        if (birth && s.birthDate?.slice(5, 7) !== String(birth === "this" ? +todayISO().slice(5, 7) : +birth).padStart(2, "0")) return false;
        return true;
      })
      .sort((a, b) => (birth ? (a.s.birthDate ?? "").slice(8).localeCompare((b.s.birthDate ?? "").slice(8)) : 0) || (a.c && b.c ? d.classes.indexOf(a.c) - d.classes.indexOf(b.c) : 0) || a.s.name.localeCompare(b.s.name, "ko"));
  }, [d, q, group, grade, classId, status, mark, streakOnly, birth, readyOnly, readyIds, date, dates, care, careIds]);

  const view = rows;
  const reset = () => { setQ(""); setGroup(""); setGrade(""); setClassId(""); setStatus("등록"); setMark(""); setStreakOnly(false); setBirth(""); setReadyOnly(false); setCare(""); };
  const upd = (f: (v: string) => void) => (v: string) => f(v);
  /** 반 필터: 새친구반을 고르면 상태를 '새친구'로, 새친구반에서 다른 반으로 바꾸면 '등록'으로 맞춘다 */
  const pickClass = (v: string) => {
    const nf = d.classes.find((c) => c.id === v)?.grade === 0;
    if (nf && status !== "새친구" && status !== "") setStatus("새친구");
    else if (!nf && status === "새친구" && !longGroupOf(v)) setStatus("등록");
    setClassId(v);
  };
  const toggle = (id: string) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); };

  const fmtAt = (iso?: string | null) => (iso ? iso.slice(0, 10) : "");
  /** 선택한 학생의 명부 + 지금까지의 심방노트 전체 (졸업 전 보관용). 노트 1건이 1줄, 노트가 없으면 학생 1줄 */
  const exportWithNotes = () => {
    // 일반 관리자는 심방 답변을 볼 수 없다 (답변 칸은 비워 둔다)
    const canSeeReply = !!me?.roles.includes("super");
    const picked = d.students.filter((s) => sel.has(s.id)).map((s) => ({ s, c: classOf(d, s) })).sort((a, b) => (a.c && b.c ? d.classes.indexOf(a.c) - d.classes.indexOf(b.c) : 0) || a.s.name.localeCompare(b.s.name, "ko"));
    const uname = (id?: string | null) => d.users.find((u) => u.id === id)?.name ?? "";
    const lines = picked.flatMap(({ s, c }) => {
      const info = [s.name, s.gender ?? "", fmtBirth(s.birthDate), c ? `${c.group}부` : "", c ? c.grade || "새친구반" : "", c && c.grade ? c.no : "", homeroomName(d, s.classId), s.phone, s.guardianPhone, s.guardianRel, s.status, pctText(personRate(d.studentMarks, s.id, dates).rate)];
      const notes = d.notes.filter((n) => n.studentId === s.id).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
      return notes.length ? notes.map((n) => [...info, notes.length, n.date, n.reason ?? "", n.content, uname(n.authorId), canSeeReply ? threadText(d, n) : "", (() => { const r = canSeeReply ? lastPastorReply(d, n) : undefined; return r ? uname(r.authorId) : ""; })(), (() => { const r = canSeeReply ? lastPastorReply(d, n) : undefined; return r ? fmtAt(r.createdAt) : ""; })()]) : [[...info, 0, "", "", "", "", "", "", ""]];
    });
    download(`학생_심방노트_${date}.csv`, toCSV([["이름", "성별", "생년월일", "그룹", "학년", "반", "담임교사", "학생 연락처", "보호자 연락처", "보호자 관계", "상태", "출석률", "심방노트 수", "심방 주일", "결석 사유", "심방노트 내용", "작성 교사", "심방 답변·답글 (대화 순서대로)", "마지막 답변자", "마지막 답변일"], ...lines]));
    toast(`${picked.length}명의 명부와 심방노트를 내려받았습니다.`);
  };
  const graduate = async () => {
    const picked = d.students.filter((s) => sel.has(s.id));
    if (!window.confirm(`선택한 ${picked.length}명을 졸업 처리할까요?\n\n· 학생 관리 목록, 출석부, 통계에서 보이지 않게 됩니다.\n· 출석 기록과 심방노트는 지워지지 않습니다.\n· 상태 필터에서 '졸업'을 고르면 다시 볼 수 있습니다.\n\n먼저 '선택 학생 Excel (심방노트 포함)'으로 내려받아 두셨나요?`)) return;
    const err = await graduateStudents([...sel]);
    if (err) return toast(err, "error");
    toast(`${picked.length}명을 졸업 처리했습니다.`);
    setSel(new Set());
  };
  const allSelected = rows.length > 0 && rows.every(({ s }) => sel.has(s.id));
  const toggleAll = () => setSel(allSelected ? new Set() : new Set(rows.map(({ s }) => s.id)));

  const exportCsv = () =>
    download(`학생명부_${date}.csv`, toCSV([["이름", "성별", "생년월일", "그룹", "학년", "반", "담임교사", "학생 연락처", "보호자 연락처", "보호자 관계", "상태", "출석률"], ...rows.map(({ s, c, teacher }) => [s.name, s.gender ?? "", fmtBirth(s.birthDate), c ? `${c.group}부` : "", c ? (c.grade ? gradeShortName(c.grade) : "새친구반") : "", c && c.grade ? c.no : "", teacher, s.phone, s.guardianPhone, s.guardianRel, s.status, pctText(personRate(d.studentMarks, s.id, dates).rate)])]));

  /** 양육일지 CSV: 찾은 학생만 저장하고, 못 찾은 줄은 결과 창에 보여 준다 */
  const importCare = async (file: File) => {
    const all = parseCSV((await file.text()).replace(/^\uFEFF/, ""));
    const r = parseCareCsv(getData(), all, me?.id ?? "");
    if (r.missingHead.includes("이름")) return toast("첫 줄에 '이름' 칸이 없습니다. '양육일지 양식'으로 받은 파일에 적어 주세요.", "error");
    if (r.logs.length) {
      const err = await saveCareLogs(r.logs);
      if (err) return toast(`양육일지를 저장하지 못했습니다. ${err}`, "error");
      audit("양육일지 등록", `${r.logs.length}명`, "", file.name);
    }
    setCareResult(r);
  };
  const importCsv = async (file: File) => {
    const all = parseCSV(await file.text());
    // 첫 줄 제목으로 칸을 찾는다. 성별·생년월일 칸이 없는 예전 양식도 받는다
    const head = (all[0] ?? []).map((h) => h.replace(/\s/g, ""));
    const col = (re: RegExp, fallback: number) => { const i = head.findIndex((h) => re.test(h)); return i >= 0 ? i : fallback; };
    const hasGender = head.some((h) => /성별/.test(h));
    const hasBirth = head.some((h) => /생년월일|생일/.test(h));
    const base = 1 + (hasGender ? 1 : 0) + (hasBirth ? 1 : 0);
    const idx = { name: col(/^이름/, 0), sex: hasGender ? col(/성별/, 1) : -1, birth: hasBirth ? col(/생년월일|생일/, 2) : -1, g: col(/그룹|부$/, base), gr: col(/학년/, base + 1), no: col(/^반$/, base + 2), phone: col(/학생연락처/, base + 3), guardian: col(/보호자연락처/, base + 4), rel: col(/보호자관계/, base + 5), st: col(/^상태$/, -1) };
    const lines = all.slice(1).map((r) => { const at = (i: number) => (i >= 0 ? r[i] ?? "" : ""); return [at(idx.name), at(idx.sex), at(idx.g), at(idx.gr), at(idx.no), at(idx.phone), at(idx.guardian), at(idx.rel), at(idx.birth), at(idx.st)]; });
    // 이름만 있으면 등록한다. 그룹·학년·반이 비었거나 맞는 반이 없으면 '반 미배정'으로 등록
    let ok = 0;
    const unassigned: string[] = [];
    let pre = 0;
    let updated = 0;
    const dup: string[] = [];
    const clean = (v?: string) => (v ?? "").trim();
    for (const [rawName, sex, g, gr, no, phone, guardian, rel, birth, st] of lines) {
      const name = clean(rawName);
      if (!name) continue;
      const gender: Gender | null = /^\s*(남|남자|M)\s*$/i.test(sex ?? "") ? "남" : /^\s*(여|여자|F)\s*$/i.test(sex ?? "") ? "여" : null;
      const num = (v?: string) => clean(v).replace(/[^0-9]/g, "");
      // 학년이나 반 칸에 '새친구'라고 적으면 그 부의 새친구반
      // 상태 칸이 '새친구'여도 마찬가지
      const nf = /새친구/.test(`${gr ?? ""}${no ?? ""}${st ?? ""}`);
      // 상태 칸: 비우면 '등록'. '진급예정'(또는 '예정')이면 다음 학년도 첫 학년 반에 미리 넣는다
      const stText = clean(st).replace(/\s/g, "");
      const isPre = /예정/.test(stText);
      const status: StudentStatus = isPre ? "진급예정" : STATUSES.find((x) => x === stText) ?? "등록";
      // 진급예정은 지금 학년(첫 학년 바로 아래)을 적어도 첫 학년 반으로 본다
      const want = isPre && (parseGrade(gr) === GRADES[0] - 1 || !clean(gr)) ? GRADES[0] : parseGrade(gr);
      const c = isPre ? d.classes.find((x) => String(x.group) === num(g) && x.grade === GRADES[0] && x.grade === want && String(x.no) === num(no))
        : nf ? d.classes.find((x) => x.grade === 0 && String(x.group) === num(g)) : d.classes.find((x) => String(x.group) === num(g) && x.grade === want && String(x.no) === num(no));
      if (!c && !isPre) unassigned.push(name); // 진급예정은 반을 나중에 정해도 된다
      if (isPre) pre++;
      // 이미 있는 학생이면 새로 만들지 않고 덮어쓴다: 이름이 같고, 생년월일·보호자 연락처가 적혀 있으면 그것까지 같은 학생 한 명
      const bd = parseBirth(birth);
      const gp = clean(guardian).replace(/[^0-9]/g, "");
      // 같은 이름이 한 명이면 그 학생(생년월일·연락처가 달라도 덮어씀). 여러 명이면 생년월일·보호자 연락처로 고르고, 그래도 못 고르면 새로 추가
      const named = d.students.filter((x) => x.status !== "졸업" && x.name.trim() === name);
      const same = named.length > 1 ? named.filter((x) => (!bd || x.birthDate === bd) && (!gp || x.guardianPhone.replace(/[^0-9]/g, "") === gp)) : named;
      const cur = same.length === 1 && (named.length === 1 || bd || gp) ? same[0] : undefined;
      const keep = <T,>(v: T | "" | null, old: T | undefined) => (v === "" || v === null ? old ?? v : v);
      if (cur) {
        upsertStudent({ ...cur, gender: keep(gender, cur.gender) as Gender | null, birthDate: keep(bd, cur.birthDate) as string, classId: c ? c.id : cur.classId, status: clean(st) || isPre || nf ? status : cur.status, phone: keep(clean(phone), cur.phone) as string, guardianPhone: keep(clean(guardian), cur.guardianPhone) as string, guardianRel: keep(clean(rel), cur.guardianRel) as string });
        updated++;
      } else {
        if (named.length > 1) dup.push(name);
        upsertStudent({ name, gender, birthDate: bd, classId: c ? c.id : "", status, phone: clean(phone), guardianPhone: clean(guardian), guardianRel: clean(rel) });
      }
      ok++;
    }
    if (!ok) return toast("등록할 학생이 없습니다. 첫 칸에 학생 이름이 있는지 확인해 주세요.", "error");
    toast(`${ok - updated}명 새로 등록 · ${updated}명 기존 정보 덮어씀${dup.length ? ` · 같은 이름이 여러 명이라 새로 추가: ${dup.slice(0, 3).join(", ")}${dup.length > 3 ? " 등" : ""}` : ""}${pre ? ` (진급예정 ${pre}명)` : ""}${unassigned.length ? ` · 그중 ${unassigned.length}명은 반 미배정(반 정보 없음): ${unassigned.slice(0, 3).join(", ")}${unassigned.length > 3 ? " 등" : ""} — 반 필터 '미배정'에서 확인 후 반을 지정해 주세요.` : ""}`);
    if (unassigned.length) { setClassId("none"); setStatus(""); }
    else if (pre) setStatus("진급예정");
  };

  return (
    <Page title="학생 관리" sub="학생 등록·검색·반 이동·상태를 관리합니다">
      <section className="panel filter-panel">
        <div className="input m">
          <Icon name="search" size={16} />
          <input placeholder="이름, 학생·보호자 전화번호, 담당 교사로 검색" value={q} onChange={(e) => upd(setQ)(e.target.value)} aria-label="학생 검색" />
          {q && <button type="button" className="search-clear" aria-label="검색어 지우기" onClick={() => upd(setQ)("")}><Icon name="x" size={16} /></button>}
        </div>
        <div className="filter-row">
          <SelectBox label="그룹" value={group} onChange={upd(setGroup)}><option value="">그룹: 전체</option><option value="1">그룹: 1부</option><option value="2">그룹: 2부</option></SelectBox>
          <SelectBox label="학년" value={grade} onChange={upd(setGrade)}><option value="">학년: 전체</option>{GRADES.map((g) => <option key={g} value={g}>학년: {gradeName(g)}</option>)}</SelectBox>
          <SelectBox label="반" value={classId} onChange={pickClass}><option value="">반: 전체</option>{d.classes.filter((c) => (!group || String(c.group) === group) && (!grade || String(c.grade) === grade)).map((c) => <option key={c.id} value={c.id}>반: {classLabel(c)}</option>)}{GROUPS.filter((g) => !group || String(g) === group).map((g) => <option key={g} value={longClassId(g)}>반: {longLabel(g)}</option>)}<option value="none">반: 미배정</option></SelectBox>
          <SelectBox label="상태" value={status} onChange={upd(setStatus)}><option value="">상태: 전체</option>{STATUSES.map((s) => <option key={s} value={s}>상태: {s}</option>)}</SelectBox>
          <SelectBox label="출석 상태" value={mark} onChange={upd(setMark)}><option value="">출석 상태: 전체</option><option value="P">출석 상태: 출석</option><option value="A">출석 상태: 결석</option><option value="U">출석 상태: 미확인</option></SelectBox>
          <SelectBox label="생일" value={birth} onChange={upd(setBirth)}><option value="">생일: 전체</option><option value="this">생일: 이번 달 생일</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1)}>생일: {i + 1}월</option>)}</SelectBox>
          {readyIds.size > 0 && <label className="chk"><input type="checkbox" checked={readyOnly} onChange={(e) => setReadyOnly(e.target.checked)} />새친구 반 배정 대상 ({readyIds.size})</label>}
          <SelectBox label="양육일지" value={care} onChange={setCare}><option value="">양육일지: 전체</option><option value="y">양육일지: 있음</option><option value="n">양육일지: 없음</option></SelectBox>
          <label className="chk"><input type="checkbox" checked={streakOnly} onChange={(e) => setStreakOnly(e.target.checked)} />연속 결석만</label>
          <span className="spacer" />
          <button type="button" className="filter-reset" onClick={reset}>필터 초기화</button>
        </div>
      </section>
      <section className="panel">
        <div className="row between wrap g8">
          <h2>검색 결과 {rows.length}명{sel.size > 0 && <span className="muted sb"> · {sel.size}명 선택됨</span>}</h2>
          <div className="row g8 wrap">
            <Button variant="outline" size="s" disabled={!sel.size} onClick={() => { setMoveTo(""); setMoving(true); }}>선택 학생 반 이동</Button>
            <Button variant="outline" size="s" disabled={!sel.size} onClick={exportWithNotes}><Icon name="download" size={14} />선택 학생 Excel (심방노트 포함)</Button>
            <Button variant="outline" size="s" className="btn-del" disabled={!sel.size} onClick={() => void graduate()}>선택 학생 졸업 처리</Button>
            {canDeleteStudent && <Button variant="outline" size="s" className="btn-del" disabled={!sel.size} onClick={() => void removeSelected()}><Icon name="trash" size={14} />선택 학생 삭제</Button>}
            {canDeleteStudent && dupExtra.length > 0 && <Button variant="outline" size="s" className="btn-del" onClick={() => void removeDuplicates()}><Icon name="trash" size={14} />중복 학생 정리 ({dupExtra.length})</Button>}
            <Button variant="outline" size="s" onClick={exportCsv}><Icon name="download" size={14} />Excel 다운로드</Button>
            <Button variant="secondary" size="s" onClick={() => fileRef.current?.click()}>Excel/CSV 일괄 등록</Button>
            <Button variant="outline" size="s" className="btn-line" onClick={() => download("학생_일괄등록_양식.csv", toCSV([["이름", "성별", "생년월일", "그룹", "학년", "반", "학생 연락처", "보호자 연락처", "보호자 관계", "상태"], ["홍길동", "남", "2016-03-07", `${GROUPS[0]}부`, gradeShortName(GRADES[0]), 2, "010-0000-0000", "010-0000-0000", "모", ""], ["김하늘", "여", "2015-11-21", `${GROUPS[GROUPS.length - 1]}부`, gradeShortName(GRADES[1] ?? GRADES[0]), 1, "010-0000-0000", "010-0000-0000", "부", ""], ["이새봄", "여", "2017-05-02", `${GROUPS[0]}부`, gradeShortName(GRADES[0]), 1, "010-0000-0000", "010-0000-0000", "모", "진급예정"]]))}><Icon name="download" size={14} />양식 받기</Button>
            {SHOW_CARE_UPLOAD && <Button variant="secondary" size="s" onClick={() => careRef.current?.click()}>양육일지 일괄 등록</Button>}
            {SHOW_CARE_UPLOAD && <Button variant="outline" size="s" className="btn-line" onClick={() => download("양육일지_양식.csv", toCSV([CARE_TEMPLATE_HEAD, ...careTemplateRows(getData())]))}><Icon name="download" size={14} />양육일지 양식</Button>}
            <input ref={careRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCare(f); e.target.value = ""; }} />
            <Button size="s" onClick={() => setEdit("new")}><Icon name="plus" size={14} />학생 등록</Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ""; }} />
          </div>
        </div>
        <div className="tablewrap">
          <table className="tbl">
            <thead><tr><th style={{ width: 36 }}><input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="검색 결과 전체 선택" title="검색 결과 전체 선택" /></th><th>학생</th><th>성별</th><th>생년월일</th><th>그룹</th><th>학년</th><th>반</th><th>담임교사</th><th>학생 연락처</th><th>보호자 연락처</th><th>상태</th><th>출석률</th><th>관리</th></tr></thead>
            <tbody>
              {view.map(({ s, c, teacher }) => (
                <tr key={s.id}>
                  <td><input type="checkbox" checked={sel.has(s.id)} onChange={() => toggle(s.id)} aria-label={`${s.name} 선택`} /></td>
                  <td><span className="row g8"><PhotoAvatar name={s.name} photo={s.photo} size={40} /><strong className="sb">{s.name}</strong>{careIds.has(s.id) && <Badge tone="info">양육</Badge>}{bibleTagsOf(d, s.id).map((t) => <Badge key={t} tone="fresh">{t}</Badge>)}{readyIds.has(s.id) && <Badge tone="warning">반 배정 대상</Badge>}</span></td>
                  <td>{s.gender ?? "-"}</td>
                  <td className="num">{fmtBirth(s.birthDate) || "-"}</td>
                  <td>{c ? `${c.group}부` : "-"}</td><td>{c ? (c.grade ? gradeName(c.grade) : "새친구") : "-"}</td><td>{s.status === "장결자" && c?.grade !== 0 ? <span className="col"><span className="sb c-warning">장결자반</span>{c && <span className="t-xs muted">원래 {c.no}반</span>}</span> : c ? (c.grade ? `${c.no}반` : "새친구반") : <span className="sb c-warning">미배정</span>}</td>
                  <td>{(s.status === "장결자" && c?.grade !== 0) || s.status === "진급예정" ? "-" : teacher}</td>
                  <td className="num">{s.phone || "-"}</td><td className="num">{s.guardianPhone || "-"}</td>
                  <td><Badge tone={statusTone(s.status)}>{s.status}</Badge></td>
                  <td className="sb num">{pctText(personRate(d.studentMarks, s.id, dates).rate)}</td>
                  <td><span className="row g6"><Button variant="outline" size="s" onClick={() => setDetail(s)}>상세</Button><RowMenu label={`${s.name} 더보기`} items={[{ icon: "edit", label: "수정", onSelect: () => setEdit(s) }, ...(canDeleteStudent ? [{ icon: "trash", label: "삭제", danger: true, onSelect: () => void removeStudent(s) }] : [])]} /></span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="empty">조건에 맞는 학생이 없습니다.</p>}
        </div>
      </section>
      {edit && <StudentForm student={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
      {detail && <StudentDetailModal student={detail} onClose={() => setDetail(null)} />}
      {careResult && <CareResultModal r={careResult} onClose={() => setCareResult(null)} />}
      {moving && (
        <Modal title={`선택 학생 ${sel.size}명 반 이동`} onClose={() => setMoving(false)} footer={<><Button variant="outline" onClick={() => setMoving(false)}>취소</Button><Button disabled={!moveTo} onClick={() => { const e = moveStudents([...sel], moveTo); if (e) return toast(e, "error"); toast("반을 이동했습니다. 이전 출석 기록은 그대로 보존됩니다."); setSel(new Set()); setMoving(false); }}>이동</Button></>}>
          <SelectBox label="이동할 반" value={moveTo} onChange={setMoveTo}>
            <option value="">이동할 반 선택</option>
            {d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)} (현재 {classCount(c.id)}명)</option>)}
            {GROUPS.map((g) => <option key={g} value={longClassId(g)}>{longLabel(g)} (교사 배정 없음)</option>)}
          </SelectBox>
          <Note>반을 옮겨도 이전 출석 기록과 심방노트는 보존됩니다. 장결자반으로 옮기면 상태가 '장결자'가 되고, 장결자반에서 일반 반으로 옮기면 '등록'으로 돌아옵니다. 장결자를 새친구반으로 옮기면 상태는 '장결자'로 두고 새친구반 명단에 들어갑니다.</Note>
        </Modal>
      )}
    </Page>
  );
}

// ───────── A03 그룹·반 관리 ─────────
function AssignModal({ cls, onClose }: { cls: ClassRoom; onClose: () => void }) {
  const d = useData();
  // 같은 부 교사를 먼저, 다른 부 교사도 고를 수 있다 (한 교사가 1부·2부 반을 함께 맡는 경우)
  const all = d.users.filter((u) => (u.roles.includes("teacher") || u.roles.includes("head")) && u.active); // 부장교사도 반을 맡을 수 있다
  const same = all.filter((u) => u.group === cls.group);
  const otherPool = all.filter((u) => u.group !== cls.group);
  const cur = (k: "담임" | "보조") => d.assignments.filter((a) => a.classId === cls.id && a.kind === k).map((a) => a.userId);
  // 같은 부의 다른 반을 이미 맡은 교사는 고를 수 없다
  const busy = (id: string) => sameGroupClass(id, cls.id);
  const [main, setMain] = useState(cur("담임")[0] ?? "");
  const [subs, setSubs] = useState<string[]>(cur("보조"));
  return (
    <Modal title={`${classLabel(cls)} 교사 배정`} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>취소</Button><Button onClick={() => { const e = setAssignment(cls.id, "담임", main ? [main] : []) ?? setAssignment(cls.id, "보조", subs.filter((x) => x !== main)); if (e) return toast(e, "error"); toast("교사 배정을 저장했습니다."); onClose(); }}>저장</Button></>}>
      {(["담임", "보조"] as const).map((kind) => {
        const isMain = kind === "담임";
        const picked = (id: string) => (isMain ? main === id : subs.includes(id));
        const toggle = (id: string) => {
          if (isMain) {
            setMain(main === id ? "" : id);
            setSubs(subs.filter((x) => x !== id)); // 담임으로 고르면 보조에서는 뺀다
          } else setSubs(subs.includes(id) ? subs.filter((x) => x !== id) : [...subs, id]);
        };
        const chip = (u: User) => {
          const on = picked(u.id);
          const b = busy(u.id);
          const otherGroup = u.group !== cls.group;
          return (
            <button key={u.id} type="button" className={`chip ${on ? "on" : ""}`} aria-pressed={on} disabled={!!b && !on} title={b ? `${otherGroup ? "이 부의 " : ""}${classShort(b)}을(를) 이미 맡고 있습니다` : undefined} onClick={() => toggle(u.id)}>
              {u.name}{otherGroup ? ` · ${u.group}부` : ""}{b ? ` (${classShort(b)} 배정됨)` : ""}
            </button>
          );
        };
        const visible = (list: User[]) => list.filter((u) => (isMain ? true : u.id !== main));
        const pickedName = isMain ? (main ? d.users.find((u) => u.id === main)?.name : null) : null;
        return (
          <div key={kind} className="field">
            <label>{isMain ? "담임 (한 명)" : "보조 (여러 명 선택 가능)"}{isMain && <span className="muted" style={{ fontWeight: 400 }}> · {pickedName ?? "미배정"}</span>}</label>
            <div className="row wrap g8">{visible(same).map(chip)}</div>
            {otherPool.length > 0 && (
              <details className="col g8" open={visible(otherPool).some((u) => picked(u.id))}>
                <summary className="t-xs sb muted" style={{ cursor: "pointer" }}>다른 부 교사 ({otherPool.length}명)</summary>
                <div className="row wrap g8" style={{ marginTop: 8 }}>{visible(otherPool).map(chip)}</div>
              </details>
            )}
          </div>
        );
      })}
      <Note>배정 원칙: 한 교사는 같은 부에서 반을 하나만 맡을 수 있고(담임·보조 포함), 다른 부의 반은 하나 더 맡을 수 있습니다. 보조 교사도 배정된 반의 출석체크를 할 수 있습니다. 변경 내역은 감사 로그에 기록됩니다.</Note>
    </Modal>
  );
}

/** 반 카드의 '명단 보기': 그 반 학생만 (카드의 '현재 N명'과 같은 기준) */
function RosterModal({ cls, onClose }: { cls: ClassRoom; onClose: () => void }) {
  const d = useData();
  const list = roster(d, cls.id);
  return (
    <Modal title={`${classLabel(cls)} 명단 · ${list.length}명`} onClose={onClose} footer={<Button variant="outline" onClick={onClose}>닫기</Button>}>
      {list.length === 0 ? <p className="muted">이 반에 등록된 학생이 없습니다.</p> : (
        <div className="tablewrap" style={{ flex: "none" }}>
          <table className="tbl">
            <thead><tr><th>번호</th><th>이름</th><th>성별</th><th>생년월일</th><th>보호자 연락처</th></tr></thead>
            <tbody>
              {list.map((s, i) => (
                <tr key={s.id}>
                  <td className="muted num">{i + 1}</td>
                  <td><span className="row g8"><PhotoAvatar name={s.name} photo={s.photo} size={32} /><strong className="sb">{s.name}</strong></span></td>
                  <td>{s.gender ?? "-"}</td>
                  <td className="num">{fmtBirth(s.birthDate) || "-"}</td>
                  <td className="num">{s.guardianPhone || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

export function Classes() {
  const d = useData();
  const [rosterOf, setRosterOf] = useState<ClassRoom | null>(null);
  const [g, setG] = useState<"1" | "2">("1");
  const [assign, setAssign] = useState<ClassRoom | null>(null);
  const [adding, setAdding] = useState(false);
  const [grade, setGrade] = useState("4");
  const group = Number(g) as 1 | 2;
  const list = d.classes.filter((c) => c.group === group);
  const total = groupStudents(d, group).length;
  const names = (cid: string, k: "담임" | "보조") => d.assignments.filter((a) => a.classId === cid && a.kind === k).map((a) => d.users.find((u) => u.id === a.userId)?.name).filter(Boolean).join(", ") || "미배정";
  const readyList = newFriendsReady(d);
  const readyHere = (cid: string) => readyList.filter(({ s }) => s.classId === cid).length;
  /** 카드용 이름: 비어 있으면 흐린 '미배정' */
  const teacherName = (cid: string, k: "담임" | "보조") => {
    const v = names(cid, k);
    return v === "미배정" ? <span className="cc-none">{k}교사 미배정</span> : v;
  };
  const count = (n: 1 | 2) => d.classes.filter((c) => c.group === n).length;
  const violations = assignmentViolations();
  const removeClass = (c: ClassRoom) => {
    // 반 카드에는 등록·새친구 학생만 세므로, 그 학생이 있을 때만 막는다
    const members = d.students.filter((s) => s.classId === c.id && (attendsClass(s.status) || (c.grade === 0 && s.status === "장결자"))).length;
    if (members) return toast(`${classLabel(c)}에 학생 ${members}명이 있어 삭제할 수 없습니다. 먼저 '학생 이동'으로 다른 반에 옮겨 주세요.`, "error");
    // 졸업·교회이동·장결자·진급예정 등 카드에 안 보이는 학생은 '반 미배정'으로 옮기고 지운다
    const hidden = d.students.filter((s) => s.classId === c.id);
    const teachers = d.assignments.filter((a) => a.classId === c.id).length;
    if (!window.confirm(`${classLabel(c)}을(를) 삭제할까요?${teachers ? `\n배정된 교사 ${teachers}명의 담당이 해제됩니다.` : ""}${hidden.length ? `\n이 반에 기록만 남은 학생 ${hidden.length}명(${[...new Set(hidden.map((s) => s.status))].join("·")})은 '반 미배정'으로 옮겨집니다. 출석 기록은 남습니다.` : ""}\n삭제한 반은 되돌릴 수 없습니다.`)) return;
    hidden.forEach((s) => upsertStudent({ ...s, classId: "" }));
    const err = deleteClass(c.id);
    toast(err ?? `${classLabel(c)}을(를) 삭제했습니다.`, err ? "error" : "info");
  };
  return (
    <Page title="그룹·반 관리" sub={`${GROUPS_TEXT} 그룹과 학년별 반, 담당 교사를 관리합니다`}>
      <div className="row between wrap g12">
        <div className="row g16 wrap">
          <span className="grp-seg"><Seg value={g} options={GROUPS.map((x) => [String(x) as "1" | "2", `${x}부 · ${count(x)}개 반`] as const)} onChange={setG} /></span>
          <span className="muted sb">{g}부 등록 {total}명</span>
        </div>
        <Button onClick={() => setAdding(true)}><Icon name="plus" size={16} />반 추가</Button>
      </div>
      {violations.length > 0 && <Note warm icon="warning">배정 원칙(같은 부에서는 한 반만)에 맞지 않는 교사가 있습니다: {violations.map((v) => `${v.user.name}(${v.group}부 ${v.classes.map(classShort).join("·")})`).join(", ")}. 해당 반의 '교사 배정'에서 한 반만 남겨 주세요.</Note>}
      <div className={`grp-zone g${g}`}>
      <div className="grp-head"><span className="grp-mark">{g}부</span><strong className="t-lg b">{g}부 반 목록</strong><span className="muted t-xs">{count(group)}개 반 · 등록 {total}명</span></div>
      {[0, ...GRADES].filter((gr) => list.some((c) => c.grade === gr)).map((gr) => (
        <section key={gr} className="col g12">
          <h2 className="t-base b">{gradeName(gr)}{!gr && <span className="muted t-sm" style={{ fontWeight: 400, marginLeft: 8 }}>{NEW_FRIEND_WEEKS}주 연속 출석하면 반 배정 대상이 됩니다</span>}</h2>
          <div className="grid cols-4 class-grid" style={{ gap: 16 }}>
            {list.filter((c) => c.grade === gr).map((c) => {
              const n = classCount(c.id);
              return (
                <div key={c.id} className="class-card">
                  <div className="cc-top">
                    <div className="cc-info">
                      <strong className="cc-name">{classShort(c)}</strong>
                      <div className="cc-meta">
                        <p className="cc-teachers">
                          <span className="cc-main">{teacherName(c.id, "담임")}</span>
                          <span className="cc-count">현재 {n}명{c.grade === 0 && readyHere(c.id) > 0 && <> · <Link to="/admin/students?ready=1" className="sb c-warning">반 배정 대상 {readyHere(c.id)}명</Link></>}</span>
                        </p>
                        {names(c.id, "보조") !== "미배정" && <p className="cc-sub">보조교사 {names(c.id, "보조")}</p>}
                      </div>
                    </div>
                    <RowMenu vertical label={`${classShort(c)} 더보기`} items={[{ icon: "trash", label: "반 삭제", danger: true, disabled: c.grade === 0, onSelect: () => removeClass(c) }]} />
                  </div>
                  <div className="row g8 class-actions">
                    <Button variant="outline" size="s" onClick={() => setAssign(c)}>교사 배정</Button>
                    <Link to={`/admin/students?class=${c.id}`} className="btn outline s">학생 이동</Link>
                    <Button variant="outline" size="s" onClick={() => setRosterOf(c)}>명단 보기</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      </div>
      {rosterOf && <RosterModal cls={rosterOf} onClose={() => setRosterOf(null)} />}
      {assign && <AssignModal cls={assign} onClose={() => setAssign(null)} />}
      {adding && (
        <Modal title={`${g}부 반 추가`} onClose={() => setAdding(false)} footer={<><Button variant="outline" onClick={() => setAdding(false)}>취소</Button><Button onClick={() => { addClass(group, Number(grade)); toast("반을 추가했습니다."); setAdding(false); }}>추가</Button></>}>
          <div className="field"><label>학년</label><SelectBox label="학년" value={grade} onChange={setGrade}>{GRADES.map((x) => <option key={x} value={x}>{gradeName(x)}</option>)}</SelectBox></div>
          <Note>새 반은 해당 학년의 다음 번호로 만들어집니다.</Note>
        </Modal>
      )}
    </Page>
  );
}

// ───────── A04 교사 및 계정 관리 ─────────
export function TempPasswordModal({ loginId, password, onClose }: { loginId: string; password: string; onClose: () => void }) {
  return (
    <Modal title="임시 비밀번호 발급" onClose={onClose} footer={<Button onClick={onClose}>확인</Button>}>
      <p>아래 임시 비밀번호를 본인에게 직접 전달해 주세요. 이 창을 닫으면 다시 볼 수 없습니다.</p>
      <div className="card pad col g8">
        <div className="row between"><span className="muted">아이디</span><strong className="sb">{loginId}</strong></div>
        <div className="row between"><span className="muted">임시 비밀번호</span><strong className="t-lg b num">{password}</strong></div>
      </div>
      <Note>다음 로그인 시 비밀번호 변경이 필수이며, 발급 내역은 감사 로그에 기록됩니다.</Note>
    </Modal>
  );
}

function TeacherForm({ user, onClose, onTemp }: { user: User | null; onClose: () => void; onTemp: (id: string, pw: string) => void }) {
  const [name, setName] = useState(user?.name ?? "");
  const [loginId, setLoginId] = useState(user?.loginId ?? "");
  const [group, setGroup] = useState(String(user?.group ?? 1));
  const [head, setHead] = useState(user?.roles.includes("head") ?? false);
  const [phone, setPhone] = useState(user?.phone ?? "");
  const actor = useMe();
  const live = useData().users.find((x) => x.id === user?.id) ?? null;
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!name.trim() || !/^[a-z0-9_]{4,20}$/.test(loginId)) return setErr("이름과 아이디(영문 소문자·숫자·밑줄 4~20자)를 확인해 주세요.");
    const keep = (user?.roles ?? []).filter((r) => r !== "teacher" && r !== "head");
    const roles: Role[] = [...keep, ...(head ? (["head"] as Role[]) : (["teacher"] as Role[]))];
    setBusy(true);
    const r = await upsertUser({ id: user?.id, name: name.trim(), loginId, group: Number(group) as 1 | 2, roles });
    setBusy(false);
    if (typeof r === "string") return setErr(r);
    const saved = getData().users.find((x) => x.loginId === loginId);
    if (saved && (saved.phone ?? "") !== formatPhone(phone)) {
      const pe = setUserPhone(saved.id, formatPhone(phone));
      if (pe) toast(pe, "error");
    }
    toast(user ? "교사 정보를 수정했습니다." : "교사를 등록했습니다.");
    onClose();
    if (r) onTemp(loginId, r.tempPassword);
  };
  return (
    <Modal title={user ? "교사 정보 수정" : "교사 등록"} onClose={onClose} footer={<><Button variant="outline" onClick={onClose}>취소</Button><Button disabled={busy} onClick={save}>{busy ? "저장 중…" : "저장"}</Button></>}>
      <div className="field"><label>이름</label><div className="input m"><input value={name} onChange={(e) => setName(e.target.value)} aria-label="이름" /></div></div>
      <div className="field"><label>아이디</label><div className="input m"><input value={loginId} onChange={(e) => setLoginId(e.target.value.toLowerCase())} placeholder="teacher_hong01" aria-label="아이디" /></div></div>
      <div className="grid cols-2" style={{ gap: 12 }}>
        <div className="field"><label>소속</label><SelectBox label="소속" value={group} onChange={setGroup}>{GROUPS.map((x) => <option key={x} value={x}>{x}부</option>)}</SelectBox></div>
        <div className="field"><label>구분</label><SelectBox label="구분" value={head ? "head" : "teacher"} onChange={(v) => setHead(v === "head")}><option value="teacher">교사</option><option value="head">부장교사</option></SelectBox></div>
      </div>
      <div className="field"><label>전화번호</label><div className="input m"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="010-1234-5678" aria-label="전화번호" /></div></div>
      {live && canEditUserPhoto(actor, live.id) && (
        <div className="field"><label>사진</label><div className="row g12"><PhotoAvatar name={live.name} photo={live.photo} size={56} /><UserPhotoButtons user={live} /></div></div>
      )}
      {!user && <Note>등록하면 임시 비밀번호가 발급되고, 첫 로그인 때 비밀번호를 변경해야 합니다. 담당 반은 그룹·반 관리에서 배정합니다.</Note>}
      {err && <p className="c-error t-xs sb" role="alert">{err}</p>}
    </Modal>
  );
}


// ───────── 교사 일괄 등록 (CSV) ─────────
type TeacherRow = {
  line: number; name: string; loginId: string; group: 1 | 2 | null; head: boolean; classId: string | null; kind: AssignKind; error: string | null;
  /** 덮어쓸 기존 교사 (없으면 새로 등록) */
  userId: string | null;
  /** 덮어쓰면 바뀌는 내용 */
  changes: string[];
  /** 맡은 반이나 담당 구분이 바뀌는 줄 */
  moves: boolean;
  note: string;
  /** CSV에 적은 전화번호 (빈 칸이면 그대로) */
  phone: string;
};
const TEACHER_TEMPLATE = [
  ["이름", "아이디", "소속", "구분", "담당 반", "담당 구분", "전화번호"],
  // 담당 반은 '학년-반반'(예: 4-1반)으로 적는다. '4-1'만 적으면 Excel이 날짜(4월 1일)로 바꿔 버린다.
  ["홍길동", "hong_gd01", "1부", "교사", deptClassShort(GRADES[0], 1), "담임", "010-1234-5678"],
  ["김보조", "kim_bj02", "2부", "교사", deptClassShort(GRADES[1] ?? GRADES[0], 1), "보조", ""],
  ["박부장", "park_bj03", "2부", "부장교사", "", "", "010-2345-6789"],
];

/**
 * 학생 CSV와 같은 규칙: 이름이 같은 교사는 새로 만들지 않고 채운 칸만 덮어쓴다. 여러 명이면 아이디로 고른다.
 * 아이디·비밀번호·관리자 권한은 로그인에 쓰이므로 덮어쓰지 않는다.
 */
function parseTeacherRows(d: Data, all: string[][], me: User): TeacherRow[] {
  const titles = (all[0] ?? []).map((h) => h.replace(/\s/g, ""));
  const titled = titles.some((h) => /^이름/.test(h));
  const col = (re: RegExp, fallback: number) => { const i = titles.findIndex((h) => re.test(h)); return i >= 0 ? i : titled ? -1 : fallback; };
  const idx = [col(/^이름/, 0), col(/^아이디/, 1), col(/^(소속|그룹|부)$/, 2), col(/^(구분|역할)$/, 3), col(/^(담당반|반)$/, 4), col(/^담당구분$/, 5), col(/^(전화번호|연락처|휴대폰)$/, 6)];
  const lines = all.slice(1)
    .map((r, i) => ({ cols: idx.map((k) => (k >= 0 ? r[k] ?? "" : "").trim()), line: i + 2 }))
    .filter(({ cols }) => cols.some(Boolean));
  const teachers = d.users.filter((u) => u.roles.includes("teacher") || u.roles.includes("head"));
  const idsOf = (name: string) => new Set(lines.filter((l) => l.cols[0] === name).map((l) => l.cols[1].toLowerCase())).size;
  const seenIds = new Set<string>();
  const seenUsers = new Set<string>();
  const rows = lines.map(({ cols: [name, id, g, role, clsText, kindText, phoneText], line }): TeacherRow => {
    const loginId = id.toLowerCase();
    const byId = loginId ? d.users.find((u) => u.loginId === loginId) : undefined;
    const named = teachers.filter((u) => u.name.trim() === name);
    const many = named.length > 1 || (named.length === 1 && idsOf(name) > 1);
    const cur = byId ? named.find((u) => u.id === byId.id) : many ? undefined : named[0];
    const gn = Number(g.replace(/[^0-9]/g, ""));
    const group = gn === 1 || gn === 2 ? gn : !g && cur ? cur.group : null;
    const head = role ? /부장/.test(role) : cur?.roles.includes("head") ?? false;
    const held = cur ? d.assignments.filter((a) => a.userId === cur.id) : [];
    const kindIn: AssignKind | null = /보조/.test(kindText) ? "보조" : /담임/.test(kindText) ? "담임" : null;
    const row: TeacherRow = { line, name, loginId: cur?.loginId ?? loginId, group, head, classId: null, kind: kindIn ?? held[0]?.kind ?? "담임", error: null, userId: cur?.id ?? null, changes: [], moves: false, note: "", phone: formatPhone(phoneText) };
    const bad = (error: string) => ({ ...row, error });
    if (!name) return bad("이름이 없습니다");
    if (cur) {
      if (seenUsers.has(cur.id)) return bad("파일 안에서 같은 교사가 두 번 나옵니다");
      seenUsers.add(cur.id);
      if (loginId && loginId !== cur.loginId) row.note = `아이디는 ${cur.loginId} 그대로`;
    } else {
      if (byId) return bad(`이미 사용 중인 아이디입니다 (${byId.name})`);
      if (many && !loginId) return bad("같은 이름이 여러 명입니다. 아이디를 적어 주세요");
      if (!/^[a-z0-9_]{4,20}$/.test(loginId)) return bad("아이디는 영문 소문자·숫자·밑줄 4~20자");
      if (seenIds.has(loginId)) return bad("파일 안에서 아이디가 중복됩니다");
      seenIds.add(loginId);
      if (many) row.note = "같은 이름이 있어 새로 추가";
    }
    if (!group) return bad("소속은 1부 또는 2부로 적어 주세요");
    if (row.phone && !/^[0-9-]{9,13}$/.test(row.phone)) return bad("전화번호는 숫자와 - 로 적어 주세요");

    if (clsText && !head) {
      // Excel이 '4-1'을 날짜로 바꿔 저장한 경우(2026-04-01, 4월 1일)도 학년-반으로 읽는다
      const dateLike = clsText.match(/^\d{4}[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/);
      const cls = dateLike ? `${Number(dateLike[1])}-${Number(dateLike[2])}반` : clsText;
      // "4-1반"이면 소속 부의 반, "2부 4-1반"처럼 부를 적으면 그 부의 반
      const gm = cls.match(/([12])\s*부/);
      const cg = gm ? Number(gm[1]) : group;
      const rest = parseClassText(gm ? cls.replace(gm[0], "") : cls);
      const c = /새친구/.test(cls) ? d.classes.find((x) => x.group === cg && x.grade === 0) : rest ? d.classes.find((x) => x.group === cg && x.grade === rest.grade && x.no === rest.no) : undefined;
      if (cg !== group) return bad("소속된 부의 반만 맡을 수 있습니다");
      if (c) row.classId = c.id;
      else if (!cur) return bad(`${cg}부에 '${cls}' 반이 없습니다`);
      else row.note = [row.note, `'${cls}' 반이 없어 담당 반은 그대로`].filter(Boolean).join(" · ");
    } else if (!clsText && !head && kindIn && held.length === 1) row.classId = held[0].classId; // 담당 구분만 바꾸는 줄

    if (cur) {
      const className = (cid: string) => { const c = d.classes.find((x) => x.id === cid); return c ? classShort(c) : "-"; };
      if (group !== cur.group) row.changes.push(`소속 ${cur.group ? `${cur.group}부` : "없음"} → ${group}부`);
      const roleChanged = head !== cur.roles.includes("head");
      if (roleChanged) row.changes.push(head ? "교사 → 부장교사" : "부장교사 → 교사");
      row.moves = !!row.classId && !(held.length === 1 && held[0].classId === row.classId && held[0].kind === row.kind);
      if (row.phone && row.phone !== (cur.phone ?? "")) row.changes.push(`전화번호 ${cur.phone || "없음"} → ${row.phone}`);
      if (row.moves) row.changes.push(`담당 ${held.map((a) => `${className(a.classId)} ${a.kind}`).join(", ") || "없음"} → ${className(row.classId!)} ${row.kind}`);
      if (row.changes.length && !canManageAccount(me, cur)) return bad("이 계정을 수정할 권한이 없습니다");
      if (roleChanged && !me.roles.includes("super")) return bad("교사·부장교사 구분은 최고 관리자만 바꿀 수 있습니다");
      if (!row.moves && held.some((a) => d.classes.find((x) => x.id === a.classId)?.group !== group) && group !== cur.group) return bad(`${className(held[0].classId)}을 맡고 있습니다. 새 소속의 담당 반을 함께 적어 주세요`);
    }
    return row;
  });

  // 담임은 반마다 한 명. 이 파일로 다른 반에 옮기는 교사의 자리는 비는 것으로 본다(서로 맞바꾸기 가능).
  // 오류로 빠지는 줄이 생기면 그 교사는 옮기지 않으므로 다시 확인한다.
  for (let again = true; again; ) {
    again = false;
    const moving = new Set(rows.filter((r) => !r.error && r.moves && r.userId).map((r) => r.userId));
    const taken = new Map<string, string>();
    for (const a of d.assignments) if (a.kind === "담임" && !moving.has(a.userId)) taken.set(a.classId, d.users.find((u) => u.id === a.userId)?.name ?? "기존 교사");
    for (const r of rows) {
      if (r.error || !r.classId || r.kind !== "담임" || (r.userId && !r.moves)) continue;
      const by = taken.get(r.classId);
      if (by !== undefined) {
        r.error = `${classShort(d.classes.find((x) => x.id === r.classId)!)}에 이미 담임(${by})이 있습니다. '보조'로 적어 주세요`;
        again = true;
        break;
      }
      taken.set(r.classId, r.name);
    }
  }
  return rows;
}

function TeacherImportModal({ rows, onClose }: { rows: TeacherRow[]; onClose: () => void }) {
  const d = useData();
  // 바뀌는 내용이 없는 기존 교사는 저장하지 않는다
  const ok = rows.filter((r) => !r.error && (!r.userId || r.changes.length));
  const news = ok.filter((r) => !r.userId).length;
  const same = rows.filter((r) => !r.error).length - ok.length;
  const bad = rows.filter((r) => r.error).length;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [result, setResult] = useState<{ created: { name: string; loginId: string; pw: string }[]; updated: number; failed: { name: string; reason: string }[] } | null>(null);
  const run = async () => {
    setBusy(true);
    const created: { name: string; loginId: string; pw: string }[] = [];
    const failed: { name: string; reason: string }[] = [];
    let updated = 0;
    const inClass = (classId: string, kind: AssignKind) => getData().assignments.filter((a) => a.classId === classId && a.kind === kind).map((a) => a.userId);
    // 반을 옮기는 기존 교사는 원래 반에서 먼저 모두 뺀다 (서로 자리를 맞바꿀 수 있도록)
    const stuck = new Set<string>();
    for (const r of ok.filter((x) => x.userId && x.moves))
      for (const a of getData().assignments.filter((x) => x.userId === r.userId)) {
        const err = setAssignment(a.classId, a.kind, inClass(a.classId, a.kind).filter((id) => id !== r.userId));
        if (err) { failed.push({ name: r.name, reason: err }); stuck.add(r.userId!); break; }
      }
    for (const r of ok) {
      if (r.userId && stuck.has(r.userId)) { setDone((n) => n + 1); continue; }
      const cur = r.userId ? getData().users.find((x) => x.id === r.userId) : undefined;
      const role: Role = r.head ? "head" : "teacher";
      const res = await upsertUser(cur
        ? { id: cur.id, name: cur.name, loginId: cur.loginId, group: r.group, roles: cur.roles.includes(role) ? cur.roles : [...cur.roles.filter((x) => x !== "teacher" && x !== "head"), role] }
        : { name: r.name, loginId: r.loginId, group: r.group, roles: [role] });
      if (typeof res === "string" || (!cur && !res)) failed.push({ name: r.name, reason: typeof res === "string" ? res : "알 수 없는 오류" });
      else {
        if (res) created.push({ name: r.name, loginId: r.loginId, pw: res.tempPassword });
        else updated++;
        const u = cur ?? getData().users.find((x) => x.loginId === r.loginId);
        if (u && r.phone && r.phone !== (u.phone ?? "")) { const pe = setUserPhone(u.id, r.phone); if (pe) failed.push({ name: r.name, reason: pe }); }
        if (u && r.classId && (!cur || r.moves)) {
          const err = setAssignment(r.classId, r.kind, [...inClass(r.classId, r.kind).filter((id) => id !== u.id), u.id]);
          if (err) failed.push({ name: r.name, reason: `담당 반을 배정하지 못했습니다. ${err}` });
        }
      }
      setDone((n) => n + 1);
    }
    setBusy(false);
    setResult({ created, updated, failed });
  };
  const samePw = result && result.created.length > 0 && result.created.every((c) => c.pw === result.created[0].pw) ? result.created[0].pw : null;
  if (result)
    return (
      <Modal title="교사 일괄 등록 결과" onClose={onClose} wide footer={<>
        {result.created.length > 0 && <Button variant="outline" onClick={() => download(`교사_계정_${new Date().toISOString().slice(0, 10)}.csv`, toCSV([["이름", "아이디", "임시 비밀번호"], ...result.created.map((c) => [c.name, c.loginId, c.pw])]))}><Icon name="download" size={14} />계정 목록 받기</Button>}
        <Button onClick={onClose}>확인</Button>
      </>}>
        <div className="row g8"><Badge tone="success">새로 등록 {result.created.length}명</Badge><Badge tone="info">기존 정보 덮어씀 {result.updated}명</Badge>{result.failed.length > 0 && <Badge tone="error">실패 {result.failed.length}명</Badge>}</div>
        {samePw && <div className="card pad row between"><span className="muted">임시 비밀번호 (모든 계정 공통)</span><strong className="t-lg b num">{samePw}</strong></div>}
        {result.failed.length > 0 && <ul className="col g4 t-xs c-error" style={{ margin: 0, paddingLeft: 18 }}>{result.failed.map((f) => <li key={f.name}>{f.name}: {f.reason}</li>)}</ul>}
        {result.created.length > 0 && <Note>새로 등록한 교사는 첫 로그인 때 비밀번호를 바꿔야 합니다. {samePw ? "" : "계정마다 임시 비밀번호가 다르니 '계정 목록 받기'로 받아 전달해 주세요. "}담당 반을 적은 교사는 그 반에 바로 배정했습니다.</Note>}
        {result.updated > 0 && <Note>덮어쓴 교사의 아이디와 비밀번호는 그대로입니다.</Note>}
      </Modal>
    );
  return (
    <Modal title="교사 일괄 등록" onClose={() => !busy && onClose()} wide footer={<>
      <Button variant="outline" disabled={busy} onClick={onClose}>취소</Button>
      <Button disabled={busy || !ok.length} onClick={run}>{busy ? `저장 중… ${done}/${ok.length}` : `${ok.length}명 저장`}</Button>
    </>}>
      <div className="row g8"><Badge tone="success">새로 등록 {news}명</Badge><Badge tone="info">덮어씀 {ok.length - news}명</Badge>{same > 0 && <Badge tone="neutral">바뀐 내용 없음 {same}명</Badge>}{bad > 0 && <Badge tone="error">확인 필요 {bad}명 (저장 안 함)</Badge>}</div>
      <div className="tablewrap" style={{ maxHeight: 360, overflow: "auto" }}>
        <table className="tbl">
          <thead><tr><th>줄</th><th>이름</th><th>아이디</th><th>소속</th><th>구분</th><th>담당 반</th><th>전화번호</th><th>확인</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const c = r.classId ? d.classes.find((x) => x.id === r.classId) : undefined;
              return (
                <tr key={r.line}>
                  <td className="muted num">{r.line}</td>
                  <td className="sb">{r.name || "-"}</td>
                  <td className="muted">{r.loginId || "-"}</td>
                  <td>{r.group ? `${r.group}부` : "-"}</td>
                  <td>{r.head ? "부장교사" : "교사"}</td>
                  <td>{c ? `${classShort(c)} ${r.kind}` : "-"}</td>
                  <td className="num">{r.phone || "-"}</td>
                  <td>{r.error ? <span className="t-xs c-error">{r.error}</span> : <>
                    <Badge tone={!r.userId ? "success" : r.changes.length ? "info" : "neutral"}>{!r.userId ? "새로 등록" : r.changes.length ? "덮어씀" : "바뀐 내용 없음"}</Badge>
                    {[...r.changes, r.note].filter(Boolean).map((t) => <div key={t} className="t-xs muted">{t}</div>)}
                  </>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>이름이 같은 교사는 채운 칸만 덮어쓰고(전화번호 포함), 빈 칸은 그대로 둡니다. 아이디·비밀번호·관리자 권한은 바뀌지 않습니다. '확인 필요' 줄은 저장하지 않으니 파일을 고쳐 다시 올려 주세요. 새 계정은 첫 로그인 때 비밀번호를 바꿔야 하며, 관리자 권한은 등록 후 '관리자 계정 관리'에서 따로 줍니다.</Note>
    </Modal>
  );
}

type RowMenuItem = { icon: string; label: string; onSelect: () => void; disabled?: boolean; danger?: boolean };
/** 자주 쓰지 않는 동작을 담는 ⋯ 더보기 메뉴. 표가 가로 스크롤 영역 안에 있어 잘리지 않도록 화면 기준(fixed)으로 띄운다. */
function RowMenu({ label, items, vertical }: { label: string; items: RowMenuItem[]; vertical?: boolean }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) { if (e.key === "Escape") { setPos(null); btn.current?.focus(); } return; }
      if (e.type === "mousedown" && (pop.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node))) return;
      setPos(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    pop.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);
  const toggle = () => {
    if (pos) return setPos(null);
    const r = btn.current!.getBoundingClientRect();
    const h = items.length * 40 + 12;
    const top = r.bottom + 6 + h > window.innerHeight ? r.top - 6 - h : r.bottom + 6;
    setPos({ top, right: window.innerWidth - r.right });
  };
  return (
    <>
      <button ref={btn} type="button" className={`more-btn ${vertical ? "vertical" : ""}`} aria-label={label} aria-haspopup="menu" aria-expanded={!!pos} onClick={toggle}>{vertical ? <img src="/icon-more-vertical.svg" alt="" width={13} height={15} /> : <Icon name="more" size={20} stroke={2.6} />}</button>
      {pos && (
        <div ref={pop} className="user-pop row-pop" role="menu" style={{ top: pos.top, right: pos.right }}>
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" className={it.danger ? "danger" : ""} disabled={it.disabled} onClick={() => { setPos(null); it.onSelect(); }}><Icon name={it.icon} size={18} />{it.label}</button>
          ))}
        </div>
      )}
    </>
  );
}

export function Teachers() {
  const d = useData();
  const me = useMe()!;
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [role, setRole] = useState("");
  const [state, setState] = useState("active"); // 기본은 활성 계정만
  const [edit, setEdit] = useState<User | null | "new">(null);
  const [temp, setTemp] = useState<{ id: string; pw: string } | null>(null);
  const [importRows, setImportRows] = useState<TeacherRow[] | null>(null);
  const canDelete = canDeleteAccounts(me);
  const doDelete = async (u: User) => {
    const cls = accountClasses(u.id);
    if (cls.length) return toast(`${u.name} 교사는 담당 반(${cls.join(", ")})이 있어 삭제할 수 없습니다. 그룹·반 관리에서 배정을 해제한 뒤 삭제해 주세요.`, "error");
    const keep = accountRecords(u.id).length > 0;
    if (!window.confirm(`${u.name}(${u.loginId}) 계정을 삭제할까요?\n${keep ? "로그인 계정은 없어지고, 지난 출석·심방노트 기록은 작성자 이름과 함께 남습니다." : "로그인 계정이 완전히 지워집니다."}\n되돌릴 수 없습니다.`)) return;
    const err = await deleteAccount(u.id);
    toast(err ?? `${u.name} 계정을 삭제했습니다.`, err ? "error" : "info");
  };
  const teacherFile = useRef<HTMLInputElement>(null);
  const readTeacherCsv = async (f: File) => {
    if (!/\.csv$/i.test(f.name)) return toast("CSV 파일만 올릴 수 있습니다. Excel에서 '다른 이름으로 저장 → CSV UTF-8'로 저장해 주세요.", "error");
    const rows = parseTeacherRows(d, parseCSV(await f.text()), me);
    if (!rows.length) return toast("등록할 교사가 없습니다. 양식의 둘째 줄부터 적어 주세요.", "error");
    setImportRows(rows);
  };
  const list = d.users
    .filter((u) => u.roles.includes("teacher") || u.roles.includes("head"))
    .filter((u) => (!q.trim() || u.name.includes(q.trim()) || u.loginId.includes(q.trim())) && (!group || String(u.group) === group) && (!role || u.roles.includes(role as Role)) && (!state || (state === "active") === u.active))
    .sort((a, b) => (a.group ?? 9) - (b.group ?? 9) || Number(b.roles.includes("head")) - Number(a.roles.includes("head")) || a.name.localeCompare(b.name, "ko"));
  const doReset = async (u: User) => {
    if (!window.confirm(`${u.name}(${u.loginId}) 계정의 비밀번호를 초기화할까요?`)) return;
    const r = await resetPassword(u.id);
    if (typeof r === "string") toast(r, "error");
    else setTemp({ id: u.loginId, pw: r.tempPassword });
  };
  return (
    <Page title="교사·계정 관리" sub="교사 등록, 담당 반 배정, 로그인 계정을 관리합니다">
      <section className="panel">
        <div className="row g8 wrap">
          <div className="input m grow" style={{ minWidth: 220 }}><Icon name="search" size={18} /><input placeholder="교사 이름, 아이디 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="교사 검색" /></div>
          <SelectBox label="그룹" value={group} onChange={setGroup}><option value="">그룹: 전체</option>{GROUPS.map((x) => <option key={x} value={x}>{x}부</option>)}</SelectBox>
          <SelectBox label="계정 상태" value={state} onChange={setState}><option value="active">활성</option><option value="inactive">비활성</option><option value="">상태: 전체</option></SelectBox>
          <SelectBox label="역할" value={role} onChange={setRole}><option value="">역할: 전체</option><option value="teacher">교사</option><option value="head">부장교사</option><option value="admin">일반 관리자</option><option value="super">최고 관리자</option></SelectBox>
          <Button variant="secondary" onClick={() => teacherFile.current?.click()}>Excel/CSV 일괄 등록</Button>
          <Button variant="outline" className="btn-line" onClick={() => download("교사_일괄등록_양식.csv", toCSV(TEACHER_TEMPLATE))}><Icon name="download" size={16} />양식 받기</Button>
          <Button onClick={() => setEdit("new")}><Icon name="plus" size={16} />교사 등록</Button>
          <input ref={teacherFile} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void readTeacherCsv(f); e.target.value = ""; }} />
        </div>
        <div className="tablewrap">
          <table className="tbl">
            <thead><tr><th>교사</th><th>아이디</th><th>전화번호</th><th>소속</th><th>담당 반</th><th>역할</th><th>계정</th><th>관리</th></tr></thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id}>
                  <td><span className="row g8"><PhotoAvatar name={u.name} photo={u.photo} size={32} /><strong className="sb">{u.name}</strong></span></td>
                  <td className="muted">{u.loginId}</td>
                  <td className="num">{u.phone || <span className="muted">-</span>}</td>
                  <td>{u.group}부</td>
                  <td>{u.roles.includes("head") && !d.assignments.some((a) => a.userId === u.id) ? "-" : teacherDuty(d, u, false).replace(/^부장교사 · /, "")}</td>
                  <td><span className="row g6">
                    <Badge tone="info">{u.roles.includes("head") ? "부장교사" : "교사"}</Badge>
                    {u.roles.includes("super") ? <Badge tone="warning">최고 관리자</Badge> : u.roles.includes("admin") ? <Badge tone="warning">일반 관리자</Badge> : null}
                  </span></td>
                  <td><Badge tone={u.active ? "success" : "neutral"}>{u.active ? "활성" : "비활성"}</Badge>{u.mustChangePassword && <span className="t-xs muted"> 임시 비밀번호</span>}</td>
                  <td><span className="row g6">
                    <Button variant="outline" size="s" disabled={!canManageAccount(me, u)} onClick={() => setEdit(u)}>수정</Button>
                    <Button variant="danger" size="s" disabled={!canResetPassword(me, u)} onClick={() => doReset(u)}>비밀번호 초기화</Button>
                    <RowMenu label={`${u.name} 더보기`} items={[
                      { icon: u.active ? "ban" : "checkCircle", label: u.active ? "비활성화" : "활성화", disabled: !canManageAccount(me, u), onSelect: () => { const e = setUserActive(u.id, !u.active); if (e) toast(e, "error"); } },
                      ...(canDelete ? [{ icon: "trash", label: "삭제", danger: true, disabled: u.roles.includes("owner") || u.id === me.id, onSelect: () => void doDelete(u) }] : []),
                    ]} />
                  </span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && <p className="empty">조건에 맞는 교사가 없습니다.</p>}
        </div>
        <Note icon="lock">비밀번호를 초기화하면 임시 비밀번호가 발급되며, 다음 로그인 시 변경이 필수입니다. 모든 내역은 감사 로그에 기록됩니다. 최고 관리자 계정은 관리자 계정 관리 화면의 권한 규칙을 따릅니다.</Note>
      </section>
      {edit && <TeacherForm user={edit === "new" ? null : edit} onClose={() => setEdit(null)} onTemp={(id, pw) => setTemp({ id, pw })} />}
      {temp && <TempPasswordModal loginId={temp.id} password={temp.pw} onClose={() => setTemp(null)} />}
      {importRows && <TeacherImportModal rows={importRows} onClose={() => setImportRows(null)} />}
    </Page>
  );
}

