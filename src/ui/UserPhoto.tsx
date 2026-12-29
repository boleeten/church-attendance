import { useRef, useState } from "react";
import { toast } from "../lib/remote";
import { setUserPhoto } from "../lib/store";
import type { User } from "../lib/types";
import { Button, Icon, PhotoAvatar } from "./index";
import { PhotoCropper, photoKB, TEACHER_PHOTO } from "./PhotoCropper";

/** 교사 사진 등록·변경·삭제 버튼 (본인 내 정보, 계정 총괄의 교사 관리에서 쓴다) */
export function UserPhotoButtons({ user, size = "s" }: { user: User; size?: "s" | "m" }) {
  const file = useRef<HTMLInputElement>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  return (
    <>
      <div className="row g8">
        <Button variant="outline" size={size} onClick={() => file.current?.click()}><Icon name="camera" size={14} />{user.photo ? "사진 변경" : "사진 등록"}</Button>
        {user.photo && (
          <Button variant="outline" size={size} onClick={() => {
            if (!window.confirm("등록된 사진을 삭제할까요?")) return;
            const err = setUserPhoto(user.id, null);
            toast(err ?? "사진을 삭제했습니다.", err ? "error" : "info");
          }}>삭제</Button>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!f.type.startsWith("image/")) return toast("사진 파일만 등록할 수 있습니다.", "error");
          setCropFile(f);
        }}
      />
      {cropFile && (
        <PhotoCropper
          file={cropFile}
          size={TEACHER_PHOTO.size}
          maxChars={TEACHER_PHOTO.maxChars}
          onCancel={() => setCropFile(null)}
          onDone={(photo) => {
            const err = setUserPhoto(user.id, photo);
            toast(err ?? `사진을 저장했습니다. (약 ${photoKB(photo)}KB)`, err ? "error" : "info");
            setCropFile(null);
          }}
        />
      )}
    </>
  );
}

/** 교사 얼굴 (사진이 있으면 누르면 크게 보기) */
export const UserAvatar = ({ user, size = 44 }: { user: User; size?: number }) => <PhotoAvatar name={user.name} photo={user.photo} size={size} />;
