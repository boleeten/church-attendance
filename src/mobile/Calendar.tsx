import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { addDays, addMonths, dayTitle, monthEvents, eventsOn, firstPick, monthOf, monthTitle, weekDays, weekStart } from "../lib/calendar";
import { todayISO } from "../lib/date";
import { refreshEvents, useData } from "../lib/store";
import { Button, Icon, Seg, Sheet } from "../ui";
import { EventInfo, EventResponses, EventRow, MonthDots, MonthList, PeriodNav, useSwipe } from "../ui/CalendarParts";
import { AppBar, HEAD_TABS, Phone, TEACHER_TABS } from "./Shell";

/** 홈 화면의 일정 카드: 이번 달과 다음 달 일정을 모두 보여 준다 */
export function MonthEvents({ base }: { base: "/t" | "/h" }) {
  const d = useData();
  const nav = useNavigate();
  useEffect(() => { void refreshEvents(); }, []);
  const first = monthOf(todayISO());
  const next = addMonths(first, 1);
  const [which, setWhich] = useState<"this" | "next">("this");
  const label = (m: string, name: string) => `${name} (${+m.slice(5)}월) ${monthEvents(d, m).length}`;
  return (
    <>
      <div className="row between">
        <h2 className="t-base b">일정</h2>
        <Link to={`${base}/calendar`} className="row g4 sb c-primary hit">캘린더 보기<Icon name="right" size={14} /></Link>
      </div>
      <Seg value={which} options={[["this", label(first, "이번 달")], ["next", label(next, "다음 달")]] as const} onChange={setWhich} />
      <MonthList d={d} month={which === "this" ? first : next} onOpen={(e) => nav(`${base}/calendar?event=${e.id}`)} />
    </>
  );
}

export function TeacherCalendar({ base }: { base: "/t" | "/h" }) {
  const d = useData();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<"month" | "week">("month");
  const [picked, setPicked] = useState(() => d.events?.find((e) => e.id === params.get("event"))?.startDate ?? todayISO());
  const [month, setMonth] = useState(monthOf(picked));
  /** 날짜를 누르면 그날 것만, 아니면 그 달 전체를 보여 준다 */
  const [only, setOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(params.get("event"));
  useEffect(() => { void refreshEvents(); }, []);
  const open = d.events?.find((e) => e.id === openId);
  const pick = (day: string) => { setPicked(day); setMonth(monthOf(day)); };
  const showMonth = (day: string) => { pick(day); setOnly(false); };
  const moveMonth = (n: 1 | -1) => showMonth(firstPick(addMonths(month, n)));
  const moveWeek = (n: 1 | -1) => pick(addDays(weekStart(picked), n * 7));
  const swipeWeek = useSwipe(moveWeek);
  const days = weekDays(picked);
  const today = todayISO();
  const close = () => { setOpenId(null); if (params.has("event")) setParams({}, { replace: true }); };
  const list = eventsOn(d, picked);
  return (
    <Phone tabs={base === "/t" ? TEACHER_TABS : HEAD_TABS}>
      <AppBar back title="캘린더" />
      <div className="mbody">
        <Seg value={view} options={[["month", "월"], ["week", "주"]] as const} onChange={setView} />
        {view === "month" ? (
          <>
            <PeriodNav title={monthTitle(month)} unit="달" onMove={moveMonth} onToday={() => showMonth(today)} />
            <MonthDots d={d} month={month} picked={only ? picked : ""} onPick={(day) => { if (only && day === picked) return setOnly(false); pick(day); setOnly(true); }} onMonth={moveMonth} />
            <div className="row between">
              <h2 className="t-base b">{only ? dayTitle(picked) : `${+month.slice(5)}월 일정 모두`}</h2>
              {only && <button type="button" className="sb c-primary hit" onClick={() => setOnly(false)}>{+month.slice(5)}월 모두 보기</button>}
            </div>
            {only ? (
              <div className="card list">
                {list.length === 0 && <p className="muted" style={{ textAlign: "center", padding: 20 }}>일정이 없습니다.</p>}
                {list.map((e) => <EventRow key={e.id} e={e} onOpen={() => setOpenId(e.id)} />)}
              </div>
            ) : <MonthList d={d} month={month} onOpen={(e) => setOpenId(e.id)} />}
          </>
        ) : (
          <>
            <PeriodNav title={`${dayTitle(days[0]).replace(/ \(.\)/, "")} ~ ${dayTitle(days[6]).replace(/ \(.\)/, "")}`} unit="주" onMove={moveWeek} onToday={() => pick(today)} />
            <div className="col g10" {...swipeWeek}>
              {days.map((day) => {
                const evs = eventsOn(d, day);
                return (
                  <section key={day} className={`card cal-wk ${day === today ? "today" : ""}`}>
                    <h3>{dayTitle(day)}{day === today && <span className="t-xs c-primary"> 오늘</span>}</h3>
                    {evs.length === 0 ? <span className="t-xs muted">일정 없음</span> : evs.map((e) => <EventRow key={e.id} e={e} onOpen={() => setOpenId(e.id)} />)}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
      {open && (
        <Sheet onClose={close}>
          <EventInfo e={open}><EventResponses e={open} /><Button variant="outline" size="l" block onClick={close}>닫기</Button></EventInfo>
        </Sheet>
      )}
    </Phone>
  );
}
