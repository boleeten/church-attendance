import { todayISO, toISO, ym } from "./date";
import type { CalendarEvent, Data } from "./types";

/** 일정 태그. id 는 DB에 저장되는 값이라 바꾸지 않는다. 태그를 더할 때는 여기만 고친다 (SQL 필요 없음) */
export const EVENT_TAGS = [
  { id: "worship", label: "예배", bg: "#e6e3fb", fg: "#43389c" },
  { id: "event", label: "행사", bg: "#fdeec9", fg: "#7a4b00" },
  { id: "prep", label: "행사준비", bg: "#fde3d3", fg: "#8a3a0c" },
  { id: "teacher", label: "교사 모임", bg: "#dcf3e6", fg: "#17603a" },
  { id: "small", label: "소그룹모임", bg: "#d6eff3", fg: "#0d5a68" },
  { id: "edu", label: "교육", bg: "#dfeafb", fg: "#1c4f8f" },
  { id: "etc", label: "기타", bg: "#e9e8e6", fg: "#4d4a46" },
] as const;
export const DEFAULT_TAG = "event";
export const tagOf = (id: string) => EVENT_TAGS.find((t) => t.id === id) ?? EVENT_TAGS[EVENT_TAGS.length - 1];

export const EVENT_TITLE_MAX = 40;
export const EVENT_MEMO_MAX = 1000;

const DAY = 86400000;
const WD = ["일", "월", "화", "수", "목", "금", "토"];
const ms = (iso: string) => Date.parse(iso + "T00:00:00Z");

export const addDays = (iso: string, n: number) => toISO(new Date(ms(iso) + n * DAY));
export const diffDays = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY);
export const weekday = (iso: string) => new Date(ms(iso)).getUTCDay();
export const weekStart = (iso: string) => addDays(iso, -weekday(iso));
export const weekDays = (iso: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(iso), i));
export const monthOf = (iso: string) => iso.slice(0, 7);
/** "2027-01" 에서 n달 옮긴다 */
export const addMonths = (month: string, n: number) => toISO(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1))).slice(0, 7);
export const monthTitle = (month: string) => `${+month.slice(0, 4)}년 ${+month.slice(5, 7)}월`;
export const dayTitle = (iso: string) => `${ym(iso).m}월 ${ym(iso).d}일 (${WD[weekday(iso)]})`;
/** 달을 옮겼을 때 고를 날: 이번 달이면 오늘, 아니면 1일 */
export const firstPick = (month: string) => (monthOf(todayISO()) === month ? todayISO() : `${month}-01`);

/** 그 달을 덮는 주 목록 (일요일 시작) */
export function monthWeeks(month: string): string[][] {
  const out: string[][] = [];
  let d = weekStart(`${month}-01`);
  do {
    out.push(weekDays(d));
    d = addDays(d, 7);
  } while (monthOf(d) === month);
  return out;
}

export const byTime = (a: CalendarEvent, b: CalendarEvent) =>
  a.startDate.localeCompare(b.startDate) || b.endDate.localeCompare(a.endDate) || (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.createdAt.localeCompare(b.createdAt);
export const eventsBetween = (d: Data, from: string, to: string) => (d.events ?? []).filter((e) => e.startDate <= to && e.endDate >= from).sort(byTime);
/** 그날 목록: 하루 종일·여러 날 일정이 먼저, 그다음 시간순 */
export const eventsOn = (d: Data, day: string) => eventsBetween(d, day, day).sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? "") || byTime(a, b));

/** 한 주 안에서 겹치지 않게 줄(lane)을 정한다 */
export function layoutWeek(events: CalendarEvent[], days: string[]) {
  const free: string[] = [];
  return events.filter((e) => e.startDate <= days[6] && e.endDate >= days[0]).sort(byTime).map((e) => {
    const from = e.startDate < days[0] ? days[0] : e.startDate;
    const to = e.endDate > days[6] ? days[6] : e.endDate;
    let lane = free.findIndex((end) => end < from);
    if (lane < 0) lane = free.length;
    free[lane] = to;
    return { e, lane, col: diffDays(days[0], from) + 1, span: diffDays(from, to) + 1, head: from === e.startDate, tail: to === e.endDate };
  });
}

export function fmtHM(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`;
}
export const timeText = (e: CalendarEvent) => (e.startTime ? `${fmtHM(e.startTime)}${e.endTime ? ` ~ ${fmtHM(e.endTime)}` : ""}` : "하루 종일");
export const periodText = (e: CalendarEvent) => (e.startDate === e.endDate ? dayTitle(e.startDate) : `${dayTitle(e.startDate)} ~ ${dayTitle(e.endDate)}`);

/** 고를 수 있는 시각: 오전 6시 ~ 오후 11시 30분, 30분 단위 */
export const TIMES = Array.from({ length: 36 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
/** 1시간 뒤. 밤 11시 30분을 넘으면 비운다 */
export const hourLater = (t: string) => TIMES[TIMES.indexOf(t) + 2] ?? null;

// ── 반복 ── 정한 날까지의 일정을 한꺼번에 만들고 seriesId 로 묶는다. 그래서 하나만 옮기거나 지울 수 있다.
export type Repeat = "week" | "date" | "nth";
const NTH = ["첫째", "둘째", "셋째", "넷째", "마지막"];
const nthOf = (iso: string) => Math.ceil(ym(iso).d / 7);
export const repeatLabel = (kind: Repeat, start: string) =>
  kind === "week" ? `매주 ${WD[weekday(start)]}요일` : kind === "date" ? `매월 ${ym(start).d}일` : `매월 ${NTH[nthOf(start) - 1]} ${WD[weekday(start)]}요일`;

const lastDay = (month: string) => addDays(`${addMonths(month, 1)}-01`, -1);
/** 반복은 1년까지 */
export const repeatMax = (start: string) => addDays(`${+start.slice(0, 4) + 1}${start.slice(4) === "-02-29" ? "-02-28" : start.slice(4)}`, -1);
/** 처음 값: 그해 말. 남은 기간이 석 달이 안 되면 1년 */
export const repeatDefault = (start: string) => {
  const end = `${start.slice(0, 4)}-12-31`;
  return diffDays(start, end) < 90 ? repeatMax(start) : end;
};

/** 반복되는 시작일 목록 (첫 날 포함) */
export function repeatDates(kind: Repeat, start: string, until: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 60; i++) {
    let day: string;
    if (kind === "week") day = addDays(start, i * 7);
    else {
      const month = addMonths(monthOf(start), i);
      const end = lastDay(month);
      if (kind === "date") {
        // 31일처럼 없는 날은 그달 마지막 날로
        const same = `${month}-${start.slice(8)}`;
        day = same > end ? end : same;
      } else {
        const n = nthOf(start);
        const first = addDays(`${month}-01`, (weekday(start) - weekday(`${month}-01`) + 7) % 7);
        day = n < 5 ? addDays(first, (n - 1) * 7) : addDays(end, -((weekday(end) - weekday(start) + 7) % 7));
      }
    }
    if (day > until) break;
    out.push(day);
  }
  return out;
}
export const newSeriesId = (kind: Repeat, key: string) => `${kind}_${key}`;
export const seriesText = (e: Pick<CalendarEvent, "seriesId">) => (!e.seriesId ? "" : e.seriesId.startsWith("week") ? "매주 반복" : "매월 반복");
/** 같은 반복 중 이 일정과 그 뒤의 일정들 */
export const seriesFrom = (d: Data, e: CalendarEvent) => (e.seriesId ? (d.events ?? []).filter((x) => x.seriesId === e.seriesId && x.startDate >= e.startDate) : [e]);

/** 그 달에 걸친 일정 모두 (날짜순) */
export const monthEvents = (d: Data, month: string) => eventsBetween(d, `${month}-01`, addDays(`${addMonths(month, 1)}-01`, -1));
