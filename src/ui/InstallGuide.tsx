import { useState, type ReactNode } from "react";
import { DEPT } from "../config/dept";
import { inAppBrowser, platform, useInstallPrompt } from "../lib/install";
import { isStandalone } from "../lib/push";
import { toast } from "../lib/remote";
import { Button, Note } from ".";

/** 내 정보 · 홈 화면에 앱 설치: 기기에 맞는 설치 방법을 단계별로 안내 (안드로이드 크롬은 바로 설치 버튼) */
export function InstallGuide() {
  const detected = platform();
  const [tab, setTab] = useState<"ios" | "android">(detected === "android" ? "android" : "ios");
  const { canPrompt, prompt } = useInstallPrompt();
  const installed = isStandalone();
  const inApp = inAppBrowser();
  const steps: Record<typeof tab, ReactNode[]> = {
    ios: [
      <><b>Safari</b>로 이 주소를 엽니다.</>,
      <><b>공유 버튼</b>(네모에서 위로 향한 화살표)을 누릅니다. 안 보이면 <b>··· 메뉴</b> 안에 있습니다.</>,
      <>목록을 내려 <b>'홈 화면에 추가'</b>를 누릅니다.</>,
      <>오른쪽 위 <b>'추가'</b>를 누르면 홈 화면에 아이콘이 생깁니다.</>,
      <>홈 화면 아이콘으로 앱을 열고, 내 정보에서 <b>푸시 알림</b>을 허용합니다.</>,
    ],
    android: [
      <><b>Chrome</b>으로 이 주소를 엽니다.</>,
      <>오른쪽 위 <b>⋮ 메뉴</b>를 누릅니다.</>,
      <><b>'홈 화면에 추가'</b> 또는 <b>'앱 설치'</b>를 누릅니다.</>,
      <><b>'설치'</b>(또는 '추가')를 누르면 홈 화면에 아이콘이 생깁니다.</>,
      <>홈 화면 아이콘으로 앱을 열고, 내 정보에서 <b>푸시 알림</b>을 허용합니다.</>,
    ],
  };
  return (
    <section className="card pad col g16" aria-labelledby="install-title">
      <div className="row g12">
        <img className="install-icon" src="/apple-touch-icon.png" alt="" width={52} height={52} />
        <div className="col g2 grow">
          <h2 id="install-title" className="t-base b">홈 화면에 앱 설치</h2>
          <p className="t-sm muted">{installed ? "설치가 끝났습니다. 지금 홈 화면 앱으로 쓰고 있습니다." : "아이콘을 눌러 앱처럼 바로 열 수 있습니다"}</p>
        </div>
      </div>
      {!installed && (
        <>
          {inApp && (
            <Note warm icon="warning">
              지금은 <b>{inApp}</b> 안에서 열린 화면이라 바로 설치할 수 없습니다. 메뉴(⋮ 또는 ···)에서 <b>'다른 브라우저로 열기'</b>를 눌러 {detected === "android" ? "Chrome" : "Safari"}에서 열어 주세요.
            </Note>
          )}
          {canPrompt && !inApp && (
            <Button size="l" block onClick={() => void prompt().then((ok) => { if (ok) toast(`홈 화면에 ${DEPT.appShort} 앱을 설치했습니다.`); }).catch(() => undefined)}>앱 설치하기</Button>
          )}
          <div className="seg" role="group" aria-label="기기 선택">
            {(["ios", "android"] as const).map((k) => (
              <button key={k} type="button" aria-pressed={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{k === "ios" ? "아이폰" : "안드로이드"}</button>
            ))}
          </div>
          <ol className="install-steps">{steps[tab].map((x, i) => <li key={i}>{x}</li>)}</ol>
          <ul className="install-notes">
            <li>{tab === "ios" ? "카카오톡 등에서 연 링크라면 먼저 Safari로 열어 주세요." : "삼성 인터넷은 ≡ 메뉴 → '현재 페이지 추가' → '홈 화면'을 누릅니다."}</li>
            {tab === "ios" && <li>아이폰은 홈 화면에 설치한 앱에서만 알림을 받을 수 있습니다.</li>}
            <li>설치한 아이콘으로 처음 열면 로그인을 한 번 더 해야 할 수 있습니다.</li>
            {detected === "other" && <li>휴대폰에서 이 주소를 열어 설치해 주세요.</li>}
          </ul>
        </>
      )}
    </section>
  );
}
