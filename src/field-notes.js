import { dives } from "./expedition.js";

// Build a keepsake from the actual discoveries. Decode one photo at a time,
// so exporting twelve high-DPI shots never needs twelve decoded originals.
export async function fieldNotes(photos) {
  const first = await createImageBitmap(photos[0]);
  const portrait = first.height > first.width;
  const rows = photos.length / 3;
  const tile = portrait ? 460 : 732;
  const height = Math.round(tile * (portrait ? 1.55 : 9 / 16));
  const gap = 24,
    pad = 88;
  const row = height + 166;
  const paper = document.createElement("canvas");
  paper.width = 3 * tile + 2 * gap + 2 * pad;
  paper.height = 218 + row * rows + 56;
  const ctx = paper.getContext("2d", { alpha: false });
  const ink = "#eefbff",
    mint = "#9deedd",
    pale = "#a1becc";
  const sans = '"Segoe UI","Microsoft YaHei","PingFang SC",sans-serif';
  const serif = '"Songti SC","SimSun",serif';
  const width = paper.width;
  const gradient = ctx.createLinearGradient(0, 0, width, paper.height);
  gradient.addColorStop(0, "#092c40");
  gradient.addColorStop(0.53, "#051e30");
  gradient.addColorStop(1, "#031525");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, paper.height);
  const label = (text, x, y, color, font, align = "left") => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  ctx.drawImage(document.querySelector(".brand img"), pad - 4, 63, 102, 102);
  label("洄 游", pad + 123, 141, ink, "bold 68px " + serif);
  label("S H O A L", pad + 326, 130, mint, "600 28px " + sans);
  label("水下摄影手记", width - pad, 111, ink, "600 35px " + sans, "right");
  label("O C E A N   F I E L D   N O T E S", width - pad, 154, pale, "500 18px " + sans, "right");

  const chapters = [
    ...dives.map(({ name, subtitle, shots }) => ({ name, subtitle, captions: shots.map(([caption]) => caption) })),
    { name: "海豚同游", subtitle: "DOLPHIN ENCOUNTERS", captions: dives.map(({ name }) => name) },
  ];
  for (let r = 0; r < rows; r++) {
    const chapter = chapters[r];
    const y = 218 + r * row;
    ctx.fillStyle = "#345162";
    ctx.fillRect(pad, y, width - 2 * pad, 2);
    label("0" + (r + 1), pad, y + 59, mint, "600 26px " + sans);
    label(chapter.name, pad + 65, y + 61, ink, "600 34px " + serif);
    label(chapter.subtitle, width - pad, y + 57, pale, "500 22px " + sans, "right");
    for (let i = 0; i < 3; i++) {
      const index = r * 3 + i;
      const image = index === 0 ? first : await createImageBitmap(photos[index]);
      const x = pad + i * (tile + gap);
      const scale = Math.max(tile / image.width, height / image.height);
      const w = tile / scale,
        h = height / scale;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, y + 90, tile, height, 14);
      ctx.clip();
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, (image.width - w) / 2, (image.height - h) / 2, w, h, x, y + 90, tile, height);
      ctx.restore();
      image.close();
      label(chapter.captions[i], x + 1, y + 132 + height, ink, "500 25px " + sans);
      label(String(index + 1).padStart(2, "0"), x + tile - 1, y + 130 + height, pale, "500 20px " + sans, "right");
    }
  }

  const jpg = await new Promise((resolve) => paper.toBlob(resolve, "image/jpeg", 0.95));
  const link = document.createElement("a");
  link.href = URL.createObjectURL(jpg);
  link.download = `洄游-摄影手记-${photos.length}张.jpg`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
