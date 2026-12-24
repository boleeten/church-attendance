import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { getDept, type Department } from "./src/config/departments.js";

// 배포마다 달라지는 빌드 번호. 앱은 /version.json 과 비교해 새 버전이 나왔는지 안다.
const BUILD_ID = new Date().toISOString();
// 소스 지문: 같은 코드를 두 번 빌드해도(깃 푸시 자동 배포 + 직접 배포) 같은 값이 나온다.
// 앱은 이 값이 같으면 빌드 시각이 달라도 '새 버전'으로 보지 않는다.
const SRC_HASH = (() => {
  const h = createHash("sha256");
  const walk = (p: string) => {
    if (!existsSync(p)) return;
    if (statSync(p).isDirectory()) {
      for (const f of readdirSync(p).sort()) walk(join(p, f));
    } else {
      h.update(p).update(readFileSync(p));
    }
  };
  for (const p of ["src", "public", "index.html", "package.json", "vite.config.ts"]) walk(p);
  return h.digest("hex").slice(0, 16);
})();

function versionFile(): Plugin {
  return {
    name: "version-file",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build: BUILD_ID, src: SRC_HASH }) });
    },
  };
}

/** 부서 이름을 index.html 과 홈 화면 앱 정보(manifest)에 넣는다 */
function deptBranding(dept: Department, supabaseUrl?: string): Plugin {
  const name = `${dept.church} ${dept.name} 출석관리`;
  const manifest = JSON.stringify(
    {
      name,
      short_name: dept.appShort,
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#f5f7fa",
      theme_color: "#041c46",
      lang: "ko",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    null,
    2,
  );
  return {
    name: "dept-branding",
    transformIndexHtml: (html) =>
      html
        .replaceAll("%APP_NAME%", name)
        .replaceAll("%APP_SHORT%", dept.appShort)
        // 데이터 서버(Supabase)에 미리 연결해 두면 첫 요청이 빨라진다
        .replace("%SUPABASE_PRECONNECT%", supabaseUrl ? `<link rel="preconnect" href="${new URL(supabaseUrl).origin}" crossorigin />` : ""),
    configureServer(server) {
      server.middlewares.use("/manifest.webmanifest", (_req, res) => {
        res.setHeader("Content-Type", "application/manifest+json");
        res.end(manifest);
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "manifest.webmanifest", source: manifest });
    },
  };
}

export default defineConfig(({ mode }) => {
  // VITE_DEPT: 어느 부서로 빌드할지 (Vercel 환경 변수 또는 .env). 없으면 초등부
  const env = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env };
  const dept = getDept(env.VITE_DEPT);
  return {
    plugins: [react(), versionFile(), deptBranding(dept, env.VITE_SUPABASE_URL)],
    define: { __BUILD_ID__: JSON.stringify(BUILD_ID), __SRC_HASH__: JSON.stringify(SRC_HASH) },
    server: { port: 5183 },
  };
});
