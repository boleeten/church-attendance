// 관리자: 성경통독 신청 관리 (회차·신청서·출석부 학생 연결·구글폼 응답 가져오기)
import { useRef, useState } from "react";
import { BIBLE_ROUNDS_PER_YEAR, dupKey, matchStudent, parseFormRows, roundLabel } from "../lib/bible";
import { fmtStamp } from "../lib/date";
import { toast } from "../lib/remote";
import { download, parseCSV, toCSV } from "../lib/stats";
import { autoLinkBibleApps, classLabel, deleteBibleApps, deleteBibleRound, importBibleApps, linkBibleApp, saveBibleRound, useData } from "../lib/store";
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
  const file = useRef<HTMLInputElement>(null);

  const apps = (d.bibleApps ?? []).filter((a) => a.roundId === round?.id);
  const keys = new Map<string, number>();
  apps.forEach((a) => keys.set(dupKey(a), (keys.get(dupKey(a)) ?? 0) + 1));
  const linked = apps.filter((a) => a.studentId).length;
  const rows = apps
    .filter((a) => (show === "linked" ? a.studentId : show === "check" ? !a.studentId : show === "dup" ? (keys.get(dupKey(a)) ?? 0) > 1 : true))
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
  const importCsv = async (f: File) => {
    if (!round) return;
    const list = parseFormRows(parseCSV(await f.text()), round.id);
    if (!list.length) return toast("이름 칸이 있는 구글폼 응답 CSV가 아닙니다. 구글 시트에서 '파일 › 다운로드 › CSV'로 받은 파일을 올려 주세요.", "error");
    if (!window.confirm(`'${round.title}'에 신청서 ${list.length}건을 가져올까요? 같은 아이가 이미 있으면 하나로 합칩니다.`)) return;
    const r = await importBibleApps(round.id, list);
    toast(r.error ?? `새로 ${r.added}건, 합친 중복 ${r.merged}건. 학생 연결 ${r.linked}건 (남은 건은 '확인 필요'에서 골라 주세요).`, r.error ? "error" : "info");
  };
  const exportCsv = () => {
    if (!round) return;
    download(`${round.title}_신청.csv`, toCSV([
      ["신청일", "이름", "신청 부", "신청 학년", "신청 반", "보호자 연락처", "기대하는 점", "출석부 학생", "지금 반", "들어온 곳"],
      ...apps.map((a) => {
        const s = d.students.find((x) => x.id === a.studentId);
        const c = s && d.classes.find((x) => x.id === s.classId);
        return [fmtStamp(a.createdAt), a.name, a.groupNo ? `${a.groupNo}부` : "", a.grade ?? "", a.classNo ?? "", a.phone, a.hope, s?.name ?? "확인 필요", c ? classLabel(c) : "", a.source === "import" ? "구글폼" : "신청 페이지"];
      }),
    ]));
  };
  const remove = async (a: BibleApp) => {
    if (!window.confirm(`${a.name} 신청서를 지울까요? 되돌릴 수 없습니다.`)) return;
    const err = await deleteBibleApps([a.id]);
    if (err) toast(err, "error");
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
          <button type="button" role="tab" aria-selected={tab === "apps"} className={tab === "apps" ? "on" : ""} onClick={() => setTab("apps")}>신청서 관리 ({apps.length})</button>
          <button type="button" role="tab" aria-selected={tab === "roster"} className={tab === "roster" ? "on" : ""} onClick={() => setTab("roster")}>신청자 명단 (반별)</button>
        </div>
      )}
      {round && tab === "roster" && <Roster d={d} apps={apps} title={roundLabel(round)} />}
      {round && tab === "apps" && (
        <section className="panel col g12">
          <div className="row between wrap g8">
            <h2>신청 {apps.length}건 <span className="muted sb">· 연결 {linked} · 확인 필요 {apps.length - linked}</span></h2>
            <div className="row g8 wrap">
              <Button variant="secondary" size="s" disabled={linked === apps.length} onClick={() => void auto()}>학생 자동 연결</Button>
              <Button variant="outline" size="s" onClick={() => file.current?.click()}>구글폼 응답 가져오기</Button>
              <Button variant="outline" size="s" disabled={!apps.length} onClick={exportCsv}><Icon name="download" size={14} />Excel 다운로드</Button>
              <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ""; }} />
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
            </SelectBox>
          </div>
          <div className="tablewrap">
            <table className="tbl">
              <thead><tr><th>신청일</th><th>이름</th><th>신청 부·학년·반</th><th>보호자 연락처</th><th>기대하는 점</th><th>출석부 학생</th><th>관리</th></tr></thead>
              <tbody>
                {rows.map((a) => {
                  const m = a.studentId ? null : matchStudent(d, a, round);
                  const same = sorted.filter((s) => s.name.replace(/\s/g, "") === a.name.replace(/\s/g, ""));
                  return (
                    <tr key={a.id}>
                      <td className="num t-sm">{fmtStamp(a.createdAt)}</td>
                      <td>
                        <div className="row g6 wrap"><strong className="sb">{a.name}</strong>{(keys.get(dupKey(a)) ?? 0) > 1 && <Badge tone="warning">중복 의심</Badge>}{a.source === "import" && <Badge>구글폼</Badge>}</div>
                      </td>
                      <td className="num">{a.groupNo ? `${a.groupNo}부 ` : ""}{a.grade ? `${a.grade}학년` : "-"}{a.classNo ? ` ${a.classNo}반` : ""}</td>
                      <td className="num">{a.phone || "-"}</td>
                      <td className="t-sm" style={{ minWidth: 180, maxWidth: 280, whiteSpace: "pre-wrap" }}>{a.hope || <span className="muted">-</span>}</td>
                      <td>
                        <div className="col g4">
                          <SelectBox label={`${a.name} 연결할 학생`} value={a.studentId ?? ""} onChange={(v) => void linkBibleApp(a.id, v || null).then((err) => err && toast(err, "error"))}>
                            <option value="">확인 필요 (연결 안 함)</option>
                            {same.map((s) => <option key={s.id} value={s.id}>★ {stuLabel(d, s)}</option>)}
                            {sorted.filter((s) => !same.includes(s)).map((s) => <option key={s.id} value={s.id}>{stuLabel(d, s)}</option>)}
                          </SelectBox>
                          {m && <span className="t-xs muted">{m.student ? `추천: ${stuLabel(d, m.student)} (${m.why})` : m.why}</span>}
                        </div>
                      </td>
                      <td><Button variant="outline" size="s" className="btn-del" onClick={() => void remove(a)}><Icon name="trash" size={14} />삭제</Button></td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={7} className="empty">{apps.length ? "조건에 맞는 신청서가 없습니다." : "아직 신청서가 없습니다."}</td></tr>}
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
  const [err, setErr] = useState<string | null>(null);
  const count = round ? (d.bibleApps ?? []).filter((a) => a.roundId === round.id).length : 0;
  const save = async () => {
    const n = parseInt(y, 10);
    if (!(n >= 2000 && n <= 2100)) return setErr("학년도를 숫자로 입력해 주세요. 예: 2027");
    const before = new Set((d.bibleRounds ?? []).map((r) => r.id));
    const e = await saveBibleRound({ id: round?.id, title, year: n, no: Number(no), open });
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
          <span className="t-xs muted">신청서의 학년을 이 학년도 기준으로 보고, 지금 학년으로 바꿔 학생을 찾습니다. 예전 구글폼(2025년 1월)은 2025로 두세요.</span></div>
        <div className="row between g8" style={{ alignItems: "center" }}><span className="t-sm">신청 받기 <span className="muted">(켜면 다른 회차는 닫힙니다)</span></span><Switch on={open} onChange={setOpen} label="신청 받기" /></div>
        {err && <p className="t-sm c-error" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}

/** 신청자 명단: 연결된 학생을 지금 반별로, 연결 안 된 신청서는 따로 */
function Roster({ d, apps, title }: { d: Data; apps: BibleApp[]; title: string }) {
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
  const exportCsv = () => download(`${title}_신청자명단.csv`, toCSV([
    ["부", "학년", "반", "이름", "보호자 연락처", "기대하는 점"],
    ...byClass.flatMap(({ c, list }) => list.map(({ s, a }) => [`${c.group}부`, c.grade, c.no, s.name, s.guardianPhone || a.phone, a.hope])),
    ...noClass.map(({ s, a }) => ["", "", "미배정", s.name, s.guardianPhone || a.phone, a.hope]),
    ...unlinked.map((a) => [a.groupNo ? `${a.groupNo}부` : "", a.grade ?? "", "확인 필요", a.name, a.phone, a.hope]),
  ]));
  return (
    <section className="panel col g16">
      <div className="row between wrap g8">
        <h2>신청자 {linked.length + unlinked.length}명 <span className="muted sb">· {groups.map((g) => `${g}부 ${byClass.filter((x) => x.c.group === g).reduce((n, x) => n + x.list.length, 0)}명`).join(" · ")}{unlinked.length ? ` · 확인 필요 ${unlinked.length}명` : ""}</span></h2>
        <Button variant="outline" size="s" disabled={!linked.length && !unlinked.length} onClick={exportCsv}><Icon name="download" size={14} />명단 Excel</Button>
      </div>
      {!linked.length && !unlinked.length && <p className="empty">아직 신청자가 없습니다.</p>}
      <div className="bible-roster">
        {byClass.map(({ c, list }) => (
          <div key={c.id} className="card pad col g8">
            <div className="row between"><strong className="sb">{classLabel(c)}</strong><span className="t-sm muted">{list.length}명</span></div>
            <div className="row g6 wrap">{list.map(({ s }) => <Badge key={s.id} tone="info">{s.name}</Badge>)}</div>
          </div>
        ))}
        {noClass.length > 0 && (
          <div className="card pad col g8">
            <div className="row between"><strong className="sb">반 미배정</strong><span className="t-sm muted">{noClass.length}명</span></div>
            <div className="row g6 wrap">{noClass.map(({ s }) => <Badge key={s.id}>{s.name}</Badge>)}</div>
          </div>
        )}
        {unlinked.length > 0 && (
          <div className="card pad col g8">
            <div className="row between"><strong className="sb">확인 필요 (출석부와 연결 안 됨)</strong><span className="t-sm muted">{unlinked.length}명</span></div>
            <div className="row g6 wrap">{unlinked.map((a) => <Badge key={a.id} tone="warning">{a.name}{a.grade ? ` · ${a.groupNo ? `${a.groupNo}부 ` : ""}${a.grade}학년` : ""}</Badge>)}</div>
            <span className="t-xs muted">'신청서 관리'에서 학생을 골라 연결하면 반 명단으로 옮겨집니다.</span>
          </div>
        )}
      </div>
    </section>
  );
}
