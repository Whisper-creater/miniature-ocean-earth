import { dives } from "./expedition.js";
import reef from "./media/reef.webp";
import kelp from "./media/kelp.webp";
import night from "./media/night.webp";
import { fieldNotes } from "./field-notes.js";
import PhotoEncoder from "./photo.worker.js?worker&inline";

const thumbnails = { reef, kelp, night };

async function snapshot(exposure) {
  const frame = await exposure;
  const worker = new PhotoEncoder();
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = reject;
      worker.postMessage(frame, [frame.rgba.buffer]);
    });
  } finally {
    worker.terminate();
  }
}

const $ = (id) => document.getElementById(id);
const mainCount = dives.length * 3;
const key = (region, i) => (i === 3 ? mainCount + region : 3 * region + i);
const shotName = (k) => (k >= mainCount ? "海豚同游" : dives[Math.floor(k / 3)].shots[k % 3][0]);

async function openAlbum() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("shoal-photos", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("roll", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return function request(method, arg) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("roll", method === "getAll" ? "readonly" : "readwrite");
      const store = tx.objectStore("roll");
      const operation = store[method](arg);
      tx.oncomplete = () => resolve(operation.result);
      tx.onabort = () => reject(tx.error);
    });
  };
}

export async function createAlbum(notify, select) {
  const book = $("book"),
    pages = $("pages"),
    viewer = $("viewer");
  const files = [];
  const collected = new Map();
  const urls = new Map();
  let request,
    current,
    diary = true,
    main = 0;
  try {
    request = await openAlbum();
    const stored = await request("getAll");
    files.push(...stored.reverse());
  } catch {
    notify("浏览器未开启本地存储，照片仅在本次打开时保留");
  }

  function sync() {
    collected.clear();
    // The roll is newest first. Keep the original discovery on the cover,
    // falling back to the next qualifying photo if the original is removed.
    for (const file of files) for (const shot of file.shots) collected.set(shot, file);
    $("total").textContent = $("photos").textContent = files.length;
    main = [...collected.keys()].filter((k) => k < mainCount).length;
    $("stamps").textContent = `${main} / ${mainCount}`;
  }

  async function save(file) {
    files.unshift(file);
    sync();
    if (book.open && !viewer.open) render(diary);
    if (request) {
      try {
        await request("put", file);
      } catch {
        notify("未能写入本机存储，请在相册下载");
        return false;
      }
    }
    return true;
  }

  async function capture(exposure, region, moments) {
    const shots = moments.flatMap((ok, i) => (ok ? [key(region, i)] : []));
    const unlocked = shots.filter((k) => !collected.has(k));
    const id = Date.now();
    const image = await snapshot(exposure).catch(() => null);
    if (!image) return notify("照片未能生成，请再拍一次");
    if (!(await save({ id, image, shots, region }))) return;
    const names = unlocked.map(shotName);
    if (names.length && collected.size === mainCount + dives.length)
      notify("十二个瞬间已集齐 · 三片海的相遇都留在了图鉴里");
    else if (unlocked.some((k) => k < mainCount) && main === mainCount)
      notify("九个瞬间已集齐 · 图鉴里还有海豚特别篇");
    else if (unlocked.includes(key(region, 3))) notify("拍到海豚同游 · 已收录进图鉴特别篇");
    else notify(names.length ? `已收录 · ${names.join("、")}` : "已存入相册");
  }

  function urlFor(blob) {
    if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob));
    return urls.get(blob);
  }

  function dateOf(file) {
    return new Date(file.id).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function view(file) {
    current = file;
    const region = dives[file.region];
    const title = file.shots.map(shotName).join(" · ") || region.name;
    $("caption").textContent = title;
    $("date").textContent = dateOf(file);
    $("print").hidden = Boolean(file.video);
    $("movie").hidden = !file.video;
    const extension = file.video ? (file.video.type.includes("mp4") ? "mp4" : "webm") : "jpg";
    if (file.video) $("movie").src = urlFor(file.video);
    else $("print").src = urlFor(file.image);
    $("download").href = urlFor(file.video || file.image);
    $("save-label").textContent = file.video ? "保存短片" : "保存照片";
    $("download").download = `洄游-${region.name}-${file.id}.${extension}`;
    $("remove").textContent = "删除";
    viewer.showModal();
  }

  function append(parent, tag, text, style) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (style) el.className = style;
    parent.append(el);
    return el;
  }

  function tile(grid, region, i, photo) {
    const dive = dives[region];
    const card = append(grid, "button", null, "tile " + (i === -1 ? "photo" : photo ? "stamp" : "todo"));
    const thumbnail = append(card, "img");
    thumbnail.alt = "";
    thumbnail.loading = "lazy";
    thumbnail.src = photo ? urlFor(photo.image) : thumbnails[dive.file];
    if (i < 0) {
      append(card, "b", dive.name + (photo.video ? " · 短片" : ""));
      append(card, "small", dateOf(photo));
    } else {
      const [name, hint] = i === 3 ? [dive.name, "完成追光后，拍下两只海豚"] : dive.shots[i];
      append(card, "b", name);
      append(card, "small", photo ? `已拍摄 · ${dateOf(photo)}` : hint);
      const icon = $("mission").querySelector("svg").cloneNode(true);
      icon.querySelector("use").setAttribute("href", photo ? "#i-check" : "#i-focus");
      card.append(icon);
    }
    card.onclick = () => {
      if (photo) view(photo);
      else {
        book.close();
        select(region, i);
      }
    };
  }

  function render(next) {
    diary = next;
    $("diary").setAttribute("aria-pressed", String(diary));
    $("roll").setAttribute("aria-pressed", String(!diary));
    pages.replaceChildren();
    if (diary) {
      if (main === mainCount) {
        const full = collected.size === mainCount + dives.length;
        const count = full ? collected.size : mainCount;
        const row = append(pages, "div", null, "keepsake");
        append(
          row,
          "p",
          full
            ? "十二个瞬间都已收录，手记已加入海豚特别篇。"
            : "九个瞬间已拍齐。再拍三片海的海豚合影，就能把特别篇加入手记。",
        );
        const button = append(row, "button", "保存摄影手记");
        button.onclick = async () => {
          const photos = Array.from({ length: count }, (_, i) => collected.get(i).image);
          button.disabled = true;
          button.textContent = "正在排版…";
          try {
            await fieldNotes(photos);
            button.textContent = "保存摄影手记";
          } catch {
            button.textContent = "导出失败，重试";
          }
          button.disabled = false;
        };
      } else {
        append(pages, "p", "选择未完成的目标前往拍摄。集齐九个瞬间，可导出摄影手记。");
      }
      dives.forEach((region, j) => {
        append(pages, "h3", region.name);
        const grid = append(pages, "div", null, "grid");
        region.shots.forEach((_, i) => tile(grid, j, i, collected.get(key(j, i))));
      });
      const pairs = collected.size - main;
      if (pairs || main === mainCount) {
        append(pages, "h3", `特别篇 · 海豚同游　${pairs} / ${dives.length}`);
        const grid = append(pages, "div", null, "grid");
        dives.forEach((_, j) => tile(grid, j, 3, collected.get(key(j, 3))));
      }
    } else {
      append(
        pages,
        "p",
        files.length
          ? "相册保存在此浏览器中。打开照片或短片可下载原件。"
          : "点击快门拍照，长按快门录制 8 秒无声短片。",
      );
      const grid = append(pages, "div", null, "grid");
      for (const file of files) tile(grid, file.region, -1, file);
    }
  }

  function open(showDiary) {
    render(showDiary);
    pages.scrollTop = 0;
    book.showModal();
  }
  $("diary").onclick = () => render(true);
  $("roll").onclick = () => render(false);
  $("mission").onclick = () => open(true);
  $("album").onclick = () => open(false);
  $("remove").onclick = async () => {
    if ($("remove").textContent === "删除") {
      $("remove").textContent = "确认删除";
      return;
    }
    const file = current;
    $("remove").disabled = true;
    $("remove").textContent = "删除中…";
    if (request) {
      try {
        await request("delete", file.id);
      } catch {
        $("remove").textContent = "删除失败";
        $("remove").disabled = false;
        return;
      }
    }
    $("remove").disabled = false;
    files.splice(files.indexOf(file), 1);
    viewer.close();
    for (const blob of [file.image, file.video]) {
      if (!urls.has(blob)) continue;
      URL.revokeObjectURL(urls.get(blob));
      urls.delete(blob);
    }
    sync();
    render(diary);
  };
  viewer.addEventListener("close", () => {
    $("movie").pause();
    $("movie").removeAttribute("src");
    $("movie").load();
  });
  book.addEventListener("close", () => {
    pages.replaceChildren();
    $("print").removeAttribute("src");
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  });
  sync();
  return { capture, save, has: (region, i) => collected.has(key(region, i)) };
}
