import { useRef, useState } from "react";
import { fmtStamp } from "../lib/date";
import { kb } from "../lib/image";
import { toast } from "../lib/remote";
import { prepareThemeBg, removeThemeBg, saveThemeBg, THEME_BG_SIZE, useThemeBg, type ThemeBg } from "../lib/themeBg";
import { Badge, Button, Icon, Note } from "../ui";
import { ThemeBgImage } from "../ui/ThemeBgImage";
import { Page } from "./AdminApp";

/** 배경이미지 설정 (계정 총괄만): 교체·삭제를 미리 본 뒤 적용을 눌러야 실제로 바뀐다 */
export function ThemeSettings() {
  const live = useThemeBg();
  // 적용 전 변경: undefined 없음, null 삭제 예정, 값 교체 예정
  const [draft, setDraft] = useState<ThemeBg | null | undefined>(undefined);
  const pending = draft !== undefined;
  const bg = pending ? draft : live; // 미리보기에 보이는 배경
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const FAIL = "처리하지 못했습니다. 잠시 후 다시 해 주세요.";
  const pick = async (f: File) => {
    setBusy(true);
    const r = await prepareThemeBg(f).catch(() => FAIL);
    setBusy(false);
    if (typeof r === "string") toast(r, "error");
    else setDraft(r);
  };
  const apply = async () => {
    if (draft === undefined) return;
    setBusy(true);
    const err = await (draft ? saveThemeBg(draft) : removeThemeBg()).catch(() => FAIL);
    setBusy(false);
    if (err) return toast(err, "error"); // 실패하면 미리보기를 남겨 다시 누를 수 있게 한다
    setDraft(undefined);
    toast(draft ? "배경이미지를 적용했습니다." : "배경이미지를 삭제했습니다. 원래 디자인으로 돌아갔습니다.");
  };
  const ratio = bg ? bg.height / bg.width : 0;
  return (
    <Page title="배경이미지 설정" sub="로그인 후 화면 선택의 배경을 바꿉니다" week={false}>
      <Note icon="lock">계정 총괄에게만 보이는 페이지입니다. 이미지를 교체하거나 삭제하면 미리보기로 먼저 보여 주고, 적용을 눌러야 실제 화면이 바뀝니다.</Note>
      <section className="panel theme-set">
        <div className="col g16 grow">
          <div className="row g8"><h2>지금 배경</h2><Badge tone={live ? "success" : "neutral"}>{live ? "이미지 적용 중" : "원래 디자인"}</Badge>{pending && <Badge tone="warning">적용 전 변경 있음</Badge>}</div>
          <dl className="theme-info">
            <dt>권장 크기</dt><dd><strong>{THEME_BG_SIZE.width} × {THEME_BG_SIZE.height}px</strong> (세로형 9:16)</dd>
            <dt>파일</dt><dd>JPG·PNG·WebP, 500KB가 넘으면 자동으로 줄입니다</dd>
            {bg && <><dt>{pending ? "새 이미지" : "현재 이미지"}</dt><dd><strong>{bg.width} × {bg.height}px</strong> · {kb(bg.bytes)}</dd>{!pending && <><dt>적용 시각</dt><dd>{fmtStamp(bg.updatedAt)}</dd></>}</>}
          </dl>
          {bg && ratio < 1.5 && <Note warm icon="image">가로로 넓은 이미지라 화면 아래쪽에만 보입니다. 세로형 이미지를 권장합니다.</Note>}
          {pending && (
            <div className="theme-apply">
              <strong>{draft ? "새 이미지를 미리 보고 있습니다" : "삭제한 뒤의 원래 디자인을 미리 보고 있습니다"}</strong>
              <span className="t-xs">아직 실제 화면에는 반영되지 않았습니다. 적용을 누르면 모든 선생님 화면이 바뀝니다.</span>
              <div className="row g8 wrap">
                <Button size="m" disabled={busy} onClick={() => void apply()}>{busy ? "적용 중…" : draft ? "적용" : "삭제 적용"}</Button>
                <Button variant="outline" size="m" disabled={busy} onClick={() => setDraft(undefined)}>취소</Button>
              </div>
            </div>
          )}
          <div className="row g8 wrap">
            <Button variant={pending ? "outline" : undefined} size="m" disabled={busy} onClick={() => file.current?.click()}><Icon name="image" size={16} />{draft ? "다른 이미지 고르기" : live ? "이미지 교체" : "이미지 첨부"}</Button>
            {live && draft !== null && <Button variant="outline" size="m" className="btn-del" disabled={busy} onClick={() => setDraft(null)}>이미지 삭제</Button>}
          </div>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void pick(f);
          }} />
          <p className="t-xs muted">그림의 중심은 아래쪽에 두는 것이 좋습니다. 위쪽에는 제목과 버튼이 놓이고, 이미지 윗부분은 흰색으로 자연스럽게 흐려집니다. 맨 아래 글자가 잘 보이도록 밝은 색 이미지를 권장합니다.</p>
        </div>
        <div className="col g8" style={{ alignItems: "center" }}>
          <span className="t-xs muted">{pending ? "미리보기 (적용 전)" : "지금 화면"}</span>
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
