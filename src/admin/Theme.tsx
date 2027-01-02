import { useRef, useState } from "react";
import { fmtStamp } from "../lib/date";
import { kb } from "../lib/image";
import { toast } from "../lib/remote";
import { removeThemeBg, saveThemeBg, THEME_BG_SIZE, useThemeBg } from "../lib/themeBg";
import { Badge, Button, Icon, Note } from "../ui";
import { ThemeBgImage } from "../ui/ThemeBgImage";
import { Page } from "./AdminApp";

/** 배경이미지 설정 (계정 총괄만): 올리면 바로 적용, 지우면 원래 디자인 */
export function ThemeSettings() {
  const bg = useThemeBg();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<string | null>, done: string) => {
    setBusy(true);
    const err = await job().catch(() => "처리하지 못했습니다. 잠시 후 다시 해 주세요.");
    setBusy(false);
    toast(err ?? done, err ? "error" : "info");
  };
  const ratio = bg ? bg.height / bg.width : 0;
  return (
    <Page title="배경이미지 설정" sub="로그인 후 화면 선택의 배경을 바꿉니다" week={false}>
      <Note icon="lock">계정 총괄에게만 보이는 페이지입니다. 이미지를 올리면 바로 적용되고, 삭제하면 원래 디자인으로 돌아갑니다.</Note>
      <section className="panel theme-set">
        <div className="col g16 grow">
          <div className="row g8"><h2>지금 배경</h2><Badge tone={bg ? "success" : "neutral"}>{bg ? "이미지 적용 중" : "원래 디자인"}</Badge></div>
          <dl className="theme-info">
            <dt>권장 크기</dt><dd><strong>{THEME_BG_SIZE.width} × {THEME_BG_SIZE.height}px</strong> (세로형 9:16)</dd>
            <dt>파일</dt><dd>JPG·PNG·WebP, 500KB가 넘으면 자동으로 줄입니다</dd>
            {bg && <><dt>현재 이미지</dt><dd><strong>{bg.width} × {bg.height}px</strong> · {kb(bg.bytes)}</dd><dt>올린 시각</dt><dd>{fmtStamp(bg.updatedAt)}</dd></>}
          </dl>
          {bg && ratio < 1.5 && <Note warm icon="image">가로로 넓은 이미지라 화면 아래쪽에만 보입니다. 세로형 이미지를 권장합니다.</Note>}
          <div className="row g8 wrap">
            <Button size="m" disabled={busy} onClick={() => file.current?.click()}><Icon name="image" size={16} />{busy ? "처리 중…" : bg ? "이미지 교체" : "이미지 첨부"}</Button>
            {bg && <Button variant="outline" size="m" className="btn-del" disabled={busy} onClick={() => { if (window.confirm("배경이미지를 삭제하고 원래 디자인으로 되돌릴까요?")) void run(removeThemeBg, "삭제했습니다. 원래 디자인으로 돌아갔습니다."); }}>이미지 삭제</Button>}
          </div>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void run(() => saveThemeBg(f), "배경이미지를 적용했습니다.");
          }} />
          <p className="t-xs muted">그림의 중심은 아래쪽에 두는 것이 좋습니다. 위쪽에는 제목과 버튼이 놓이고, 이미지 윗부분은 흰색으로 자연스럽게 흐려집니다. 맨 아래 글자가 잘 보이도록 밝은 색 이미지를 권장합니다.</p>
        </div>
        <div className="col g8" style={{ alignItems: "center" }}>
          <span className="t-xs muted">미리보기</span>
          <div className={`theme-prev ${bg ? "on" : ""}`} aria-hidden="true">
            {bg && <ThemeBgImage src={bg.image} />}
            <i className="logo" /><i className="line" /><i className="line short" />
            <i className="card" /><i className="card" /><i className="card" />
          </div>
        </div>
      </section>
    </Page>
  );
}
