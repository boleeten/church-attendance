// 성경통독 신청: 신청서를 출석부 학생과 맞추는 규칙 (학생 CSV 일괄 등록 규칙과 같은 순서)
import type { BibleApp, BibleRound, Data, Student } from "./types";

export const BIBLE_HOPE_MAX = 500;
/** 1년에 받을 수 있는 최대 회차 */
/** 예배 시간: 1부 10시, 2부 12시 */
export const BIBLE_WORSHIP: Record<number, string> = { 1: "초등부 10시 예배 참석", 2: "초등부 12시 예배 참석" };
export const BIBLE_INTRO_MAX = 2000;
export const BIBLE_ROUNDS_PER_YEAR = 3;
/** 회차 정렬: 최근 연도·뒤 회차 먼저 */
export const roundOrder = (a: BibleRound, b: BibleRound) => b.year - a.year || (b.no ?? 1) - (a.no ?? 1) || b.createdAt.localeCompare(a.createdAt);
/** 예) 2027년 1회차 · 2027년 6기 주빛 */
export const roundLabel = (r: BibleRound) => `${r.year}년 ${r.no ?? 1}회차 · ${r.title}`;
export const digits = (s: string) => s.replace(/\D/g, "");
const norm = (s: string) => s.replace(/\s/g, "");

export type Match = { student: Student | null; why: string };

/**
 * 1) 같은 이름이 한 명이면 그 학생
 * 2) 여러 명이면 연락처(보호자·학생)로
 * 3) 그래도 여러 명이면 학년(회차 학년도 기준 → 올해 학년으로 바꿔서)으로
 * 못 고르면 null ('확인 필요')
 */
export function matchStudent(d: Data, a: BibleApp, round?: BibleRound): Match {
  const name = norm(a.name);
  let list = d.students.filter((s) => norm(s.name) === name);
  if (!list.length) return { student: null, why: "출석부에 같은 이름이 없습니다" };
  if (list.length === 1) return { student: list[0], why: "이름" };
  const p = digits(a.phone);
  if (p.length >= 9) {
    const byPhone = list.filter((s) => digits(s.guardianPhone) === p || digits(s.phone) === p);
    if (byPhone.length === 1) return { student: byPhone[0], why: "이름·연락처" };
    if (byPhone.length > 1) list = byPhone;
  }
  if (a.groupNo) {
    const byGroup = list.filter((s) => d.classes.find((c) => c.id === s.classId)?.group === a.groupNo);
    if (byGroup.length === 1) return { student: byGroup[0], why: "이름·부" };
    if (byGroup.length > 1) list = byGroup;
  }
  if (a.grade && round) {
    const now = a.grade + (d.settings.year - round.year);
    const byGrade = list.filter((s) => d.classes.find((c) => c.id === s.classId)?.grade === now);
    if (byGrade.length === 1) return { student: byGrade[0], why: "이름·학년" };
  }
  return { student: null, why: `같은 이름이 ${list.length}명입니다` };
}

/** 같은 회차에 같은 아이가 두 번 넣은 신청인지 가리는 열쇠 */
export const dupKey = (a: BibleApp) => `${a.roundId}|${a.studentId || `${norm(a.name)}|${digits(a.phone)}`}`;

/** 구글폼 응답 CSV(타임스탬프, 학년, 반, 이름, 연락처, 기대하는 점)를 신청서로 바꾼다 */
export function parseFormRows(rows: string[][], roundId: string): BibleApp[] {
  const head = rows[0]?.map((h) => h.trim()) ?? [];
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.includes(n)));
  const iTime = col("타임스탬프", "신청일"), iGrade = col("학년"), iClass = col("반"), iName = col("이름"), iGroup = col("그룹", "예배", "부서"), iPhone = col("연락처"), iHope = col("기대");
  if (iName < 0) return [];
  const num = (v?: string) => { const n = parseInt(digits(v ?? ""), 10); return Number.isFinite(n) ? n : null; };
  return rows.slice(1).filter((r) => r[iName]?.trim()).map((r, i) => ({
    id: `ba_${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 6)}`,
    roundId,
    name: r[iName].trim().slice(0, 30),
    groupNo: iGroup >= 0 ? num(r[iGroup]) : null,
    grade: iGrade >= 0 ? num(r[iGrade]) : null,
    classNo: iClass >= 0 ? num(r[iClass]) : null,
    phone: iPhone >= 0 ? (r[iPhone] ?? "").trim().slice(0, 30) : "",
    hope: iHope >= 0 ? (r[iHope] ?? "").trim().slice(0, BIBLE_HOPE_MAX) : "",
    source: "import" as const,
    createdAt: iTime >= 0 ? formTime(r[iTime]) : new Date().toISOString(),
  }));
}

/** "2025. 1. 4 오후 4:13:04" 같은 구글폼 시각을 ISO로 */
function formTime(v = ""): string {
  const m = v.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*(오전|오후)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return new Date().toISOString();
  let h = +m[5];
  if (m[4] === "오후" && h < 12) h += 12;
  if (m[4] === "오전" && h === 12) h = 0;
  return new Date(+m[1], +m[2] - 1, +m[3], h, +m[6], +(m[7] ?? 0)).toISOString();
}

/** 이 학생이 신청한 성경통독 회차 이름들 (최근 회차 먼저) */
export function bibleTitlesOf(d: Data, studentId: string): string[] {
  const ids = new Set((d.bibleApps ?? []).filter((a) => a.studentId === studentId && !a.canceled).map((a) => a.roundId));
  return (d.bibleRounds ?? []).filter((r) => ids.has(r.id)).sort((a, b) => b.year - a.year || b.createdAt.localeCompare(a.createdAt)).map((r) => r.title);
}

/** 목록용 짧은 이름: '2027년 6기 주빛' → '6기 주빛' (취소·미연결 신청은 빼고, 최근 회차 먼저) */
export function bibleTagsOf(d: Data, studentId: string): string[] {
  return bibleTitlesOf(d, studentId).map((t) => t.replace(/^\s*\d{4}\s*년\s*/, "").trim() || t);
}
