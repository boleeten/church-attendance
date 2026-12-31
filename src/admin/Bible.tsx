// 관리자: 성경통독 신청 관리 (회차·신청서·출석부 학생 연결·신청서 CSV 받기)
import { useState } from "react";
import { BIBLE_INTRO_MAX, BIBLE_ROUNDS_PER_YEAR, dupKey, matchStudent, roundLabel } from "../lib/bible";
import { GROUPS } from "../config/dept";
import { fmtStamp } from "../lib/date";
import { toast } from "../lib/remote";
import { download, toCSV } from "../lib/stats";
import { autoLinkBibleApps, classLabel, deleteBibleRound, setBibleCanceled, deleteBibleApps, linkBibleApp, saveBibleRound, useData } from "../lib/store";
import type { BibleApp, BibleRound, Data, Student } from "../lib/types";
import { Badge, Button, Icon, Modal, Switch } from "../ui";
import { Page } from "./AdminApp";
import { SelectBox } from "./Manage";

const applyUrl = () => `${window.location.origin}/apply/bible`;
const stuLabel = (d: Data, s: Student) => {
  const c = d.classes.find((x) => x.id === s.classId);
  return `${s.name} · ${c ? classLabel(c) : "미배정"}${s.guardianPhone ? ` · ${s.guardianPhone.slice(-4)}` : ""}`;
};

export function Bible() {
  const d = useData();
  const rounds = d.bibleRounds ?? [];
  const [roundId, setRoundId] = useState(() => rounds.find((r) => r.open)?.id ?? rounds[0]?.id ?? "");
  const round = rounds.find((r) => r.id === roundId) ?? rounds[0];
  const [edit, setEdit] = useState<BibleRound | "new" | null>(null);
  const [show, setShow] = useState("");
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"apps" | "roster">("apps");

  const apps = (d.bibleApps ?? []).filter((a) => a.roundId === round?.id);
  const active = apps.filter((a) => !a.canceled);
  const keys = new Map<string, number>();
  active.forEach((a) => keys.set(dupKey(a), (keys.get(dupKey(a)) ?? 0) + 1));
  const linked = active.filter((a) => a.studentId).length;
  const rows = apps
    .filter((a) => (show === "canceled" ? a.canceled : show === "" ? true : !a.canceled && (show === "linked" ? a.studentId : show === "check" ? !a.studentId : (keys.get(dupKey(a)) ?? 0) > 1)))
    .filter((a) => !q || a.name.includes(q.trim()) || a.phone.replace(/\D/g, "").includes(q.replace(/\D/g, "") || "\u0000"))
    .slice()
    .reverse();
  const sorted = d.students.slice().sort((a, b) => a.name.localeCompare(b.name, "ko"));

  const copy = async () => {
    try { await navigator.clipboard.writeText(applyUrl()); toast("신청 페이지 주소를 복사했습니다."); }
    catch { toast(applyUrl()); }
  };
  const toggleOpen = async () => {
    if (!round) return;
    const err = await saveBibleRound({ ...round, open: !round.open });
    toast(err ?? (round.open ? "신청 받기를 닫았습니다." : `'${round.title}' 신청을 받습니다.`), err ? "error" : "info");
  };
  const auto = async () => {
    if (!round) return;
    const r = await autoLinkBibleApps(round.id);
    toast(r.error ?? (r.linked ? `${r.linked}건을 출석부 학생에 연결했습니다.` : "새로 연결할 수 있는 신청서가 없습니다. 남은 건은 직접 골라 주세요."), r.error ? "error" : "info");
  };
  const exportCsv = () => {
    if (!round) return;
    download(`${round.title}_신청.csv`, toCSV([
      ["신청일", "이름", "신청 예배", "신청 학년", "신청 반", "보호자 연락처", "신청 동기", "학생 서약", "부모님 서약", "출석부 학생", "지금 반", "상태"],
      ...apps.map((a) => {
        const s = d.students.find((x) => x.id === a.studentId);
        const c = s && d.classes.find((x) => x.id === s.classId);
        return [fmtStamp(a.createdAt), a.name, a.groupNo ? `${a.groupNo}부` : "", a.newFriend ? "새친구" : a.grade ?? "", a.classNo ?? "", a.phone, a.hope, a.pledgeStudent ?? "", a.pledgeParent ?? "", s?.name ?? "확인 필요", c ? classLabel(c) : "", a.canceled ? "취소됨" : "신청"];
      }),
    ]));
  };
  const toggleCancel = async (a: BibleApp) => {
    if (!a.canceled && !window.confirm(`${a.name} 신청을 취소로 표시할까요? 신청서는 남고, 명단과 인원에서만 빠집니다.`)) return;
    const err = await setBibleCanceled(a.id, !a.canceled);
    if (err) toast(err, "error");
  };
  const removeCanceled = async (a: BibleApp) => {
    if (!window.confirm(`${a.name} 신청서를 완전히 삭제할까요? 삭제하면 되돌릴 수 없습니다.`)) return;
    const err = await deleteBibleApps([a.id]);
    toast(err ?? "신청서를 삭제했습니다.", err ? "error" : undefined);
  };

  return (
    <Page title="성경통독 신청" sub="신청 페이지로 받은 신청서를 출석부 학생과 연결합니다" week={false}>
      <section className="panel col g12">
        <div className="row between wrap g8">
          <div className="row g8 wrap">
            {rounds.length > 0 && (
              <SelectBox label="회차" value={round?.id ?? ""} onChange={setRoundId}>
                {rounds.map((r) => <option key={r.id} value={r.id}>{roundLabel(r)}{r.open ? " (신청 받는 중)" : ""}</option>)}
              </SelectBox>
            )}
            {round && <Button variant="outline" size="s" onClick={() => setEdit(round)}>회차 고치기</Button>}
            <Button variant="secondary" size="s" onClick={() => setEdit("new")}><Icon name="plus" size={14} />새 회차</Button>
          </div>
          {round && <label className="row g8 sb t-sm" style={{ alignItems: "center" }}>{round.open ? "신청 받는 중" : "신청 닫힘"}<Switch on={round.open} onChange={() => void toggleOpen()} label="신청 받기" /></label>}
        </div>
        {round ? (
          <div className="row g8 wrap" style={{ alignItems: "center" }}>
            <span className="t-sm muted">신청 페이지</span>
            <code className="t-sm">{applyUrl()}</code>
            <Button variant="outline" size="s" onClick={() => void copy()}>주소 복사</Button>
            <a className="btn outline s" href="/apply/bible" target="_blank" rel="noreferrer">열어 보기</a>
            {!round.open && <span className="t-xs c-error">닫혀 있어서 지금은 신청을 받지 않습니다.</span>}
          </div>
        ) : (
          <p className="muted">아직 회차가 없습니다. '새 회차'로 만들어 주세요.</p>
        )}
      </section>

      {round && (
        <div className="seg" role="tablist" style={{ alignSelf: "flex-start" }}>
          <button type="button" role="tab" aria-selected={tab === "apps"} className={tab === "apps" ? "on" : ""} onClick={() => setTab("apps")}>신청서 관리 ({active.length})</button>
          <button type="button" role="tab" aria-selected={tab === "roster"} className={tab === "roster" ? "on" : ""} onClick={() => setTab("roster")}>신청자 명단 (반별)</button>
        </div>
      )}
      {round && tab === "roster" && <Roster d={d} apps={active} title={roundLabel(round)} />}
      {round && tab === "apps" && (
        <section className="panel col g12">
          <div className="row between wrap g8">
            <h2>신청 {apps.length}건 <span className="muted sb">· 연결 {linked} · 확인 필요 {apps.length - linked}</span></h2>
            <div className="row g8 wrap">
              <Button variant="secondary" size="s" disabled={linked === active.length} onClick={() => void auto()}>학생 자동 연결</Button>
              <Button variant="outline" size="s" disabled={!apps.length} onClick={exportCsv}><Icon name="download" size={14} />신청서 CSV 다운로드</Button>
            </div>
          </div>
          <div className="filter-row">
            <div className="input m" style={{ minWidth: 220 }}>
              <Icon name="search" size={16} />
              <input placeholder="이름, 연락처로 검색" value={q} onChange={(e) => setQ(e.target.value)} aria-label="신청서 검색" />
              {q && <button type="button" className="search-clear" aria-label="검색어 지우기" onClick={() => setQ("")}><Icon name="x" size={16} /></button>}
            </div>
            <SelectBox label="보기" value={show} onChange={setShow}>
              <option value="">보기: 전체</option>
              <option value="check">보기: 확인 필요</option>
              <option value="linked">보기: 연결됨</option>
              <option value="dup">보기: 중복 의심</option>
              <option value="canceled">보기: 취소됨</option>
            </SelectBox>
          </div>
          <div className="tablewrap">
            <table className="tbl">
              <thead><tr><th>신청일</th><th>이름</th><th>신청 부·학년·반</th><th>보호자 연락처</th><th>신청 동기</th><th>서약 (학생 / 부모님)</th><th>출석부 학생</th><th>관리</th></tr></thead>
              <tbody>
                {rows.map((a) => {
                  const m = a.studentId ? null : matchStudent(d, a, round);
                  const same = sorted.filter((s) => s.name.replace(/\s/g, "") === a.name.replace(/\s/g, ""));
                  return (
                    <tr key={a.id} style={a.canceled ? { opacity: 0.55 } : undefined}>
                      <td className="num t-sm">{fmtStamp(a.createdAt)}</td>
                      <td>
                        <div className="row g6 wrap"><strong className="sb">{a.name}</strong>{a.canceled ? <Badge>취소됨</Badge> : (keys.get(dupKey(a)) ?? 0) > 1 && <Badge tone="warning">중복 의심</Badge>}{a.source === "import" && <Badge>구글폼</Badge>}</div>
                      </td>
                      <td className="num">{a.groupNo ? `${a.groupNo}부 ` : ""}{a.newFriend ? <Badge tone="fresh">새친구</Badge> : a.grade ? `${a.grade}학년` : "-"}{a.classNo ? ` ${a.classNo}반` : ""}</td>
                      <td className="num">{a.phone || "-"}</td>
                      <td className="t-sm" style={{ minWidth: 180, maxWidth: 280, whiteSpace: "pre-wrap" }}>{a.hope || <span className="muted">-</span>}</td>
                      <td className="t-sm">{a.pledgeStudent || "-"} / {a.pledgeParent || "-"}</td>
                      <td>
                        <div className="col g4">
                          <SelectBox label={`${a.name} 연결할 학생`} value={a.studentId ?? ""} onChange={(v) => void linkBibleApp(a.id, v || null).then((err) => err && toast(err, "error"))}>
                            <option value="">확인 필요 (연결 안 함)</option>
                            {same.map((s) => <option key={s.id} value={s.id}>{stuLabel(d, s)} (이름 같음)</option>)}
                            {sorted.filter((s) => !same.includes(s)).map((s) => <option key={s.id} value={s.id}>{stuLabel(d, s)}</option>)}
                          </SelectBox>
                          {m && !a.canceled && <span className="t-xs muted">{m.student ? `추천: ${stuLabel(d, m.student)} (${m.why})` : m.why}</span>}
                        </div>
                      </td>
                      <td><Button variant="outline" size="s" className={a.canceled ? undefined : "btn-del"} onClick={() => void toggleCancel(a)}>{a.canceled ? "취소 풀기" : "신청 취소"}</Button>{a.canceled && <Button variant="outline" size="s" className="btn-del" style={{ marginLeft: 6 }} onClick={() => void removeCanceled(a)}>삭제</Button>}</td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={8} className="empty">{apps.length ? "조건에 맞는 신청서가 없습니다." : "아직 신청서가 없습니다."}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {edit && <RoundEditor round={edit === "new" ? null : edit} year={d.settings.year} onClose={(id) => { if (id) setRoundId(id); setEdit(null); }} />}
    </Page>
  );
}

function RoundEditor({ round, year, onClose }: { round: BibleRound | null; year: number; onClose: (id?: string) => void }) {
  const d = useData();
  const [title, setTitle] = useState(round?.title ?? `${year}년 주빛`);
  const [y, setY] = useState(String(round?.year ?? year));
  const used = (yy: number) => (d.bibleRounds ?? []).filter((r) => r.year === yy && r.id !== round?.id).map((r) => r.no ?? 1);
  const [no, setNo] = useState(String(round?.no ?? (Array.from({ length: BIBLE_ROUNDS_PER_YEAR }, (_, i) => i + 1).find((n) => !used(year).includes(n)) ?? 1)));
  const [open, setOpen] = useState(round?.open ?? false);
  const [intro, setIntro] = useState(round?.intro ?? "");
  const [err, setErr] = useState<string | null>(null);
  const count = round ? (d.bibleApps ?? []).filter((a) => a.roundId === round.id).length : 0;
  const save = async () => {
    const n = parseInt(y, 10);
    if (!(n >= 2000 && n <= 2100)) return setErr("학년도를 숫자로 입력해 주세요. 예: 2027");
    const before = new Set((d.bibleRounds ?? []).map((r) => r.id));
    const e = await saveBibleRound({ id: round?.id, title, year: n, no: Number(no), intro, open });
    if (e) return setErr(e);
    onClose(round?.id ?? (d.bibleRounds ?? []).find((r) => !before.has(r.id))?.id);
  };
  const del = async () => {
    if (!round || !window.confirm(`'${round.title}' 회차와 신청서 ${count}건을 모두 지울까요? 되돌릴 수 없습니다.`)) return;
    const e = await deleteBibleRound(round.id);
    if (e) return setErr(e);
    onClose("");
  };
  return (
    <Modal title={round ? "회차 고치기" : "새 회차"} onClose={() => onClose()} footer={
      <div className="row between grow">
        {round ? <Button variant="outline" className="btn-del" onClick={() => void del()}>회차 삭제</Button> : <span />}
        <div className="row g8"><Button variant="secondary" onClick={() => onClose()}>취소</Button><Button onClick={() => void save()}>저장</Button></div>
      </div>
    }>
      <div className="col g12">
        <div className="field"><label>회차 이름</label><div className="input m"><input value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} /></div></div>
        <div className="field"><label>학년도</label><div className="input m"><input inputMode="numeric" value={y} onChange={(e) => setY(e.target.value)} /></div>
          </div>
        <div className="field"><label>회차 (1년에 최대 {BIBLE_ROUNDS_PER_YEAR}회)</label>
          <SelectBox label="회차" value={no} onChange={setNo}>
            {Array.from({ length: BIBLE_ROUNDS_PER_YEAR }, (_, i) => i + 1).map((n) => <option key={n} value={String(n)}>{n}회차{used(parseInt(y, 10)).includes(n) ? " (이미 있음)" : ""}</option>)}
          </SelectBox>
          <span className="t-xs muted">신청서의 학년을 이 학년도 기준으로 보고, 지금 학년으로 바꿔 학생을 찾습니다.</span></div>
        <div className="field"><label>신청 페이지 안내문</label>
          <textarea className="area" rows={8} value={intro} maxLength={BIBLE_INTRO_MAX} placeholder={"예) 샬롬~~~\n기간 : 8. 31(월) ~ 12. 12(토) / 총 85일\n내용 : 하루 한 장 말씀 읽기\n본문 : 사사기, 룻기, 잠언\n문의 : 담당 선생님 (연락처)"} onChange={(e) => setIntro(e.target.value)} />
          <span className="t-xs muted">신청 페이지 맨 위에 그대로(줄바꿈 포함) 보입니다. 기간·본문·신청 기한·문의처를 적어 주세요.</span></div>
        <div className="row between g8" style={{ alignItems: "center" }}><span className="t-sm">신청 받기 <span className="muted">(켜면 다른 회차는 닫힙니다)</span></span><Switch on={open} onChange={setOpen} label="신청 받기" /></div>
        {err && <p className="t-sm c-error" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}

/** 신청자 명단: 연결된 학생을 지금 반별로, 연결 안 된 신청서는 따로 */
function Roster({ d, apps: all, title }: { d: Data; apps: BibleApp[]; title: string }) {
  const [grp, setGrp] = useState("");
  const inGroup = (a: BibleApp) => {
    if (!grp) return true;
    const s = a.studentId ? d.students.find((x) => x.id === a.studentId) : undefined;
    const c = s ? d.classes.find((x) => x.id === s.classId) : undefined;
    return String(c ? c.group : a.groupNo ?? "") === grp;
  };
  const apps = all.filter(inGroup);
  const seen = new Set<string>();
  const linked: { s: Student; a: BibleApp }[] = [];
  apps.forEach((a) => {
    const s = a.studentId ? d.students.find((x) => x.id === a.studentId) : undefined;
    if (s && !seen.has(s.id)) { seen.add(s.id); linked.push({ s, a }); }
  });
  const unlinked = apps.filter((a) => !a.studentId || !d.students.some((x) => x.id === a.studentId));
  const byClass = d.classes
    .map((c) => ({ c, list: linked.filter((x) => x.s.classId === c.id).sort((p, q) => p.s.name.localeCompare(q.s.name, "ko")) }))
    .filter((x) => x.list.length);
  const noClass = linked.filter((x) => !d.classes.some((c) => c.id === x.s.classId));
  const groups = [...new Set(byClass.map((x) => x.c.group))];
  const exportCsv = () => download(`${title}_${grp ? `${grp}부_` : ""}신청자명단.csv`, toCSV([
    ["부", "학년", "반", "이름", "보호자 연락처", "신청 동기"],
    ...byClass.flatMap(({ c, list }) => list.map(({ s, a }) => [`${c.group}부`, c.grade, c.no, s.name, s.guardianPhone || a.phone, a.hope])),
    ...noClass.map(({ s, a }) => ["", "", "미배정", s.name, s.guardianPhone || a.phone, a.hope]),
    ...unlinked.map((a) => [a.groupNo ? `${a.groupNo}부` : "", a.newFriend ? "새친구" : a.grade ?? "", "확인 필요", a.name, a.phone, a.hope]),
  ]));
  return (
    <section className="panel col g16">
      <div className="row between wrap g8">
        <div className="row g12 wrap" style={{ alignItems: "center" }}>
        <SelectBox label="예배" value={grp} onChange={setGrp}>
          <option value="">예배: 전체</option>
          {GROUPS.map((g) => <option key={g} value={String(g)}>{g}부</option>)}
        </SelectBox>
        <h2>신청자 {linked.length + unlinked.length}명 <span className="muted sb">· {groups.map((g) => `${g}부 ${byClass.filter((x) => x.c.group === g).reduce((n, x) => n + x.list.length, 0)}명`).join(" · ")}{unlinked.length ? ` · 확인 필요 ${unlinked.length}명` : ""}</span></h2>
        </div>
        <Button variant="outline" size="s" disabled={!linked.length && !unlinked.length} onClick={exportCsv}><Icon name="download" size={14} />명단 CSV 다운로드</Button>
      </div>
      {!linked.length && !unlinked.length && <p className="empty">{grp ? `${grp}부 신청자가 없습니다.` : "아직 신청자가 없습니다."}</p>}
      {(linked.length > 0 || unlinked.length > 0) && (
        <div className="tablewrap roster-wrap">
          <table className="tbl roster-tbl">
            <thead><tr><th style={{ width: 56 }}>번호</th><th>이름</th><th>보호자 연락처</th><th>신청 동기</th><th>신청일</th></tr></thead>
            <tbody>
              {byClass.flatMap(({ c, list }) => [
                <tr key={`c${c.id}`} className="roster-group"><td colSpan={5}>{classLabel(c)} <span className="muted">· {list.length}명</span></td></tr>,
                ...list.map(({ s, a }, k) => <RosterRow key={s.id} no={k + 1} name={s.name} phone={s.guardianPhone || a.phone} a={a} />),
              ])}
              {noClass.length > 0 && [
                <tr key="none" className="roster-group"><td colSpan={5}>반 미배정 <span className="muted">· {noClass.length}명</span></td></tr>,
                ...noClass.map(({ s, a }, k) => <RosterRow key={s.id} no={k + 1} name={s.name} phone={s.guardianPhone || a.phone} a={a} />),
              ]}
              {unlinked.length > 0 && [
                <tr key="check" className="roster-group roster-check"><td colSpan={5}>확인 필요 (출석부와 연결 안 됨) <span className="muted">· {unlinked.length}명 · '신청서 관리'에서 학생을 고르면 반으로 옮겨집니다</span></td></tr>,
                ...unlinked.map((a, k) => <RosterRow key={a.id} no={k + 1} name={`${a.name}${a.newFriend ? ` (${a.groupNo ? `${a.groupNo}부 ` : ""}새친구)` : a.grade ? ` (${a.groupNo ? `${a.groupNo}부 ` : ""}${a.grade}학년)` : ""}`} phone={a.phone} a={a} />),
              ]}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function RosterRow({ no, name, phone, a }: { no: number; name: string; phone: string; a: BibleApp }) {
  return (
    <tr>
      <td className="num muted">{no}</td>
      <td className="sb">{name}</td>
      <td className="num">{phone || "-"}</td>
      <td className="t-sm" style={{ minWidth: 180, maxWidth: 360, whiteSpace: "pre-wrap" }}>{a.hope || <span className="muted">-</span>}</td>
      <td className="num t-sm">{fmtStamp(a.createdAt)}</td>
    </tr>
  );
}
