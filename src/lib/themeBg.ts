// 화면 선택 배경이미지: 계정 총괄이 관리자 화면에서 올리고 지운다. 없으면 원래 디자인을 쓴다.
import demoBg from "../assets/newyear-2027.jpg";
import { useEffect, useState } from "react";
import { blobToDataUrl, fitImage, kb } from "./image";
import { remote, remoteEnabled } from "./remote";
import { audit, me } from "./store";

export interface ThemeBg { image: string; width: number; height: number; bytes: number; updatedAt: string }

/** 권장 크기 (세로로 긴 휴대폰 화면 비율) */
export const THEME_BG_SIZE = { width: 1080, height: 1920 };

const CACHE = remoteEnabled ? "ca-theme-bg" : "ca-demo-theme-bg";
// 데모: 한 번도 바꾸지 않았으면 예시 배경을 보여 준다
const DEMO: ThemeBg = { image: demoBg, width: 1000, height: 1771, bytes: 141662, updatedAt: "2027-01-02T14:00:00.000Z" };

function cached(): ThemeBg | null {
  try {
    const raw = localStorage.getItem(CACHE);
    if (raw) return JSON.parse(raw) as ThemeBg | null;
  } catch {
    /* 읽지 못하면 없는 것으로 본다 */
  }
  return remoteEnabled ? null : DEMO;
}
function cache(v: ThemeBg | null): boolean {
  try {
    localStorage.setItem(CACHE, JSON.stringify(v));
    return true;
  } catch {
    localStorage.removeItem(CACHE); // 저장 공간이 모자라면 다음에 다시 받는다
    return false;
  }
}

const listeners = new Set<(v: ThemeBg | null) => void>();
const publish = (v: ThemeBg | null) => { const ok = cache(v); listeners.forEach((f) => f(v)); return ok; };

/** 지금 배경. 이 기기에 남은 것을 먼저 보여 주고 서버에서 새로 받아 바꾼다 */
export function useThemeBg(): ThemeBg | null {
  const [bg, setBg] = useState(cached);
  useEffect(() => {
    let on = true;
    listeners.add(setBg);
    if (remoteEnabled) void remote.themeBg().then((v) => { if (on && v !== undefined) publish(v); });
    return () => { on = false; listeners.delete(setBg); };
  }, []);
  return bg;
}

const isOwner = () => !!me()?.roles.includes("owner");
const sizeText = (b: ThemeBg) => `${b.width}×${b.height} · ${kb(b.bytes)}`;

/** 고른 파일을 미리보기용으로 준비한다 (아직 저장하지 않는다). 문제가 있으면 오류 문구를 돌려준다 */
export async function prepareThemeBg(file: File): Promise<ThemeBg | string> {
  const fit = await fitImage(file);
  if (typeof fit === "string") return fit;
  const image = await blobToDataUrl(fit);
  const size = await new Promise<{ w: number; h: number } | null>((r) => {
    const i = new Image();
    i.onload = () => r({ w: i.naturalWidth, h: i.naturalHeight });
    i.onerror = () => r(null);
    i.src = image;
  });
  if (!size?.w || !size.h) return "이미지를 읽지 못했습니다. JPG·PNG로 바꿔 올려 주세요.";
  return { image, width: size.w, height: size.h, bytes: fit.size, updatedAt: new Date().toISOString() };
}

/** 미리 본 배경을 실제로 적용한다. 문제가 있으면 오류 문구를 돌려준다 */
export async function saveThemeBg(draft: ThemeBg): Promise<string | null> {
  if (!isOwner()) return "배경이미지는 계정 총괄만 바꿀 수 있습니다.";
  const row: ThemeBg = { ...draft, updatedAt: new Date().toISOString() };
  const err = await remote.saveThemeBg(row);
  if (err) return `배경이미지를 저장하지 못했습니다: ${err}`;
  const ok = publish(row);
  if (!remoteEnabled && !ok) return "브라우저 저장 공간이 부족합니다. 더 작은 이미지를 올려 주세요.";
  audit("배경이미지 변경", "화면 선택", "-", sizeText(row));
  return null;
}

/** 배경을 지운다. 화면은 원래 디자인으로 돌아간다 */
export async function removeThemeBg(): Promise<string | null> {
  if (!isOwner()) return "배경이미지는 계정 총괄만 삭제할 수 있습니다.";
  const err = await remote.removeThemeBg();
  if (err) return `배경이미지를 삭제하지 못했습니다: ${err}`;
  publish(null);
  audit("배경이미지 삭제", "화면 선택", "배경이미지", "원래 디자인");
  return null;
}
