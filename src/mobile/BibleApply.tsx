// 성경통독 공개 신청 페이지 (로그인 없음): /apply/bible
// 신청서를 넣기만 한다. 학생 명단이나 다른 사람의 신청서는 이 페이지에서 볼 수 없다.
import { useEffect, useState } from "react";
import { DEPT_TITLE, GRADES, GROUPS } from "../config/dept";
import { BIBLE_HOPE_MAX } from "../lib/bible";
import { formatPhone } from "../lib/phone";
import { bibleOpenRound, submitBible } from "../lib/store";
import type { BibleRound } from "../lib/types";
import { Button } from "../ui";
import { Phone } from "./Shell";

const CLASS_NOS = [1, 2, 3, 4, 5, 6, 7, 8];

export function BibleApply() {
  const [round, setRound] = useState<BibleRound | null | "error" | undefined>(undefined);
  const [name, setName] = useState("");
  const [groupNo, setGroupNo] = useState<number | null>(null);
  const [grade, setGrade] = useState<number | null>(null);
  const [classNo, setClassNo] = useState<number | null>(null);
  const [phone, setPhone] = useState("");
  const [hope, setHope] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    document.title = "성경통독 신청";
    void bibleOpenRound().then(setRound);
  }, []);

  const reset = () => { setName(""); setGroupNo(null); setGrade(null); setClassNo(null); setHope(""); setErr(null); setDone(null); };

  const submit = async () => {
    if (!round || round === "error") return;
    setBusy(true);
    const e = await submitBible(round.id, { name, groupNo, grade, classNo, phone, hope });
    setBusy(false);
    if (e) return setErr(e);
    setErr(null);
    setDone(name.trim());
  };

  const head = (
    <div className="col center g12" style={{ marginBottom: 8 }}>
      <img src="/logo.png" alt="" width={72} height={72} style={{ borderRadius: "50%" }} />
      <div className="col center g4">
        <span className="t-sm muted">{DEPT_TITLE}</span>
        <h1 className="t-2xl sb c-primary" style={{ textAlign: "center" }}>{round && round !== "error" ? round.title : "성경통독"} 신청</h1>
      </div>
    </div>
  );

  let body;
  if (round === undefined) body = <p className="empty">불러오는 중…</p>;
  else if (round === "error") body = <p className="empty">신청 페이지를 열지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>;
  else if (!round) body = <p className="empty">지금은 성경통독 신청 기간이 아닙니다.</p>;
  else if (done)
    body = (
      <div className="card col center g12" style={{ padding: 24, textAlign: "center" }}>
        <strong className="t-lg sb">{done} 어린이 신청이 접수되었습니다.</strong>
        <p className="t-sm muted">함께 말씀을 읽게 되어 기쁩니다. 자세한 안내는 담임 선생님께서 드릴 거예요.</p>
        <Button variant="secondary" onClick={reset}>다른 자녀도 신청하기</Button>
      </div>
    );
  else
    body = (
      <form className="col g16" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className="col g6">
          <span className="t-sm sb">아이 이름 <span className="c-error">*</span></span>
          <div className="input"><input value={name} maxLength={30} placeholder="예: 홍길동" onChange={(e) => setName(e.target.value)} /></div>
          <span className="t-xs muted">교회에 등록된 이름과 똑같이 적어 주세요. 이름이 다르면(별명, 오타, 띄어쓰기 등) 출석부의 아이와 연결되지 않습니다.</span>
        </label>
        <div className="note-box t-xs" style={{ background: "var(--canvas)", borderRadius: 12, padding: "12px 14px", lineHeight: 1.6 }}>
          <strong className="sb">새친구도 신청할 수 있어요.</strong> 아직 출석부에 등록되지 않은 아이라면 이름·예배(1부·2부)·학년·보호자 연락처만 적어 주세요. 반을 모르면 비워 두셔도 됩니다. 선생님께서 확인한 뒤 새친구로 등록하고 연락드릴게요.
        </div>
        <div className="col g6">
          <span className="t-sm sb">예배 <span className="c-error">*</span></span>
          <div className="row g8 wrap">
            {GROUPS.map((g) => (
              <button type="button" key={g} className={`chip${groupNo === g ? " on" : ""}`} aria-pressed={groupNo === g} onClick={() => setGroupNo(g)}>{g}부</button>
            ))}
          </div>
        </div>
        <div className="col g6">
          <span className="t-sm sb">학년 <span className="c-error">*</span></span>
          <div className="row g8 wrap">
            {GRADES.map((g) => (
              <button type="button" key={g} className={`chip${grade === g ? " on" : ""}`} aria-pressed={grade === g} onClick={() => setGrade(g)}>{g}학년</button>
            ))}
          </div>
        </div>
        <div className="col g6">
          <span className="t-sm sb">반 <span className="t-xs muted">(모르면 비워 두세요)</span></span>
          <div className="row g8 wrap">
            {CLASS_NOS.map((n) => (
              <button type="button" key={n} className={`chip${classNo === n ? " on" : ""}`} aria-pressed={classNo === n} onClick={() => setClassNo(classNo === n ? null : n)}>{n}반</button>
            ))}
          </div>
        </div>
        <label className="col g6">
          <span className="t-sm sb">보호자 연락처 <span className="c-error">*</span></span>
          <div className="input"><input inputMode="tel" autoComplete="tel" value={phone} placeholder="010-0000-0000" onChange={(e) => setPhone(formatPhone(e.target.value))} /></div>
        </label>
        <label className="col g6">
          <span className="t-sm sb">성경 통독에 기대하는 점</span>
          <textarea className="area" value={hope} maxLength={BIBLE_HOPE_MAX} placeholder={"예) 매일 성경 읽는 습관을 들이고 싶어요.\n예) 아이와 함께 말씀을 읽으며 하나님을 더 가까이 만나길 기대해요."} onChange={(e) => setHope(e.target.value)} />
        </label>
        {err && <p className="t-sm c-error" role="alert">{err}</p>}
        <Button type="submit" block disabled={busy}>{busy ? "신청하는 중…" : "신청하기"}</Button>
        <p className="t-xs muted" style={{ textAlign: "center" }}>입력한 정보는 성경통독 안내와 출석 관리에만 씁니다.</p>
      </form>
    );

  return (
    <Phone>
      <div className="col g16" style={{ padding: "40px 24px 32px", flex: 1 }}>
        {head}
        {body}
      </div>
    </Phone>
  );
}
