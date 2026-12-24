import { useState } from "react";
import { useCareLog } from "../lib/careLog";
import { fmtStamp } from "../lib/date";
import { CARE_FIELDS, type CareLog } from "../lib/types";
import { Button } from ".";

/** 학생 상세의 양육일지. 항목마다 눌러서 펼친다 (처음에는 내용이 있는 첫 항목만 펼침) */
export function CareLogSection({ studentId }: { studentId: string }) {
  const { log, error } = useCareLog(studentId);
  return (
    <section className="col g8 care-log">
      <h3 className="t-base b">양육일지</h3>
      {log === undefined && <p className="muted">불러오는 중…</p>}
      {log === null && <p className="muted">{error ? `양육일지를 불러오지 못했습니다. (${error})` : "등록된 양육일지가 없습니다."}</p>}
      {log && <CareLogBody log={log} />}
    </section>
  );
}

function CareLogBody({ log }: { log: CareLog }) {
  const filled = CARE_FIELDS.filter(([k]) => log[k].trim());
  const [open, setOpen] = useState<Set<string>>(() => new Set(filled.slice(0, 1).map(([k]) => k)));
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const allOpen = filled.length > 0 && filled.every(([k]) => open.has(k));
  return (
    <div className="col g8">
      <div className="care-meta">
        <span><span className="muted">학교</span> {log.school || "-"}</span>
        <span><span className="muted">작성 당시 소속</span> {log.classLabel || "-"}</span>
        <span><span className="muted">작성 당시 교사</span> {log.teacherLabel || "-"}</span>
      </div>
      {filled.length > 1 && (
        <Button variant="outline" size="s" className="care-all" onClick={() => setOpen(allOpen ? new Set() : new Set(filled.map(([k]) => k)))}>
          <span className={`care-caret${allOpen ? " open" : ""}`} aria-hidden>▾</span>{allOpen ? "모두 접기" : "모두 펼치기"}
        </Button>
      )}
      {CARE_FIELDS.map(([k, label]) => {
        const text = log[k].trim();
        const isOpen = open.has(k);
        return (
          <div key={k} className={`card care-item${text ? "" : " empty"}`}>
            <button type="button" className="care-head" aria-expanded={isOpen} disabled={!text} onClick={() => toggle(k)}>
              <strong className="sb">{label}</strong>
              {text ? <span className={`care-caret${isOpen ? " open" : ""}`} aria-hidden>▾</span> : <span className="t-xs muted">내용 없음</span>}
            </button>
            {text && isOpen && <p className="care-text">{text}</p>}
          </div>
        );
      })}
      <span className="t-xs muted">{fmtStamp(log.updatedAt)} 등록</span>
    </div>
  );
}
