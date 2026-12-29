import { mkdir, writeFile } from "node:fs/promises";
import { build } from "vite";
import site from "../vite.config.js";

// The regular Pages build keeps separate, cacheable assets. A second build
// embeds the same modules and media for browsers opened directly via file:.
const { output } = await build({
  configFile: false,
  resolve: site.resolve,
  base: "./",
  build: {
    write: false,
    modulePreload: false,
    assetsInlineLimit: Infinity,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const js = output.find((file) => file.type === "chunk" && file.isEntry);
const css = output.find((file) => file.fileName.endsWith(".css"));
const page = output.find((file) => file.fileName === "index.html");
const icon = output.find((file) => file.fileName.endsWith(".svg"));
const html = page.source
  .replaceAll("./" + icon.fileName, "data:image/svg+xml;base64," + Buffer.from(icon.source).toString("base64"))
  .replace(
    /<script [^>]*src="[^"]+\.js"[^>]*><\/script>/,
    () => `<script type="module">${js.code.replaceAll("</script", "<\\/script")}</script>`,
  )
  .replace(/<link [^>]*href="[^"]+\.css"[^>]*>/, () => `<style>${css.source}</style>`);
if (output.some((file) => file !== page && html.includes(file.fileName)) || output.length !== 4) {
  throw new Error("离线版仍含外部资源，请检查构建结果");
}
await mkdir("offline", { recursive: true });
await writeFile("offline/洄游.html", html);
console.log("offline/洄游.html");

if (process.platform === "win32") {
  // Keep the GPU preference scoped to this instance. Another open Chrome
  // process would otherwise swallow the URL and ignore startup switches.
  const launch = String.raw`@echo off
setlocal
chcp 65001 >nul
set "page=%~dp0洄游.html"
set "chrome=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%chrome%" set "chrome=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%chrome%" (
  echo 未找到 Chrome，请直接打开旁边的洄游.html。
  pause
  exit /b 1
)
start "" "%chrome%" --user-data-dir="%LocalAppData%\Shoal\Chrome" --no-first-run --no-default-browser-check --force_high_performance_gpu --start-maximized --new-window "file:///%page:\=/%#native"
`;
  await writeFile("offline/洄游-独显启动.cmd", launch.replace(/\r?\n/g, "\r\n"));
  console.log("offline/洄游-独显启动.cmd");
}
