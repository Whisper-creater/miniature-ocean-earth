import { createOcean } from "./ocean.js";
import { createAlbum } from "./album.js";
import { bindWater, setupSound } from "./controls.js";
import { dives, tools } from "./expedition.js";
import { setupRecorder } from "./recorder.js";
import "./styles.css";

const $ = (id) => document.getElementById(id);
const root = document.body;
const canvas = $("sea");
let noticeTimer;
function notify(message) {
  clearTimeout(noticeTimer);
  $("notice").hidden = false;
  $("notice").textContent = message;
  noticeTimer = setTimeout(() => {
    $("notice").hidden = true;
  }, 2300);
}

async function start() {
  const total = $("quantity");
  const quality = $("quality");
  const meter = $("meter");
  const stats = $("stats");
  total.value = window.innerWidth < 700 ? 900 : 1600;
  if (location.hash === "#native") quality.value = "native";
  try {
    const saved = JSON.parse(localStorage.getItem("shoal-preferences"));
    if (saved) {
      quality.value = saved.quality;
      $("volume").value = saved.volume;
      meter.checked = saved.meter;
      total.value = saved.count;
    }
  } catch {
    // Private browsing can disable persistent settings.
  }
  function saveSettings() {
    try {
      localStorage.setItem(
        "shoal-preferences",
        JSON.stringify({
          quality: quality.value,
          volume: $("volume").value,
          meter: meter.checked,
          count: total.value,
        }),
      );
    } catch {
      // The selected settings still apply to this session.
    }
  }
  for (const control of [quality, $("volume"), meter, total]) control.addEventListener("change", saveSettings);
  $("amount").value = total.value;
  const ocean = await createOcean(canvas, total.valueAsNumber, quality);
  let fps = 0,
    samples = 0,
    elapsed = 0,
    slowFrames = 0;
  function refreshStats() {
    const size = canvas.width + " × " + canvas.height;
    const mode = {
      auto: "自动平衡清晰度与流畅度",
      speed: "降低渲染开销，适合高刷屏",
      native: "四倍抗锯齿，显卡负载较高",
    };
    $("resolution").textContent = size + "　" + mode[quality.value];
    stats.hidden = !meter.checked;
    if (meter.checked) stats.textContent = (fps || "…") + " FPS · " + size;
  }
  function monitor(seconds) {
    samples++;
    elapsed += seconds;
    if (seconds > 0.0255) slowFrames++;
    if (elapsed < 1) return;
    fps = Math.round(samples / elapsed);
    ocean.display.adapt(fps, slowFrames / samples);
    refreshStats();
    samples = elapsed = slowFrames = 0;
  }
  quality.onchange = () => {
    ocean.display.reset();
    // Rendering is paused while the dialog is open. Repaint the resized
    // canvas now so its background stays visible behind the settings.
    ocean.draw();
    samples = elapsed = slowFrames = fps = 0;
    refreshStats();
  };
  meter.onchange = refreshStats;
  window.addEventListener("resize", refreshStats);
  refreshStats();
  let region = 0,
    target = -1,
    tool = "feed";
  let diving = false,
    idle = 0,
    delay = 0,
    lastPhoto = -1;
  let last = performance.now();
  const now = () => performance.now() / 1000;
  const sfx = setupSound(notify);
  const awaken = () => {
    idle = 0;
  };
  const { chase } = ocean.school;
  const paint = bindWater(canvas, ocean, () => (chase.active ? "feed" : tool), awaken, sfx);
  const album = await createAlbum(notify, selectShot);
  const recorder = setupRecorder(canvas, ocean, album, () => region, notify);
  const buttons = [...document.querySelectorAll("[data-tool]")];
  const records = dives.map((site) => {
    try {
      return Number(localStorage.getItem("shoal-" + site.file));
    } catch {
      return 0;
    }
  });

  function endChase() {
    if (!chase.active) return;
    chase.cancel();
    root.classList.remove("playing");
    $("play").setAttribute("aria-pressed", "false");
    $("play").querySelector("span").textContent = "追光";
    $("race").hidden = true;
    $("hint").textContent = tools[tool];
    awaken();
  }

  function raceUI() {
    const seconds = chase.elapsed.toFixed(1);
    $("timer").textContent = seconds + " 秒";
    $("gates").textContent = "穿环　" + chase.stage + " / " + chase.count;
    if (!chase.finished) return;
    const record = !records[region] || chase.elapsed < records[region];
    if (record) {
      records[region] = chase.elapsed;
      try {
        localStorage.setItem("shoal-" + dives[region].file, String(chase.elapsed));
      } catch {
        // Keep this session's best while local storage is disabled.
      }
    }
    endChase();
    ocean.callPod();
    notify((record ? "新纪录 " : "五环完成 ") + seconds + " 秒　海豚来了！");
  }

  $("play").onclick = () => {
    if (diving) return;
    if (chase.active) return endChase();
    if (root.classList.contains("hidden")) toggleHUD();
    ocean.startChase();
    root.classList.add("playing");
    $("play").setAttribute("aria-pressed", "true");
    $("play").querySelector("span").textContent = "结束";
    $("race").hidden = false;
    $("zoom").hidden = true;
    $("hint").textContent = "拖动带领发光的鱼穿过五道气泡环，唤来海豚";
    $("best").textContent = records[region] ? "最佳 " + records[region].toFixed(1) + " 秒" : "";
    raceUI();
  };

  function useTool(name) {
    endChase();
    tool = name;
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.tool === tool));
    $("hint").textContent = tools[name];
    if (matchMedia("(max-width:900px)").matches) notify(tools[name]);
  }

  function guide() {
    const site = dives[region];
    if (ocean.dolphinsInFrame() && !album.has(region, 3)) {
      $("task").textContent = "海豚同游";
      $("progress").textContent = "特别篇";
      $("instruction").textContent = "两只同框，按下快门";
      $("mission").classList.add("found");
      return;
    }
    const count = site.shots.filter((_, i) => album.has(region, i)).length;
    if (target < 0 || album.has(region, target)) {
      target = site.shots.findIndex((_, i) => !album.has(region, i));
    }
    const done = target < 0;
    const ready = !done && ocean.moments()[target];
    $("progress").textContent = `${count}/3`;
    $("task").textContent = done ? "本区已拍齐" : site.shots[target][0];
    $("mission").classList.toggle("found", ready);
    $("instruction").textContent = done ? "查看拍摄图鉴" : ready ? "已入镜，按下快门" : site.shots[target][1];
  }

  async function dive(index) {
    if (diving || index === region) return;
    endChase();
    recorder.stop();
    diving = true;
    root.classList.add("diving");
    await new Promise((resolve) => setTimeout(resolve, 340));
    try {
      await ocean.setHabitat(index);
      region = index;
      target = -1;
      const site = dives[index];
      $("site").textContent = site.name;
      $("subtitle").textContent = site.subtitle;
      $("chapter").textContent = `0${index + 1}`;
      $("zoom").hidden = true;
      ocean.update(0);
      guide();
    } catch {
      notify("这片海域未能载入");
    } finally {
      diving = false;
      root.classList.remove("diving");
      awaken();
    }
  }

  async function selectShot(index, i) {
    await dive(index);
    if (region !== index) return;
    if (i === 3) {
      endChase();
      $("play").click();
      return;
    }
    target = i;
    const names = [
      ["feed", "feed", "pulse"],
      ["feed", "vortex", "feed"],
      ["pulse", "pulse", "vortex"],
    ];
    useTool(names[region][i]);
    guide();
    notify(dives[region].shots[i][1]);
  }

  function photograph() {
    if (diving || now() - lastPhoto < 0.32) return;
    lastPhoto = now();
    awaken();
    sfx("shutter");
    album.capture(ocean.photograph(), region, [...ocean.moments(), ocean.dolphinsInFrame()]).then(guide);
    $("flash").animate([{ opacity: 0.33 }, { opacity: 0 }], { duration: 265, easing: "ease-out" });
    $("shutter").animate([{ transform: "scale(.86)" }, { transform: "none" }], { duration: 180 });
  }

  let fade;
  function showControl() {
    if ($("show").hidden) return;
    $("show").classList.remove("dim");
    clearTimeout(fade);
    fade = setTimeout(() => $("show").classList.add("dim"), 2400);
  }
  function toggleHUD() {
    const hidden = root.classList.toggle("hidden");
    $("show").hidden = !hidden;
    $("hud").inert = hidden;
    showControl();
  }
  $("show").onclick = $("hide").onclick = toggleHUD;
  window.addEventListener("pointermove", showControl);
  window.addEventListener("pointerdown", awaken);
  for (const b of buttons) b.onclick = () => useTool(b.dataset.tool);
  $("next").onclick = () => dive((region + 1) % dives.length);
  $("previous").onclick = () => dive((region + dives.length - 1) % dives.length);
  $("shutter").onclick = photograph;
  total.oninput = () => {
    $("amount").value = total.value;
    ocean.school.setCount(total.valueAsNumber);
  };
  $("settings").onclick = () => {
    const gpu = ocean.display.adapterName();
    $("adapter").textContent = gpu ? "当前显卡　" + gpu : "";
    $("preferences").showModal();
  };
  for (const dialog of document.querySelectorAll("dialog")) {
    dialog.querySelector(".close").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      awaken();
      guide();
    });
    dialog.addEventListener("click", (e) => {
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
        dialog.close();
    });
  }
  $("screen").hidden = !document.fullscreenEnabled;
  $("screen").onclick = async () => {
    if (!document.fullscreenEnabled) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      notify("当前窗口不支持全屏");
    }
  };
  document.addEventListener("fullscreenchange", () => {
    const full = Boolean(document.fullscreenElement);
    $("screen")
      .querySelector("use")
      .setAttribute("href", full ? "#i-collapse" : "#i-expand");
    $("screen").setAttribute("aria-label", full ? "退出全屏" : "全屏");
  });

  const shortcuts = {
    KeyG: "play",
    KeyH: "hide",
    KeyM: "sound",
    KeyF: "screen",
    KeyA: "album",
    Space: "shutter",
    ArrowLeft: "previous",
    ArrowRight: "next",
  };
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.altKey || e.ctrlKey || document.querySelector("dialog[open]")) return;
    awaken();
    if (e.code === "Escape") {
      if (root.classList.contains("hidden")) toggleHUD();
      else endChase();
    }
    if (e.code === "KeyR" && !e.repeat && !diving) recorder.toggle();
    if (shortcuts[e.code]) {
      e.preventDefault();
      if (!e.repeat) $(shortcuts[e.code]).click();
    } else if (["Digit1", "Digit2", "Digit3", "Digit4"].includes(e.code)) {
      buttons[Number(e.code.slice(-1)) - 1].click();
    }
  });

  function frame(t) {
    const raw = Math.max(0, (t - last) / 1000);
    const dt = Math.min(0.075, raw);
    last = t;
    if (!diving && !document.querySelector("dialog[open]")) {
      idle += dt;
      if (raw > 0 && raw < 0.5) monitor(raw);
      paint();
      const stage = chase.stage;
      ocean.update(dt * ($("slow").checked && !chase.active ? 0.42 : 1));
      if (chase.stage > stage) sfx("pulse");
      recorder.frame(t);
      delay += dt;
      if (delay > 0.15) {
        delay = 0;
        if (chase.active) raceUI();
        else guide();
      }
      if (!chase.active && $("tour").checked && idle > 60) dive((region + 1) % dives.length);
    } else recorder.stop();
    requestAnimationFrame(frame);
  }
  guide();
  root.classList.add("ready");
  requestAnimationFrame(frame);
}

start().catch((error) => {
  $("loading").textContent = "无法进入海洋，请检查 WebGL 2 和资源加载。";
  console.error(error);
});
