// 양육일지 저장소. 출석 데이터와 달리 처음에 다 받지 않고, 학생 상세를 열 때 그 학생 것만 받는다.
// 데모 모드에서는 이 브라우저(localStorage)에만 저장한다.
import { useEffect, useState } from "react";
import { remote, remoteEnabled } from "./remote";
import type { CareLog } from "./types";

const DEMO_KEY = "ca-demo-carelogs";
const EVENT = "carelogs-changed";
const demoAll = (): Record<string, CareLog> => {
  try {
    return JSON.parse(localStorage.getItem(DEMO_KEY) ?? "{}") as Record<string, CareLog>;
  } catch {
    return {};
  }
};

export async function careLogIds(): Promise<Set<string>> {
  if (!remoteEnabled) return new Set(Object.keys(demoAll()));
  return new Set(await remote.careLogIds());
}

export async function getCareLog(studentId: string): Promise<CareLog | null> {
  if (!remoteEnabled) return demoAll()[studentId] ?? null;
  return remote.careLog(studentId);
}

/** 여러 학생의 양육일지를 한 번에 저장한다(이미 있으면 새 내용으로 바꾼다). 실패하면 오류 문구 */
export async function saveCareLogs(rows: CareLog[]): Promise<string | null> {
  if (!remoteEnabled) {
    const all = demoAll();
    for (const r of rows) all[r.studentId] = r;
    localStorage.setItem(DEMO_KEY, JSON.stringify(all));
  } else {
    const err = await remote.upsertMany("care_logs", rows);
    if (err) return err.includes("care_logs") || err.includes("relation") ? `${err}\nSupabase에서 양육일지 SQL을 먼저 실행해 주세요.` : err;
  }
  window.dispatchEvent(new Event(EVENT));
  return null;
}

/** 양육일지가 있는 학생 id. 저장하면 다시 받는다 */
export function useCareLogIds(): Set<string> {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    let live = true;
    const load = () => void careLogIds().then((s) => live && setIds(s)).catch(() => undefined);
    load();
    window.addEventListener(EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(EVENT, load);
    };
  }, []);
  return ids;
}

/** 학생 한 명의 양육일지 (undefined: 불러오는 중) */
export function useCareLog(studentId: string): { log: CareLog | null | undefined; error: string } {
  const [log, setLog] = useState<CareLog | null | undefined>(undefined);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const load = () =>
      void getCareLog(studentId)
        .then((l) => live && setLog(l))
        .catch((e: Error) => {
          if (!live) return;
          setLog(null);
          setError(e.message);
        });
    load();
    window.addEventListener(EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(EVENT, load);
    };
  }, [studentId]);
  return { log, error };
}
