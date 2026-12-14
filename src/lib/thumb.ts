/** 메세지 사진의 팝업용 작은 사진 경로: msg_x/1.jpg → msg_x/1.thumb.jpg */
export const thumbPath = (p: string) => p.replace(/\.[a-z0-9]+$/i, "") + ".thumb.jpg";
