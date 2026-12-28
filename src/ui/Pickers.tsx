// 시스템 선택창 대신 쓰는 날짜·시간·목록 선택 레이어
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { addMonths, dayTitle, fmtHM, monthOf, monthTitle, monthWeeks, TIMES } from "../lib/calendar";
import { todayISO, ym } from "../lib/date";
import { Icon } from ".";

/** 누르면 레이어가 열리는 칸 */
function Field({ label, text, dim, className, children }: { label: string; text: string; dim?: boolean; className?: string; children: (close: () => void) => ReactNode }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); btn.current?.focus(); };
  return (
    <>
      <button ref={btn} type="button" className={`pk-field ${className ?? ""}`} aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${text}`} onClick={() => setOpen(true)}>
        <span className={`ellipsis ${dim ? "muted" : ""}`}>{text}</span>
        <Icon name="down" size={14} />
      </button>
      {open && <Layer anchor={btn.current!} label={label} onClose={close}>{children(close)}</Layer>}
    </>
  );
}

function Layer({ anchor, label, onClose, children }: { anchor: HTMLElement; label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const closing = useRef(onClose);
  closing.current = onClose;
  useLayoutEffect(() => {
    const el = box.current!;
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const { offsetWidth: w, offsetHeight: h } = el;
      const below = a.bottom + 6 + h <= innerHeight - 8;
      const top = below ? a.bottom + 6 : a.top - 6 - h >= 8 ? a.top - 6 - h : innerHeight - h - 8;
      el.style.left = `${Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`;
      el.style.top = `${Math.max(8, top)}px`;
    };
    place();
    el.querySelector<HTMLElement>("[data-on]")?.focus({ preventScroll: true });
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener("resize", place);
    return () => { ro.disconnect(); window.removeEventListener("resize", place); };
  }, [anchor]);
  useEffect(() => {
    // Esc 는 이 레이어만 닫고, 뒤의 입력창은 그대로 둔다
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); closing.current(); } };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div className="pk-back" onPointerDown={stop} onKeyDown={stop} onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className="pk-pop" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>,
    document.body,
  );
}

/** 화살표 키로 칸 사이를 옮긴다 */
function arrows(cols: number) {
  return (e: React.KeyboardEvent<HTMLElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    if (!step) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-cell]")];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    all[i + step]?.focus();
  };
}

/** 날짜: 작은 달력. from~to 를 주면 그 기간을 칠해 보여 준다. short 는 칸 두 개가 나란히 있을 때의 짧은 표기 */
export function DatePick({ label, value, onChange, min, max, from, to, short }: { label: string; short?: boolean; value: string; onChange: (day: string) => void; min?: string; max?: string; from?: string; to?: string }) {
  const other = value.slice(0, 4) !== todayISO().slice(0, 4);
  const { m, d } = ym(value);
  const text = short ? (other ? `${value.slice(0, 4)}.${m}.${d}` : `${m}/${d} ${dayTitle(value).slice(-3)}`) : (other ? `${value.slice(0, 4)}년 ` : "") + dayTitle(value);
  return (
    <Field label={label} text={text}>
      {(close) => <MiniMonth value={value} min={min} max={max} from={from} to={to} onPick={(day) => { onChange(day); close(); }} />}
    </Field>
  );
}

function MiniMonth({ value, onPick, min, max, from, to }: { value: string; onPick: (day: string) => void; min?: string; max?: string; from?: string; to?: string }) {
  const [month, setMonth] = useState(monthOf(value));
  const today = todayISO();
  const off = (day: string) => (!!min && day < min) || (!!max && day > max);
  return (
    <div className="pk-cal">
      <div className="row between">
        <button type="button" className="icon-btn" aria-label="이전 달" onClick={() => setMonth(addMonths(month, -1))}><Icon name="left" size={16} /></button>
        <strong className="b" aria-live="polite">{monthTitle(month)}</strong>
        <button type="button" className="icon-btn" aria-label="다음 달" onClick={() => setMonth(addMonths(month, 1))}><Icon name="right" size={16} /></button>
      </div>
      <div className="cal-wd" aria-hidden="true">{["일", "월", "화", "수", "목", "금", "토"].map((w) => <span key={w}>{w}</span>)}</div>
      <div className="pk-days" onKeyDown={arrows(7)}>
        {monthWeeks(month).flat().map((day, i) => {
          const on = day === value;
          const mid = !!from && !!to && day >= from && day <= to;
          return (
            <button key={day} type="button" data-cell data-on={on || undefined} disabled={off(day)} aria-label={dayTitle(day)} aria-pressed={on}
              className={`${on ? "on" : ""} ${mid ? "mid" : ""} ${day === today ? "today" : ""} ${monthOf(day) === month ? "" : "out"} ${i % 7 === 0 ? "sun" : ""}`} onClick={() => onPick(day)}>{ym(day).d}</button>
          );
        })}
      </div>
      <button type="button" className="pk-wide" disabled={off(today)} onClick={() => onPick(today)}>오늘 {dayTitle(today)}</button>
    </div>
  );
}

/** 시간: 30분 단위 표. none 은 시간을 정하지 않을 때의 이름 */
export function TimePick({ label, value, none, after, onChange }: { label: string; value: string | null; none: string; after?: string | null; onChange: (time: string | null) => void }) {
  return (
    <Field label={label} text={value ? fmtHM(value) : none} dim={!value}>
      {(close) => {
        const pick = (t: string | null) => { onChange(t); close(); };
        return (
          <div className="pk-time" onKeyDown={arrows(4)}>
            <button type="button" className={`pk-wide ${value ? "" : "on"}`} data-on={value ? undefined : true} onClick={() => pick(null)}>{none}</button>
            {(["오전", "오후"] as const).map((half) => (
              <div key={half}>
                <h4>{half}</h4>
                <div className="pk-times">
                  {TIMES.filter((t) => (t < "12:00") === (half === "오전")).map((t) => (
                    <button key={t} type="button" data-cell data-on={t === value || undefined} aria-label={fmtHM(t)} aria-pressed={t === value} disabled={!!after && t <= after} className={t === value ? "on" : ""} onClick={() => pick(t)}>{fmtHM(t).slice(3)}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        );
      }}
    </Field>
  );
}

/** 몇 개 중 하나 고르기 */
export function ListPick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <Field label={label} text={options.find(([k]) => k === value)?.[1] ?? ""} dim={!value}>
      {(close) => (
        <div className="pk-list" onKeyDown={arrows(1)}>
          {options.map(([k, name]) => <button key={k} type="button" data-cell data-on={k === value || undefined} aria-pressed={k === value} className={k === value ? "on" : ""} onClick={() => { onChange(k); close(); }}>{name}{k === value && <Icon name="check" size={16} />}</button>)}
        </div>
      )}
    </Field>
  );
}
