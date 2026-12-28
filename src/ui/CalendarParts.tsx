// 교사 앱과 관리자 휴대폰 화면이 함께 쓰는 캘린더 조각
import { useRef, type ReactNode } from "react";
import { dayTitle, eventsOn, monthEvents, monthOf, monthWeeks, periodText, seriesText, tagOf, timeText } from "../lib/calendar";
import { todayISO, ym } from "../lib/date";
import type { CalendarEvent, Data } from "../lib/types";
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

