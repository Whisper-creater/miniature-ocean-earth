export const dives = [
  {
    name: "珊瑚海",
    subtitle: "CORAL SEA",
    file: "reef",
    shots: [
      ["鲸鲨过境", "等鲸鲨游进画面，按下快门"],
      ["银色盛宴", "拖动投喂，引来鱼群后拍照"],
      ["破浪而行", "在鲸鲨身边惊散鱼群，拍下水波"],
    ],
  },
  {
    name: "暮光海森",
    subtitle: "KELP FOREST",
    file: "kelp",
    shots: [
      ["双翼同游", "让两只蝠鲼同时入镜"],
      ["金色风暴", "长按制造漩涡，拍下金色鱼群"],
      ["翼下鱼潮", "在蝠鲼身旁投喂，等鱼群聚过来"],
    ],
  },
  {
    name: "月光深湾",
    subtitle: "MOONLIT BAY",
    file: "night",
    shots: [
      ["月下浮灯", "拍到三只同框的水母"],
      ["一触即亮", "惊散鱼群，拍下发光的水波"],
      ["星云之眼", "在水母旁长按漩涡，拍下环绕的鱼群"],
    ],
  },
];

export const tools = {
  feed: "轻点投喂，拖动引导鱼群",
  vortex: "长按卷起鱼群，拖动漩涡",
  pulse: "轻点激起水波，惊散鱼群",
  draw: "一笔画出路线让鱼群跟随，轻点试试爱心",
};

// All observations use the lens of the actual photo. A gesture outside a
// zoomed frame or a visitor behind the edge of the frame cannot earn a stamp.
export function observe(index, school, subjects, inFrame) {
  const visible = subjects.filter((s) => inFrame(s.position, 0.91));
  const near = (point, radius) =>
    point && visible.some(({ position: p }) => (p.x - point.x) ** 2 + (p.y - point.y) ** 2 < radius ** 2);
  const { fish, trail, eddy, time, waves } = school;
  const fresh = (p) => p && time - p.born < 4.25 && inFrame(p, 0.97);
  const pulse = waves.findLast((p) => time - p.born < 1.17 && inFrame(p, 0.97));
  const bait = trail.findLast(fresh);
  let eating = 0,
    circling = 0;
  if (bait || fresh(eddy)) {
    for (const { pos, vel, flare } of fish) {
      if (!inFrame(pos, 1)) continue;
      if (bait && flare > 0.21 && (pos.x - bait.x) ** 2 + (pos.y - bait.y) ** 2 < 3.6 ** 2) eating++;
      if (fresh(eddy)) {
        const x = pos.x - eddy.x,
          y = pos.y - eddy.y;
        if (x * x + y * y < 5.5 ** 2 && x * vel.y - y * vel.x > 4.7 && flare > 0.24) circling++;
      }
    }
  }
  const vortex = circling >= fish.length * 0.15 && time - eddy.started > 0.68;
  const gathered = eating >= fish.length * 0.034;
  if (index === 0) return [visible.length > 0, gathered, Boolean(pulse && near(pulse, 7.4))];
  if (index === 1) return [visible.length >= 2, vortex, Boolean(gathered && near(bait, 6.35))];
  return [visible.length >= 3, Boolean(pulse), Boolean(vortex && near(eddy, 4.8))];
}
