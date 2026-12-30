// 교사 앱과 관리자 휴대폰 화면이 함께 쓰는 캘린더 조각
import { useRef, useState, type ReactNode } from "react";
import { dayTitle, eventsOn, monthEvents, monthOf, monthWeeks, periodText, seriesText, tagOf, timeText } from "../lib/calendar";
import { fmtStamp, todayISO, ym } from "../lib/date";
import { toast } from "../lib/remote";
import { addEventComment, deleteEventComment, EVENT_COMMENT_MAX, replyEvent, useData, useMe } from "../lib/store";
import type { CalendarEvent, Data, ReplyAnswer } from "../lib/types";
import { Icon } from ".";
import { Linkified } from "./MessageBody";

export function EventTag({ id }: { id: string }) {
  const t = tagOf(id);
  return <span className="ev-tag" style={{ background: t.bg, color: t.fg }}>{t.label}</span>;
}

/** 좌우로 쓸어 넘기기 */
export function useSwipe(go: (n: 1 | -1) => void) {
  const from = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => { from.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = from.current;
      from.current = null;
      if (!s) return;
      const dx = e.changedTouches[0].clientX - s.x;
      const dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    },
  };
}

export function PeriodNav({ title, onMove, onToday, unit }: { title: string; onMove: (n: 1 | -1) => void; onToday: () => void; unit: "달" | "주" }) {
  return (
    <div className="row between cal-nav">
      <button type="button" className="icon-btn" aria-label={`이전 ${unit}`} onClick={() => onMove(-1)}><Icon name="left" size={16} /></button>
      <strong className="t-lg b" aria-live="polite">{title}</strong>
      <div className="row g4">
        <button type="button" className="btn s secondary" onClick={onToday}>오늘</button>
        <button type="button" className="icon-btn" aria-label={`다음 ${unit}`} onClick={() => onMove(1)}><Icon name="right" size={16} /></button>
      </div>
    </div>
  );
}

/** 휴대폰용 월 달력: 일정 있는 날에 색 점 */
export function MonthDots({ d, month, picked, onPick, onMonth }: { d: Data; month: string; picked: string; onPick: (day: string) => void; onMonth: (n: 1 | -1) => void }) {
  const today = todayISO();
  const swipe = useSwipe(onMonth);
  return (
    <div className="card cal-dots" {...swipe}>
      <div className="cal-wd" aria-hidden="true">{["일", "월", "화", "수", "목", "금", "토"].map((w) => <span key={w}>{w}</span>)}</div>
      {monthWeeks(month).map((week) => (
        <div key={week[0]} className="cal-dots-week">
          {week.map((day, i) => {
            const list = eventsOn(d, day);
            return (
              <button key={day} type="button" className={`cal-dot-day ${monthOf(day) === month ? "" : "out"} ${day === picked ? "on" : ""} ${day === today ? "today" : ""} ${i === 0 ? "sun" : ""}`}
                aria-pressed={day === picked} aria-label={`${dayTitle(day)}${day === today ? ", 오늘" : ""}, 일정 ${list.length}개`} onClick={() => onPick(day)}>
                <span className="num">{ym(day).d}</span>
                <span className="cal-dot-row">{list.slice(0, 3).map((e) => <i key={e.id} style={{ background: tagOf(e.category).fg }} />)}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function EventRow({ e, onOpen, hint }: { e: CalendarEvent; onOpen: () => void; hint?: string }) {
  return (
    <button type="button" className="ev-row" onClick={onOpen}>
      <i style={{ background: tagOf(e.category).fg }} />
      <span className="col g4 grow">
        <strong className="sb">{e.title}</strong>
        <span className="t-xs muted">{e.startDate !== e.endDate ? `${periodText(e)} · ` : ""}{timeText(e)}{e.place ? ` · ${e.place}` : ""}{e.seriesId ? ` · ${seriesText(e)}` : ""}</span>
        {hint && <span className="t-xs sb c-primary">{hint}</span>}
      </span>
      <EventTag id={e.category} />
    </button>
  );
}

/** 한 달 일정 전체 목록. 지난 일정은 흐리게 보인다 */
export function MonthList({ d, month, onOpen }: { d: Data; month: string; onOpen: (e: CalendarEvent, at: DOMRect) => void }) {
  const list = monthEvents(d, month);
  const today = todayISO();
  return (
    <div className="card list">
      {list.length === 0 && <p className="muted" style={{ textAlign: "center", padding: 16 }}>{+month.slice(5)}월에 등록된 일정이 없습니다.</p>}
      {list.map((e) => {
        const now = e.startDate <= today && e.endDate >= today;
        return (
          <button key={e.id} type="button" className={`ev-home ${e.endDate < today ? "past" : ""}`} onClick={(x) => onOpen(e, x.currentTarget.getBoundingClientRect())}>
            <span className="ev-home-day">{now ? "오늘" : dayTitle(e.startDate).replace(monthOf(e.startDate) === month ? /^\d+월 / : / \(.\)$/, "")}</span>
            <span className="col g2 grow" style={{ minWidth: 0 }}>
              <strong className="sb ellipsis">{e.title}</strong>
              <span className="t-xs muted ellipsis">{e.startDate !== e.endDate ? `${dayTitle(e.endDate)}까지 · ` : ""}{timeText(e)}{e.place ? ` · ${e.place}` : ""}</span>
            </span>
            <EventTag id={e.category} />
          </button>
        );
      })}
    </div>
  );
}

export function EventInfo({ e, children }: { e: CalendarEvent; children?: ReactNode }) {
  return (
    <div className="col g16">
      <div className="col g8" style={{ alignItems: "flex-start" }}>
        <EventTag id={e.category} />
        <h2 className="t-lg b" style={{ overflowWrap: "anywhere" }}>{e.title}</h2>
      </div>
      <div className="col g10">
        <span className="row g8"><Icon name="calendarPlain" size={18} />{periodText(e)}</span>
        <span className="row g8"><Icon name="clock" size={18} />{timeText(e)}</span>
        {e.seriesId && <span className="row g8"><Icon name="repeat" size={18} />{seriesText(e)}</span>}
        {e.place && <span className="row g8"><Icon name="pin" size={18} />{e.place}</span>}
      </div>
      {e.memo && <p className="ev-memo"><Linkified text={e.memo} /></p>}
      {children}
    </div>
  );
}


const ANSWERS: [ReplyAnswer, string][] = [["yes", "참석"], ["no", "불참"], ["maybe", "확인 중"]];

/**
 * 일정 아래: 참석 확인 요청이면 참석·불참·확인 중 답변, 그리고 댓글.
 * admin 이면 답변한 사람 이름과 아직 답하지 않은 교사 수까지 보여 준다.
 */
export function EventResponses({ e, admin }: { e: CalendarEvent; admin?: boolean }) {
  const d = useData();
  const me = useMe();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const replies = (d.eventReplies ?? []).filter((r) => r.eventId === e.id);
  const comments = (d.eventComments ?? []).filter((c) => c.eventId === e.id);
  const mine = replies.find((r) => r.userId === me?.id)?.answer;
  const isAdmin = !!me?.roles.some((r) => r === "admin" || r === "super");
  const nameOf = (id: string) => d.users.find((u) => u.id === id)?.name ?? "알 수 없음";
  // 답해야 할 사람: 활성 교사·부장교사
  const pool = d.users.filter((u) => u.active && u.roles.some((r) => r === "teacher" || r === "head"));
  const waiting = pool.filter((u) => !replies.some((r) => r.userId === u.id));
  const answer = async (a: ReplyAnswer) => {
    const err = await replyEvent(e.id, a);
    if (err) toast(err, "error");
  };
  const send = async () => {
    if (busy) return;
    setBusy(true);
    const err = await addEventComment(e.id, text);
    setBusy(false);
    if (err) return toast(err, "error");
    setText("");
  };
  return (
    <div className="col g16 ev-resp">
      {e.rsvp && (
        <section className="col g10">
          <div className="row between">
            <h3 className="t-base b">참석 확인</h3>
            <span className="t-xs muted">{ANSWERS.map(([a, l]) => `${l} ${replies.filter((r) => r.answer === a).length}`).join(" · ")}</span>
          </div>
          <div className="ev-rsvp" role="radiogroup" aria-label="참석 답변">
            {ANSWERS.map(([a, l]) => (
              <button key={a} type="button" role="radio" aria-checked={mine === a} className={`ev-rsvp-btn ${a} ${mine === a ? "on" : ""}`} onClick={() => void answer(a)}>{l}</button>
            ))}
          </div>
          {mine && <span className="t-xs muted">같은 답을 한 번 더 누르면 답변이 취소됩니다.</span>}
          {(admin || isAdmin) && (
            <div className="col g6 t-sm">
              {ANSWERS.map(([a, l]) => {
                const names = replies.filter((r) => r.answer === a).map((r) => nameOf(r.userId));
                return names.length ? <div key={a}><strong className="sb">{l} {names.length}</strong> <span className="muted">{names.join(", ")}</span></div> : null;
              })}
              <div><strong className="sb">미응답 {waiting.length}</strong> <span className="muted">{waiting.slice(0, 30).map((u) => u.name).join(", ")}{waiting.length > 30 ? " 외" : ""}</span></div>
            </div>
          )}
        </section>
      )}
      <section className="col g10">
        <h3 className="t-base b">댓글 {comments.length > 0 && <span className="muted">{comments.length}</span>}</h3>
        {comments.length === 0 && <span className="t-xs muted">첫 댓글을 남겨 보세요.</span>}
        {comments.map((c) => (
          <div key={c.id} className="ev-cmt">
            <div className="row between">
              <span className="t-sm"><strong className="sb">{nameOf(c.userId)}</strong> <span className="t-xs muted">{fmtStamp(c.createdAt)}</span></span>
              {(c.userId === me?.id || isAdmin) && (
                <button type="button" className="t-xs muted hit" onClick={() => { if (window.confirm("댓글을 지울까요?")) void deleteEventComment(c.id).then((err) => err && toast(err, "error")); }}>삭제</button>
              )}
            </div>
            <p className="ev-cmt-body">{c.body}</p>
          </div>
        ))}
        <div className="row g6 ev-cmt-new">
          <textarea rows={2} value={text} maxLength={EVENT_COMMENT_MAX} placeholder="댓글 쓰기" aria-label="댓글 쓰기" onChange={(x) => setText(x.target.value)} />
          <button type="button" className="btn s primary" disabled={busy || !text.trim()} onClick={() => void send()}>등록</button>
        </div>
      </section>
    </div>
  );
}
