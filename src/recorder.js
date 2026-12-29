// A canvas stream keeps recording available on browsers without WebCodecs.
function streamClip(canvas) {
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { videoBitsPerSecond: 9000000 });
  const close = () => stream.getTracks().forEach((track) => track.stop());
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  recorder.start();
  return {
    add() {},
    finish() {
      return new Promise((resolve) => {
        recorder.onstop = () => {
          close();
          resolve(new Blob(chunks, { type: recorder.mimeType }));
        };
        recorder.stop();
      });
    },
    abort: close,
  };
}

// Keep the view and photos at full resolution. Encoders get even dimensions
// and at most 1080p, in either orientation.
function surface(canvas, maxLength, maxHeight) {
  const { width, height } = canvas;
  const ratio = Math.min(1, maxLength / Math.max(width, height), maxHeight / Math.min(width, height));
  const frame = document.createElement("canvas");
  frame.width = 2 * Math.floor((width * ratio) / 2);
  frame.height = 2 * Math.floor((height * ratio) / 2);
  const context = frame.getContext("2d", { alpha: false });
  return { frame, copy: () => context.drawImage(canvas, 0, 0, frame.width, frame.height) };
}

export function setupRecorder(canvas, ocean, album, getRegion, notify) {
  const status = document.getElementById("recording");
  const button = document.getElementById("shutter");
  let active, pressTimer, held;
  // Some video drivers need several seconds for their first capability query.
  // An immediate recording can use the software encoder while that runs.
  let encodersReady = false;
  if (window.VideoEncoder) {
    VideoEncoder.isConfigSupported({ codec: "avc1.640028", width: 1920, height: 1080 })
      .then(({ supported }) => {
        encodersReady = supported;
      })
      .catch(() => {
        encodersReady = false;
      });
  }

  function fail(take) {
    if (active === take) {
      active = null;
      status.hidden = true;
    }
    take.clip?.abort();
    notify("当前浏览器无法录制短片，可以改用拍照");
  }

  async function stop() {
    const take = active;
    if (!take) return;
    active = null;
    status.hidden = true;
    if (!take.clip) return notify("已取消录制");
    try {
      await take.pending;
      if (take.failed) return;
      const video = await take.clip.finish();
      if (!video.size) return notify("未能录制画面");
      const { id, region } = take;
      if (await album.save({ id, region, video, shots: [], image: await take.poster })) notify("短片已存入相册");
    } catch {
      fail(take);
    }
  }

  function frame(now) {
    const take = active;
    if (!take?.clip) return;
    const age = Math.max(0, (now - take.start) / 1000);
    if (age >= 8) return stop();
    const index = Math.floor(age * 30);
    if (index <= take.last || take.pending) return;
    if (Math.floor(index / 30) !== Math.floor(take.last / 30))
      status.textContent = `录制中　${8 - Math.floor(age)} s`;
    take.last = index;
    take.surface.copy();
    take.pending = Promise.resolve(take.clip.add(index))
      .catch(() => {
        take.failed = true;
        fail(take);
      })
      .finally(() => {
        take.pending = null;
      });
  }

  async function toggle() {
    if (active) return stop();
    const take = { region: getRegion(), last: -1, surface: surface(canvas, 1920, 1080) };
    active = take;
    status.hidden = false;
    status.textContent = "准备录制…";
    try {
      const { frame: target } = take.surface;
      const clip = window.VideoEncoder
        ? await (await import("./clip.js")).createClip(target, encodersReady)
        : streamClip(target);
      if (active !== take) return clip.abort();
      take.clip = clip;
      take.start = performance.now();
      take.id = Date.now();
      ocean.draw();
      frame(take.start);
      const cover = surface(canvas, 570, 570);
      cover.copy();
      take.poster = new Promise((resolve) => cover.frame.toBlob(resolve, "image/jpeg", 0.85));
    } catch {
      fail(take);
    }
  }

  status.onclick = stop;
  window.addEventListener("resize", stop);
  button.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    held = false;
    button.setPointerCapture(e.pointerId);
    pressTimer = setTimeout(() => {
      held = true;
      toggle();
    }, 550);
  });
  button.addEventListener("lostpointercapture", () => clearTimeout(pressTimer));
  button.addEventListener(
    "click",
    (e) => {
      if (held && e.detail) e.stopImmediatePropagation();
      held = false;
    },
    true,
  );
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  return { toggle, stop, frame };
}
