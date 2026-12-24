import { useEffect, useState } from "react";

declare const __BUILD_ID__: string;
declare const __SRC_HASH__: string;

/** 서버의 /version.json 이 지금 실행 중인 빌드와 다르면 true (개발 서버에서는 늘 false) */
/** 지금 실행 중인 앱 빌드 시각 (내 정보 화면 표시용) */
export const BUILD_TIME = (() => {
  const d = new Date(__BUILD_ID__);
  return isNaN(d.getTime()) ? "개발 버전" : `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
})();

/** 내 정보의 '업데이트 확인' 버튼: 새 버전이 있으면 바로 새로고침, 없으면 false */
export async function checkAndReload(): Promise<boolean> {
  if (!(await hasNewVersion())) return false;
  freshReload();
  return true;
}

/** 캐시된 예전 화면이 다시 뜨지 않도록 주소에 임시 값을 붙여 새로 받는다 (불러온 뒤 지운다) */
function freshReload() {
  const u = new URL(window.location.href);
  u.searchParams.set("_v", String(Date.now()));
  window.location.replace(u.toString());
}
if (typeof window !== "undefined" && new URL(window.location.href).searchParams.has("_v")) {
  const u = new URL(window.location.href);
  u.searchParams.delete("_v");
  window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
}

async function hasNewVersion(): Promise<boolean> {
  if (import.meta.env.DEV) return false;
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return false;
    const { build, src } = (await r.json()) as { build?: string; src?: string };
    // 같은 코드를 한 번 더 빌드한 것(깃 푸시 자동 배포와 직접 배포가 겹친 경우)이면 띄우지 않는다
    if (src && src === __SRC_HASH__) return false;
    // 서버 빌드가 지금 빌드보다 '나중'일 때만 새 버전이다.
    // (CDN 이 잠시 예전 version.json 을 주거나 이전 배포로 되돌린 경우에는 띄우지 않는다)
    const server = Date.parse(build ?? "");
    const mine = Date.parse(__BUILD_ID__);
    return !isNaN(server) && !isNaN(mine) && server > mine;
  } catch {
    return false; // 오프라인 등
  }
}

/**
 * 새 버전 안내 띠.
 * 앱을 백그라운드에 둔 채 다시 열면(특히 아이폰 홈 화면 앱) 예전 화면이 그대로 이어지므로,
 * 화면이 다시 보일 때와 10분마다 새 버전이 있는지 확인한다.
 */
export function UpdateBanner() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    const check = () => {
      if (document.visibilityState === "visible") void hasNewVersion().then((v) => v && setReady(true));
    };
    check();
    const timer = window.setInterval(check, 10 * 60 * 1000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    // 아이폰 홈 화면 앱은 다시 열 때 visibilitychange 대신 pageshow 만 오는 경우가 있다
    window.addEventListener("pageshow", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, [ready]);
  if (!ready) return null;
  return (
    <div className="update-bar" role="status">
      <span>새 버전이 있습니다.</span>
      <button type="button" onClick={freshReload}>새로고침</button>
    </div>
  );
}
