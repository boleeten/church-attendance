// 양육일지 CSV 일괄 등록: 머리글로 칸을 찾고, 이름·그룹·학년·반으로 학생을 찾는다.
import { GRADES, LAST_GRADE, parseGrade } from "../config/dept";
import { homeroomName } from "./stats";
import { CARE_FIELDS, type CareLog, type Data } from "./types";

/** 머리글 비교용: 띄어쓰기·가운뎃점·쉼표 등을 빼고 비교한다 */
const norm = (s: string) => s.replace(/[\s·・.,/()\-_:]/g, "").toLowerCase();
const num = (s: string) => (s.match(/\d+/) ?? [""])[0];

export const CARE_TEMPLATE_HEAD = ["이름", "그룹", "학년", "반", "상태(참고)", "학교", ...CARE_FIELDS.map(([, l]) => l), "26년교사·연락처"];

/** 양식: 대상 학생(4·5학년, 진급예정) 명단을 미리 채운다 */
export function careTemplateRows(d: Data): string[][] {
  const rows: string[][] = [];
  for (const s of careTargets(d)) {
    const c = d.classes.find((x) => x.id === s.classId);
    rows.push([s.name, c ? `${c.group}부` : "", c?.grade ? String(c.grade) : "", c?.grade ? String(c.no) : c ? "새친구" : "", s.status, "", ...CARE_FIELDS.map(() => ""), ""]);
  }
  return rows;
}

/** 양육일지 대상: 졸업·교회이동이 아니고 6학년이 아닌 학생 */
export function careTargets(d: Data) {
  const order = (id: string) => { const c = d.classes.find((x) => x.id === id); return c ? c.group * 1000 + c.grade * 100 + c.no : 99999; };
  return d.students
    .filter((s) => s.status !== "졸업" && s.status !== "교회이동" && d.classes.find((c) => c.id === s.classId)?.grade !== LAST_GRADE)
    .sort((a, b) => order(a.classId) - order(b.classId) || a.name.localeCompare(b.name, "ko"));
}

export interface CareImport {
  logs: CareLog[];
  skipped6: string[];
  notFound: string[];
  ambiguous: string[];
  missingHead: string[];
}

export function parseCareCsv(d: Data, all: string[][], userId: string): CareImport {
  const head = (all[0] ?? []).map(norm);
  const col = (label: string) => head.findIndex((h) => h === norm(label) || (h.length > 1 && norm(label).startsWith(h)) || h.startsWith(norm(label)));
  const idx = {
    name: col("이름"), group: col("그룹"), grade: col("학년"), no: head.findIndex((h) => h === "반"), school: col("학교"),
    teacher: head.findIndex((h) => h.includes("교사") && h.includes("연락처")),
  };
  const fields = CARE_FIELDS.map(([k, l]) => [k, col(l)] as const);
  const missingHead = [...(idx.name < 0 ? ["이름"] : []), ...fields.filter(([, i]) => i < 0).map(([k]) => CARE_FIELDS.find(([x]) => x === k)![1])];
  const out: CareImport = { logs: [], skipped6: [], notFound: [], ambiguous: [], missingHead };
  if (idx.name < 0) return out;
  const targets = d.students.filter((s) => s.status !== "졸업" && s.status !== "교회이동");
  const now = new Date().toISOString();
  all.slice(1).forEach((r, i) => {
    const at = (j: number) => (j >= 0 ? (r[j] ?? "").trim() : "");
    const name = at(idx.name).replace(/\s/g, "");
    if (!name) return;
    const line = `${i + 2}번째 줄 ${name}`;
    const g = num(at(idx.group)), gr = parseGrade(at(idx.grade)), no = num(at(idx.no));
    let cands = targets.filter((s) => s.name.replace(/\s/g, "") === name);
    const cls = (id: string) => d.classes.find((c) => c.id === id);
    // 적힌 정보와 '다른' 학생만 뺀다 (반이 없는 진급예정 학생은 그룹·학년·반으로 빼지 않는다)
    if (g) cands = cands.filter((s) => { const c = cls(s.classId); return !c || String(c.group) === g; });
    if (gr) cands = cands.filter((s) => { const c = cls(s.classId); if (s.status === "진급예정") return gr === GRADES[0] - 1 || gr === GRADES[0]; return !c || !c.grade || c.grade === gr; });
    if (no && cands.length > 1) cands = cands.filter((s) => { const c = cls(s.classId); return !c || String(c.no) === no; });
    if (gr === LAST_GRADE || (cands.length && cands.every((s) => cls(s.classId)?.grade === LAST_GRADE))) { out.skipped6.push(line); return; }
    cands = cands.filter((s) => cls(s.classId)?.grade !== LAST_GRADE);
    if (!cands.length) { out.notFound.push(line); return; }
    if (cands.length > 1) { out.ambiguous.push(line); return; }
    const s = cands[0], c = cls(s.classId);
    const classLabel = !c ? "" : c.grade ? `${c.group}부 ${c.grade}학년 ${c.no}반` : `${c.group}부 새친구반`;
    const teacher = at(idx.teacher) || (c && s.status !== "진급예정" ? homeroomName(d, c.id) : "");
    const log = { studentId: s.id, school: at(idx.school), classLabel: s.status === "진급예정" ? `진급예정${classLabel ? ` (${classLabel})` : ""}` : classLabel, teacherLabel: teacher === "미배정" ? "" : teacher, updatedAt: now, updatedBy: userId } as CareLog;
    for (const [k, j] of fields) log[k] = at(j);
    const prev = out.logs.findIndex((x) => x.studentId === s.id);
    if (prev >= 0) out.logs[prev] = log; else out.logs.push(log);
  });
  return out;
}
