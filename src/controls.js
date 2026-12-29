import oceanAudio from "./media/ocean.mp3";

const $ = (id) => document.getElementById(id);

export function bindWater(canvas, ocean, tool, awaken, sfx) {
  const fingers = new Map();
  let pinch = null;
  let slide = null;
  let painting = false;
  let pending = 0;
  let previous = -1;
  let lastPower = -1;
  let lastSpot;
  const time = () => performance.now() / 1000;

  function placeZoom() {
    const button = $("zoom");
    button.hidden = ocean.zoom < 1.01 && !ocean.shifted;
    button.textContent = ocean.zoom < 1.01 ? "视角复位" : `${ocean.zoom.toFixed(1)}×　复位`;
  }
  function distance() {
    const [a, b] = fingers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  function touch(start) {
    if (!painting || fingers.size !== 1) return;
    const point = fingers.values().next().value;
    const now = time();
    const mode = tool();
    const moved = start || Math.hypot(point.x - lastSpot.x, point.y - lastSpot.y) >= 5;
    if (!start && mode === "draw" && !moved) return;
    if (!start && ((!moved && now - previous < 0.14) || now - previous < 0.015)) return;
    if (!start && mode === "pulse" && now - previous < 0.5) return;
    ocean.interact(mode, point.x, point.y, start);
    if (start || (mode !== "draw" && moved && now - lastPower > 0.95)) {
      sfx(mode, point.x / canvas.clientWidth);
      lastPower = now;
    }
    previous = now;
    lastSpot = point;
  }
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 2 && !ocean.school.chase.active && !fingers.size) {
      canvas.setPointerCapture(e.pointerId);
      slide = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.style.cursor = "grabbing";
      return;
    }
    if (e.button !== 0) return;
    awaken();
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) {
      painting = true;
      if (e.pointerType === "touch") pending = time() + 0.085;
      else touch(true);
    } else if (fingers.size === 2) {
      pending = 0;
      if (ocean.school.sketch.drawing) ocean.school.sketch.clear();
      painting = false;
      const [a, b] = fingers.values();
      pinch = { distance: distance(), zoom: ocean.zoom, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (slide?.id === e.pointerId) {
      ocean.slide(e.clientX - slide.x, e.clientY - slide.y);
      slide.x = e.clientX;
      slide.y = e.clientY;
      placeZoom();
      return;
    }
    if (!fingers.has(e.pointerId)) return;
    if (pending) {
      pending = 0;
      touch(true);
    }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size === 2) {
      const [a, b] = fingers.values();
      const x = (a.x + b.x) / 2,
        y = (a.y + b.y) / 2;
      const zoom = (pinch.zoom * distance()) / Math.max(pinch.distance, 1);
      if (zoom > 1 || ocean.zoom > 1) ocean.aim(zoom, x, y);
      ocean.slide(x - pinch.x, y - pinch.y);
      pinch.x = x;
      pinch.y = y;
      placeZoom();
    } else touch(false);
  });

  function stop(e) {
    if (e.pointerId === slide?.id) {
      slide = null;
      canvas.style.cursor = "";
      return;
    }
    if (!fingers.has(e.pointerId)) return;
    if (e.type === "pointerup" && painting) {
      if (pending) touch(true);
      ocean.school.sketch.finish(ocean.school.width);
    } else if (ocean.school.sketch.drawing) ocean.school.sketch.clear();
    pending = 0;
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = null;
    painting = false;
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(type, stop);
  window.addEventListener("blur", () => {
    if (ocean.school.sketch.drawing) ocean.school.sketch.clear();
    fingers.clear();
    slide = null;
    canvas.style.cursor = "";
    pinch = null;
    painting = false;
    pending = 0;
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      awaken();
      ocean.aim(ocean.zoom * Math.exp(-e.deltaY * 0.00135), e.clientX, e.clientY);
      placeZoom();
    },
    { passive: false },
  );
  $("zoom").onclick = () => {
    ocean.aim(1);
    placeZoom();
  };
  window.addEventListener("resize", placeZoom);
  return () => {
    if (painting) awaken();
    if (!pending) touch(false);
    else if (time() >= pending) {
      pending = 0;
      touch(true);
    }
  };
}

export function setupSound(notify) {
  const sound = $("sound");
  const slider = $("volume");
  const bed = new Audio();
  bed.loop = true;
  let enabled = false;
  let context, master, noise;

  const volume = () => slider.valueAsNumber / 100;
  function refresh() {
    $("level").textContent = slider.value + "%";
    const audible = enabled && volume() > 0;
    sound.setAttribute("aria-pressed", String(audible));
    sound.querySelector("use").setAttribute("href", audible ? "#i-audio" : "#i-mute");
    if (context) master.gain.setTargetAtTime(audible ? volume() : 0, context.currentTime, 0.055);
  }
  slider.addEventListener("input", refresh);
  refresh();
  function connect() {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    const water = context.createBiquadFilter();
    water.type = "lowpass";
    water.frequency.value = 2400;
    water.Q.value = -4;
    bed.src = oceanAudio;
    context.createMediaElementSource(bed).connect(water).connect(master);
    noise = context.createBuffer(1, Math.round(context.sampleRate * 0.49), context.sampleRate);
    const channel = noise.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
  }
  sound.onclick = async () => {
    if (volume() === 0) {
      slider.value = "24";
      slider.dispatchEvent(new Event("change", { bubbles: true }));
      enabled = false;
    }
    enabled = !enabled;
    if (!enabled) {
      refresh();
      bed.pause();
      return;
    }
    try {
      if (!context) connect();
      await context.resume();
      if (!enabled) return;
      refresh();
      await bed.play();
    } catch {
      enabled = false;
      refresh();
      notify("环境音未能播放");
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (!enabled) return;
    if (document.hidden) bed.pause();
    else bed.play();
  });

  return (event, pan = 0.5) => {
    if (!enabled || !context || !volume()) return;
    const shutter = event === "shutter";
    const wake = event === "pulse" || event === "vortex";
    const start = context.currentTime;
    const duration = shutter ? 0.057 : wake ? 0.46 : 0.18;
    const source = context.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.95 + 0.1 * Math.random();
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = shutter ? 0.8 : 1.6;
    filter.frequency.setValueAtTime(shutter ? 1060 : wake ? 275 : 430, start);
    filter.frequency.exponentialRampToValueAtTime(shutter ? 330 : wake ? 92 : 580, start + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(shutter ? 0.39 : wake ? 0.57 : 0.25, start + (shutter ? 0.003 : 0.024));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    const panner = context.createStereoPanner();
    panner.pan.value = (pan - 0.5) * 0.85;
    source.connect(filter).connect(gain).connect(panner).connect(master);
    source.start(start);
    source.stop(start + duration);
  };
}
