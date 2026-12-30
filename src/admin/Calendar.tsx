import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addDays, addMonths, DEFAULT_TAG, dayTitle, diffDays, EVENT_MEMO_MAX, EVENT_TAGS, EVENT_TITLE_MAX, eventsBetween, eventsOn, firstPick, hourLater, layoutWeek, monthEvents, monthOf, monthTitle, monthWeeks, periodText, repeatDates, repeatDefault, repeatLabel, repeatMax, seriesFrom, seriesText, tagOf, timeText, type Repeat } from "../lib/calendar";
import { todayISO, ym } from "../lib/date";
import { toast } from "../lib/remote";
import { deleteEvents, pushEvent, refreshEvents, restoreEvents, saveEvent, useData, useMe, type EventInput } from "../lib/store";
import type { CalendarEvent } from "../lib/types";
import { Button, Icon, Modal, Sheet, Switch, useEscape } from "../ui";
import { EventInfo, EventResponses, EventRow, MonthDots, MonthList, PeriodNav } from "../ui/CalendarParts";
import { DatePick, ListPick, TimePick } from "../ui/Pickers";
import { Page } from "./AdminApp";

const LANES = 3;
type Rect = { left: number; top: number; right: number; bottom: number };
type Editing = { id?: string; init: EventInput; at?: Rect };

const blank = (from: string, to = from): EventInput => ({ title: "", category: DEFAULT_TAG, place: null, memo: null, startDate: from, endDate: to, startTime: null, endTime: null, rsvp: false });
const toInput = ({ title, category, place, memo, startDate, endDate, startTime, endTime, rsvp }: CalendarEvent): EventInput => ({ title, category, place, memo, startDate, endDate, startTime, endTime, rsvp: !!rsvp });

/** 넓은 화면(PC)인지. 관리자 화면의 모바일 기준(860px)과 같다 */
function useWide() {
  const q = "(min-width: 861px)";
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const h = () => setWide(m.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, []);
  return wide;
}

export function Calendar() {
  const d = useData();
  const canEdit = (useMe()!).roles.some((r) => r === "admin" || r === "super");
  const wide = useWide();
  const today = todayISO();
  const [picked, setPicked] = useState(today);
  const [month, setMonth] = useState(monthOf(today));
  const [edit, setEdit] = useState<Editing | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [dayList, setDayList] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ text: string; evs: CalendarEvent[] } | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  /** 모바일: 날짜를 고르면 그날 일정만, 아니면 그 달 일정 모두 */
  const [only, setOnly] = useState(false);
  useEffect(() => { void refreshEvents(); }, []);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  const pick = (day: string) => { setPicked(day); setMonth(monthOf(day)); };
  const move = (n: 1 | -1) => { pick(firstPick(addMonths(month, n))); setOnly(false); };
  const openEvent = (e: CalendarEvent, at?: Rect) => {
    setDayList(null);
    if (canEdit) setEdit({ id: e.id, init: toInput(e), at });
    else setView(e.id);
  };
  const change = async (before: CalendarEvent, startDate: string, endDate: string) => {
    const r = await saveEvent({ ...toInput(before), startDate, endDate }, before.id);
    if (typeof r === "string") return toast(r, "error");
    setUndo({ text: `'${before.title}' 일정을 ${periodText(r)}로 바꿨습니다.`, evs: [before] });
  };
  const listed = monthEvents(d, month).length;
  const viewing = d.events?.find((e) => e.id === view);

  return (
    <Page title="캘린더" week={false} sub={canEdit ? "일정을 등록하면 모든 교사 앱에 보입니다" : "초등부 일정을 봅니다"}>
      {wide ? (
        <section className="panel cal-panel">
          <div className="row g8 wrap">
            <button type="button" className="icon-btn soft" aria-label="이전 달" onClick={() => move(-1)}><Icon name="left" size={16} /></button>
            <strong className="t-lg b" aria-live="polite" style={{ minWidth: 120, textAlign: "center" }}>{monthTitle(month)}</strong>
            <button type="button" className="icon-btn soft" aria-label="다음 달" onClick={() => move(1)}><Icon name="right" size={16} /></button>
            <Button size="s" variant="outline" onClick={() => pick(today)}>오늘</Button>
            <span className="grow" />
            {canEdit && <span className="t-xs muted">날짜를 누르면 바로 등록, 일정을 끌면 날짜가 바뀝니다</span>}
            {canEdit && <Button onClick={(e) => setEdit({ init: blank(monthOf(today) === month ? today : `${month}-01`), at: e.currentTarget.getBoundingClientRect() })}><Icon name="plus" size={16} />일정 추가</Button>}
          </div>
          <MonthGrid month={month} canEdit={canEdit} editing={edit} onCreate={(from, to, at) => setEdit({ init: blank(from, to), at })} onOpen={openEvent} onMore={setDayList} onChange={change} />
          {listed > 0 && (
            <div className="col g10 cal-below">
              <h2 className="t-base b">{+month.slice(5)}월 일정 <span className="muted">{listed}개</span></h2>
              <MonthList d={d} month={month} onOpen={openEvent} />
            </div>
          )}
        </section>
      ) : (
        <div className="col g16 cal-mobile">
          <PeriodNav title={monthTitle(month)} unit="달" onMove={move} onToday={() => { pick(today); setOnly(false); }} />
          <MonthDots d={d} month={month} picked={only ? picked : ""} onPick={(day) => { if (only && day === picked) return setOnly(false); pick(day); setOnly(true); }} onMonth={move} />
          {only ? (
            <>
              <div className="row g8">
                <h2 className="t-base b grow">{dayTitle(picked)}</h2>
                <button type="button" className="link t-sm" onClick={() => setOnly(false)}>{+month.slice(5)}월 일정 모두 보기</button>
              </div>
              {canEdit && <QuickAdd day={picked} onAdded={setFresh} />}
              <div className="card list">
                {eventsOn(d, picked).length === 0 && <p className="muted" style={{ textAlign: "center", padding: 20 }}>일정이 없습니다.</p>}
                {eventsOn(d, picked).map((e) => <EventRow key={e.id} e={e} onOpen={() => openEvent(e)} hint={canEdit && e.id === fresh ? "눌러서 시간·태그·반복 넣기" : undefined} />)}
              </div>
            </>
          ) : (
            <>
              <h2 className="t-base b">{+month.slice(5)}월 일정 모두 <span className="muted">{listed}개</span></h2>
              {canEdit && <p className="t-xs muted" style={{ margin: "-8px 0 0" }}>날짜를 누르면 그날 일정만 보고, 바로 추가할 수 있습니다.</p>}
              <MonthList d={d} month={month} onOpen={openEvent} />
            </>
          )}
        </div>
      )}
      {dayList && (
        <Modal title={dayTitle(dayList)} onClose={() => setDayList(null)} footer={canEdit && <Button onClick={() => { setEdit({ init: blank(dayList) }); setDayList(null); }}><Icon name="plus" size={16} />일정 추가</Button>}>
          <div className="card list">{eventsOn(d, dayList).map((e) => <EventRow key={e.id} e={e} onOpen={() => openEvent(e)} />)}</div>
        </Modal>
      )}
      {viewing && <Modal title="일정" onClose={() => setView(null)}><EventInfo e={viewing}><EventResponses e={viewing} /></EventInfo></Modal>}
      {edit && (
        <Editor key={`${edit.id ?? "new"}${edit.init.startDate}${edit.init.endDate}`} edit={edit} wide={wide} onClose={() => setEdit(null)}
          onSaved={(e) => pick(e.startDate)}
          onCopy={(init) => setEdit({ init, at: edit.at })}
          onDeleted={(evs) => setUndo({ text: `'${evs[0].title}' 일정${evs.length > 1 ? ` ${evs.length}개를` : "을"} 지웠습니다.`, evs })} />
      )}
      {undo && (
        <div className="undo-bar" role="status">
          <span>{undo.text}</span>
          <button type="button" onClick={async () => { const u = undo; setUndo(null); const r = await restoreEvents(u.evs); toast(typeof r === "string" ? r : "되돌렸습니다.", typeof r === "string" ? "error" : "info"); }}>되돌리기</button>
        </div>
      )}
    </Page>
  );
}

/** 휴대폰 첫 단계: 제목과 + 버튼만. 나머지는 등록된 일정을 눌러 넣는다 */
function QuickAdd({ day, onAdded }: { day: string; onAdded: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <form className="cal-quick" onSubmit={async (e) => {
      e.preventDefault();
      if (busy) return;
      if (!title.trim()) return input.current?.focus();
      setBusy(true);
      const r = await saveEvent({ ...blank(day), title });
      setBusy(false);
      if (typeof r === "string") return toast(r, "error");
      setTitle("");
      onAdded(r.id);
    }}>
      <input ref={input} value={title} maxLength={EVENT_TITLE_MAX} enterKeyHint="done" placeholder="일정 제목" aria-label={`${dayTitle(day)} 일정 제목`} onChange={(e) => setTitle(e.target.value)} />
      <button type="submit" aria-label="추가하기" disabled={busy}><Icon name="plus" size={22} stroke={2.2} /></button>
    </form>
  );
}

type Drag = { kind: "new" | "move" | "start" | "end"; id?: string; from: string; to: string };

function MonthGrid({ month, canEdit, editing, onCreate, onOpen, onMore, onChange }: {
  month: string; canEdit: boolean; editing: Editing | null;
  onCreate: (from: string, to: string, at: Rect) => void; onOpen: (e: CalendarEvent, at: Rect) => void; onMore: (day: string) => void; onChange: (e: CalendarEvent, from: string, to: string) => void;
}) {
  const d = useData();
  const today = todayISO();
  const weeks = monthWeeks(month);
  const [drag, setDrag] = useState<Drag | null>(null);
  const moved = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const events = eventsBetween(d, weeks[0][0], weeks[weeks.length - 1][6]);
  // 끄는 동안에는 옮겨질 자리에 미리 보여 준다
  const shown = (d.events ?? []).map((e) => (drag?.id === e.id ? { ...e, startDate: drag.from, endDate: drag.to } : e));
  const list = drag?.id ? shown : events;
  const dayAt = (x: number, y: number) => document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>("[data-day]")?.dataset.day).find(Boolean);
  const cellRect = (day: string) => root.current!.querySelector(`[data-day="${day}"]`)!.getBoundingClientRect();

  /** 마우스로만 끈다. 손가락은 스크롤과 헷갈리므로 누르기만 받는다 */
  const track = (ev: React.PointerEvent, step: (day: string) => Drag, done: (r: Drag) => void) => {
    moved.current = false;
    if (!canEdit || ev.button !== 0 || ev.pointerType !== "mouse") return;
    const x0 = ev.clientX, y0 = ev.clientY;
    let last: Drag | null = null;
    const onMove = (m: PointerEvent) => {
      if (!moved.current && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      moved.current = true;
      const day = dayAt(m.clientX, m.clientY);
      if (day) setDrag((last = step(day)));
    };
    const stop = (e: Event) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", onKey);
      setDrag(null);
      if (last && e.type === "pointerup") done(last);
    };
    const onKey = (k: KeyboardEvent) => { if (k.key === "Escape") stop(k); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", onKey);
  };
  const startNew = (ev: React.PointerEvent, day: string) =>
    track(ev, (to) => ({ kind: "new", from: to < day ? to : day, to: to < day ? day : to }), (r) => onCreate(r.from, r.to, cellRect(r.to)));
  const startBar = (ev: React.PointerEvent, e: CalendarEvent, kind: "move" | "start" | "end") => {
    ev.stopPropagation();
    const grab = dayAt(ev.clientX, ev.clientY) ?? e.startDate;
    track(ev, (day) => {
      if (kind === "start") return { kind, id: e.id, from: day > e.endDate ? e.endDate : day, to: e.endDate };
      if (kind === "end") return { kind, id: e.id, from: e.startDate, to: day < e.startDate ? e.startDate : day };
      const n = diffDays(grab, day);
      return { kind, id: e.id, from: addDays(e.startDate, n), to: addDays(e.endDate, n) };
    }, (r) => { if (r.from !== e.startDate || r.to !== e.endDate) onChange(e, r.from, r.to); });
  };
  const inRange = (day: string) =>
    (drag?.kind === "new" && day >= drag.from && day <= drag.to) || (!drag && editing && !editing.id && day >= editing.init.startDate && day <= editing.init.endDate);

  return (
    <div className={`cal-grid ${drag ? "dragging" : ""} ${canEdit ? "can-edit" : ""}`} ref={root}>
      <div className="cal-wd" aria-hidden="true">{["일", "월", "화", "수", "목", "금", "토"].map((w) => <span key={w}>{w}</span>)}</div>
      {weeks.map((week) => {
        const bars = layoutWeek(list, week);
        return (
          <div key={week[0]} className="cal-week">
            {week.map((day, i) => {
              const hidden = bars.filter((b) => b.lane >= LANES && i + 1 >= b.col && i + 1 < b.col + b.span).length;
              return (
                <div key={day} data-day={day} className={`cal-day ${monthOf(day) === month ? "" : "out"} ${i === 0 ? "sun" : ""} ${inRange(day) ? "sel" : ""}`}
                  onPointerDown={(e) => startNew(e, day)}
                  onClick={(e) => { if (canEdit && !moved.current) onCreate(day, day, e.currentTarget.getBoundingClientRect()); }}>
                  {canEdit && <button type="button" className="cal-plus" aria-label={`${dayTitle(day)} 일정 추가`} title="일정 추가"><Icon name="plus" size={16} /></button>}
                  <span className={`cal-num num ${day === today ? "today" : ""}`}>{ym(day).d === 1 ? `${ym(day).m}월 1일` : ym(day).d}</span>
                  {hidden > 0 && <button type="button" className="cal-more" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onMore(day); }}>+{hidden}개 더</button>}
                </div>
              );
            })}
            <div className="cal-bars">
              {bars.filter((b) => b.lane < LANES).map(({ e, lane, col, span, head, tail }) => {
                const t = tagOf(e.category);
                return (
                  <button key={e.id} type="button" className={`cal-bar ${head ? "head" : ""} ${tail ? "tail" : ""} ${drag?.id === e.id ? "moving" : ""}`}
                    style={{ gridColumn: `${col} / span ${span}`, gridRow: lane + 1, background: t.bg, color: t.fg }}
                    title={`${t.label} · ${e.title}\n${periodText(e)} ${timeText(e)}`} aria-label={`${t.label}, ${e.title}, ${periodText(e)}, ${timeText(e)}`}
                    onPointerDown={(ev) => startBar(ev, e, "move")}
                    onClick={(ev) => { if (!moved.current) onOpen(d.events!.find((x) => x.id === e.id)!, ev.currentTarget.getBoundingClientRect()); }}>
                    {canEdit && head && <i className="cal-edge l" onPointerDown={(ev) => startBar(ev, e, "start")} />}
                    <span className="ellipsis">{head && e.startTime ? <small className="num">{e.startTime}</small> : null}{e.title}</span>
                    {canEdit && tail && <i className="cal-edge r" onPointerDown={(ev) => startBar(ev, e, "end")} />}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Editor({ edit, wide, onClose, onSaved, onCopy, onDeleted }: { edit: Editing; wide: boolean; onClose: () => void; onSaved: (e: CalendarEvent) => void; onCopy: (init: EventInput) => void; onDeleted: (list: CalendarEvent[]) => void }) {
  const d = useData();
  const { id, init, at } = edit;
  const [v, setV] = useState(init);
  const [range, setRange] = useState(init.startDate !== init.endDate);
  const [notify, setNotify] = useState(false);
  const [repeat, setRepeat] = useState<Repeat | "">("");
  const [until, setUntil] = useState("");
  /** 반복 일정을 고치거나 지울 때: 이 일정만인지, 이후 반복도 함께인지 묻는다 */
  const [ask, setAsk] = useState<"save" | "delete" | null>(null);
  const current = d.events?.find((e) => e.id === id);
  const later = current ? seriesFrom(d, current) : [];
  const last = until >= v.startDate && until <= repeatMax(v.startDate) ? until : repeatDefault(v.startDate);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<EventInput>) => { setV((x) => ({ ...x, ...p })); setErr(""); };
  const dirty = !!repeat || JSON.stringify(v) !== JSON.stringify(init);
  const close = () => { if (!busy && (!dirty || window.confirm("작성 중인 일정을 버릴까요?"))) onClose(); };

  const save = async (following?: boolean) => {
    if (busy) return;
    if (later.length > 1 && following === undefined && dirty) return setAsk("save");
    setBusy(true);
    const r = await saveEvent(v, id, { following, repeat: repeat ? { kind: repeat, until: last } : undefined });
    setBusy(false);
    setAsk(null);
    if (typeof r === "string") return setErr(r);
    onSaved(r);
    onClose();
    toast(repeat ? `반복 일정 ${repeatDates(repeat, v.startDate, last).length}개를 등록했습니다.` : following ? `일정 ${later.length}개를 고쳤습니다.` : id ? "일정을 고쳤습니다." : "일정을 등록했습니다.");
    if (notify) void pushEvent(r.id).then((p) => toast(p.message, p.ok ? "info" : "error"));
  };
  const remove = async (following?: boolean) => {
    if (!current || busy) return;
    if (later.length > 1 && following === undefined) return setAsk("delete");
    const list = following ? [current, ...later.filter((e) => e.id !== current.id)] : [current];
    setBusy(true);
    const r = await deleteEvents(list);
    setBusy(false);
    setAsk(null);
    if (r) return setErr(r);
    onDeleted(list);
    onClose();
  };

  const form = (
    <form className="ev-form" onSubmit={(e) => { e.preventDefault(); void save(); }}
      // 한글을 조합하는 중에 누른 Enter 로 저장되지 않게 한다
      onKeyDown={(e) => { if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault(); }}>
      <input className="ev-title" autoFocus={wide || !id} value={v.title} maxLength={EVENT_TITLE_MAX} placeholder={wide ? "제목을 쓰고 Enter" : "일정 제목"} aria-label="일정 제목" onChange={(e) => set({ title: e.target.value })} />
      <div className="ev-tags" role="radiogroup" aria-label="태그">
        {EVENT_TAGS.map((t) => {
          const on = v.category === t.id;
          return <button key={t.id} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} style={on ? { background: t.bg, color: t.fg } : undefined} onClick={() => set({ category: t.id })}>{t.label}</button>;
        })}
      </div>
      <Row icon="calendarPlain" name="날짜">
        <DatePick short={range} label={range ? "시작일" : "날짜"} value={v.startDate} from={v.startDate} to={v.endDate} onChange={(day) => set({ startDate: day, endDate: range && v.endDate > day ? v.endDate : day })} />
        {range ? (
          <>
            <span>~</span>
            <DatePick short label="종료일" value={v.endDate} min={v.startDate} from={v.startDate} to={v.endDate} onChange={(day) => set({ endDate: day })} />
            <X label="기간 취소" onClick={() => { set({ endDate: v.startDate }); setRange(false); }} />
          </>
        ) : <button type="button" className="ev-add" onClick={() => { set({ endDate: addDays(v.startDate, 1) }); setRange(true); }}>기간</button>}
      </Row>
      <Row icon="clock" name="시간">
        <TimePick label="시작 시간" value={v.startTime} none="하루 종일" onChange={(t) => set({ startTime: t, endTime: t && hourLater(t) })} />
        {v.startTime && <><span>~</span><TimePick label="종료 시간" value={v.endTime} none="안 정함" after={v.startDate === v.endDate ? v.startTime : null} onChange={(t) => set({ endTime: t })} /></>}
      </Row>
      <Row icon="repeat" name="반복" wrap>
        {current?.seriesId ? <span className="sb">{seriesText(current)}{later.length > 1 ? ` · 이후 ${later.length - 1}개 더 있음` : " · 마지막 일정"}</span> : (
          <>
            <ListPick<Repeat | ""> label="반복" value={repeat} options={[["", "반복 안 함"], ...(["week", "nth", "date"] as const).map((k) => [k, repeatLabel(k, v.startDate)] as const)]} onChange={(k) => { setRepeat(k); setErr(""); }} />
            {repeat && <><DatePick short label="반복 종료일" value={last} min={v.startDate} max={repeatMax(v.startDate)} onChange={(day) => { setUntil(day); setErr(""); }} /><span>까지</span></>}
          </>
        )}
      </Row>
      {repeat && <p className="t-xs muted ev-note">일정 {repeatDates(repeat, v.startDate, last).length}개가 한 번에 등록됩니다. (최대 1년)</p>}
      <Row icon="pin" name="장소">
        <input value={v.place ?? ""} maxLength={40} placeholder="장소 (선택)" aria-label="장소" onChange={(e) => set({ place: e.target.value || null })} />
      </Row>
      <Row icon="note" name="메모" top>
        <textarea value={v.memo ?? ""} maxLength={EVENT_MEMO_MAX} rows={6} placeholder="준비물, 안내 사항, 사이트 주소 (선택)" aria-label="메모" onChange={(e) => set({ memo: e.target.value || null })} />
      </Row>
      <div className="row between"><span className="muted">참석 확인 요청 (교사가 참석·불참·확인 중으로 답변)</span><Switch on={!!v.rsvp} onChange={(on) => set({ rsvp: on })} label="참석 확인 요청" /></div>
      <div className="row between"><span className="muted">저장할 때 교사에게 휴대폰 알림 보내기</span><Switch on={notify} onChange={setNotify} label="교사에게 휴대폰 알림 보내기" /></div>
      {err && <p className="t-xs c-error" role="alert">{err}</p>}
      {ask ? (
        <div className="ev-ask" role="group" aria-label="반복 일정 적용 범위">
          <strong className="sb">반복 일정입니다. 어디까지 {ask === "save" ? "고칠까요" : "지울까요"}?</strong>
          <Button variant="outline" block disabled={busy} onClick={() => void (ask === "save" ? save(false) : remove(false))}>이 일정만</Button>
          <Button variant="outline" block disabled={busy} onClick={() => void (ask === "save" ? save(true) : remove(true))}>이 일정과 이후 반복 모두 ({later.length}개)</Button>
          <Button variant="secondary" block disabled={busy} onClick={() => setAsk(null)}>돌아가기</Button>
        </div>
      ) : (
      <div className="row g6 ev-foot">
        {id && <Button size={wide ? "m" : "s"} className="btn-del" variant="outline" disabled={busy} onClick={() => void remove()}><Icon name="trash" size={15} />삭제</Button>}
        {id && <Button size={wide ? "m" : "s"} variant="outline" disabled={busy} title="같은 내용으로 날짜만 바꿔 하나 더 만듭니다" onClick={() => { onCopy(v); toast("같은 내용으로 새 일정을 만듭니다. 날짜를 고르고 저장하세요."); }}><Icon name="copy" size={15} />복사</Button>}
        <span className="grow" />
        <Button size={wide ? "m" : "s"} variant="outline" disabled={busy} onClick={close}>취소</Button>
        <Button size={wide ? "m" : "s"} type="submit" disabled={busy}>저장</Button>
      </div>
      )}
    </form>
  );
  // 이미 있는 일정이면 아래에 참석 답변과 댓글을 보여 준다
  const body = current ? <>{form}<div className="ev-resp-wrap"><EventResponses e={current} admin /></div></> : form;
  if (!wide) return <Sheet onClose={close}>{body}</Sheet>;
  return <Popover at={at} onClose={close} label={id ? "일정 수정" : "일정 등록"}>{body}</Popover>;
}

function Row({ icon, name, top, wrap, children }: { icon: string; name: string; top?: boolean; wrap?: boolean; children: React.ReactNode }) {
  return <div className={`ev-line ${top ? "top" : ""}`}><span className="ev-name"><Icon name={icon} size={18} />{name}</span><div className={`ev-val ${wrap ? "wrap" : ""}`}>{children}</div></div>;
}

function X({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="ev-x" aria-label={label} onClick={onClick}><Icon name="x" size={14} /></button>;
}

/** 누른 칸 옆에 뜨는 작은 창. 화면 밖으로 나가지 않게 자리를 맞추고, 빈 곳이나 위쪽 손잡이를 끌면 옮겨진다 */
function Popover({ at, onClose, label, children }: { at?: Rect; onClose: () => void; label: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  /** 끌어서 옮긴 자리. 옮긴 뒤에는 칸 옆으로 되돌리지 않는다 */
  const spot = useRef<{ x: number; y: number } | null>(null);
  useEscape(onClose);
  useLayoutEffect(() => {
    const el = box.current!;
    const place = () => {
      const { offsetWidth: w, offsetHeight: h } = el;
      const a = at ?? { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 3, bottom: innerHeight / 3 };
      const left = a.right + 8 + w <= innerWidth - 12 ? a.right + 8 : a.left - 8 - w >= 12 ? a.left - 8 - w : Math.max(12, innerWidth - w - 12);
      const p = spot.current ?? { x: left, y: a.top };
      el.style.left = `${Math.max(12, Math.min(p.x, innerWidth - w - 12))}px`;
      el.style.top = `${Math.max(12, Math.min(p.y, innerHeight - h - 12))}px`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener("resize", place);
    return () => { ro.disconnect(); window.removeEventListener("resize", place); };
  }, [at]);
  const grab = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("input, select, textarea, button, a")) return;
    const el = e.currentTarget;
    const from = el.getBoundingClientRect();
    const dx = e.clientX - from.left, dy = e.clientY - from.top;
    e.preventDefault(); // 쓰던 칸의 커서를 그대로 둔다
    el.setPointerCapture(e.pointerId);
    el.classList.add("moving");
    const move = (m: PointerEvent) => {
      spot.current = { x: Math.max(12, Math.min(m.clientX - dx, innerWidth - from.width - 12)), y: Math.max(12, Math.min(m.clientY - dy, innerHeight - from.height - 12)) };
      el.style.left = `${spot.current.x}px`;
      el.style.top = `${spot.current.y}px`;
    };
    const stop = () => {
      el.classList.remove("moving");
      el.removeEventListener("pointermove", move);
      el.removeEventListener("lostpointercapture", stop);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", stop);
  };
  return (
    <div className="ev-pop-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="ev-pop" role="dialog" aria-modal="true" aria-label={label} onPointerDown={grab}><i className="ev-grip" title="끌어서 옮기기" />{children}</div>
    </div>
  );
}
