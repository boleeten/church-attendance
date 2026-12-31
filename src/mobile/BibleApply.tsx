// 성경통독 공개 신청 페이지 (로그인 없음): /apply/bible
// 신청서를 넣기만 한다. 학생 명단이나 다른 사람의 신청서는 이 페이지에서 볼 수 없다.
import { useEffect, useState } from "react";
import { GRADES, GROUPS } from "../config/dept";
import { BIBLE_HOPE_MAX, BIBLE_WORSHIP } from "../lib/bible";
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
  const [newFriend, setNewFriend] = useState(false);
  const [pledgeStudent, setPledgeStudent] = useState("");
  const [pledgeParent, setPledgeParent] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    document.title = "초등부 하루한장 성경통독 신청서";
    void bibleOpenRound().then(setRound);
  }, []);

  const reset = () => { setName(""); setGroupNo(null); setGrade(null); setNewFriend(false); setClassNo(null); setPhone(""); setHope(""); setPledgeStudent(""); setPledgeParent(""); setErr(null); setDone(null); };

  const submit = async () => {
    if (!round || round === "error") return;
    setBusy(true);
    const e = await submitBible(round.id, { name, groupNo, grade, newFriend, classNo, phone, hope, pledgeStudent, pledgeParent });
    setBusy(false);
    if (e) return setErr(e);
    setErr(null);
    setDone(name.trim());
  };

  const head = (
    <div className="col center g12" style={{ marginBottom: 8 }}>
      <img src="/logo.png" alt="" width={72} height={72} style={{ borderRadius: "50%" }} />
      <div className="col center g4">
        {round && round !== "error" && <span className="t-sm muted">{round.title}</span>}
        <h1 className="t-2xl sb c-primary" style={{ textAlign: "center", wordBreak: "keep-all" }}>주님의 교회 초등부 하루한장 성경통독 신청서</h1>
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
        {round.intro && <div className="card t-sm" style={{ padding: "16px 18px", whiteSpace: "pre-wrap", lineHeight: 1.7 }}>{round.intro}</div>}
        <div className="col g6">
          <span className="t-sm sb">몇 시 예배 <span className="c-error">*</span></span>
          <div className="col g8">
            {GROUPS.map((g) => (
              <button type="button" key={g} className={`chip${groupNo === g ? " on" : ""}`} style={{ justifyContent: "flex-start" }} aria-pressed={groupNo === g} onClick={() => setGroupNo(g)}>{BIBLE_WORSHIP[g] ?? `${g}부`}</button>
            ))}
          </div>
        </div>
        <div className="col g6">
          <span className="t-sm sb">학년 <span className="c-error">*</span></span>
          <div className="row g8 wrap">
            {GRADES.map((g) => (
              <button type="button" key={g} className={`chip${!newFriend && grade === g ? " on" : ""}`} aria-pressed={!newFriend && grade === g} onClick={() => { setGrade(g); setNewFriend(false); }}>{g}학년</button>
            ))}
            <button type="button" className={`chip${newFriend ? " on" : ""}`} aria-pressed={newFriend} onClick={() => { setNewFriend(true); setGrade(null); setClassNo(null); }}>새친구</button>
          </div>
        </div>
        {newFriend ? (
          <div className="note-box t-xs" style={{ background: "var(--canvas)", borderRadius: 12, padding: "12px 14px", lineHeight: 1.6 }}>
            <strong className="sb">새친구 신청</strong> 아직 출석부에 등록되지 않은 친구는 반을 고르지 않아도 됩니다. 아래에 보호자 연락처를 꼭 적어 주세요. 선생님께서 확인한 뒤 새친구로 등록하고 연락드릴게요.
          </div>
        ) : (
          <div className="col g6">
            <span className="t-sm sb">반 <span className="c-error">*</span></span>
            <div className="row g8 wrap">
              {CLASS_NOS.map((n) => (
                <button type="button" key={n} className={`chip${classNo === n ? " on" : ""}`} aria-pressed={classNo === n} onClick={() => setClassNo(n)}>{n}반</button>
              ))}
            </div>
          </div>
        )}
        <label className="col g6">
          <span className="t-sm sb">이름 <span className="c-error">*</span></span>
          <div className="input"><input value={name} maxLength={30} placeholder="예: 홍길동" onChange={(e) => setName(e.target.value)} /></div>
          <span className="t-xs muted">교회에 등록된 이름과 똑같이 적어 주세요. 이름이 다르면(별명, 오타, 띄어쓰기 등) 출석부의 친구와 연결되지 않습니다.</span>
        </label>
        {newFriend && (
          <label className="col g6">
            <span className="t-sm sb">보호자 연락처 <span className="c-error">*</span></span>
            <div className="input"><input inputMode="tel" autoComplete="tel" value={phone} placeholder="010-0000-0000" onChange={(e) => setPhone(formatPhone(e.target.value))} /></div>
          </label>
        )}
        <label className="col g6">
          <span className="t-sm sb">신청하게 된 동기는 무엇인가요 <span className="c-error">*</span></span>
          <textarea className="area" value={hope} maxLength={BIBLE_HOPE_MAX} placeholder={"예) 매일 성경 읽는 습관을 들이고 싶어요.\n예) 하나님을 더 가까이 알고 싶어요."} onChange={(e) => setHope(e.target.value)} />
        </label>
        <label className="col g6">
          <span className="t-sm sb">(학생) 다음과 같이 서약합니다. <span className="c-error">*</span></span>
          <span className="t-sm" style={{ lineHeight: 1.6 }}>나는 주빛 성경통독에 성실하게 참여하겠습니다.<br /><span className="muted">(학생이 학생의 이름을 적어 주세요.)</span></span>
          <div className="input"><input value={pledgeStudent} maxLength={30} placeholder="학생 이름" onChange={(e) => setPledgeStudent(e.target.value)} /></div>
        </label>
        <label className="col g6">
          <span className="t-sm sb">(부모님) 다음과 같이 서약합니다. <span className="c-error">*</span></span>
          <span className="t-sm" style={{ lineHeight: 1.6 }}>나는 자녀의 성경통독을 최선을 다해 돕겠습니다.<br /><span className="muted">예) 함께 통독한다. 자녀의 통독 시간을 확보한다. 통독이 밀리면 주말에 함께 통독한다.<br />(부모님께서 부모님의 성함을 적어 주세요.)</span></span>
          <div className="input"><input value={pledgeParent} maxLength={30} placeholder="부모님 성함" onChange={(e) => setPledgeParent(e.target.value)} /></div>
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
