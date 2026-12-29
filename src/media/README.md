# 洄游的模型、材质和声音

游玩时的水面、沙床、岩架、海草、巨藻和珊瑚都用三维网格绘制。水体颜色和分层光束由着色器计算。`reef.webp`、`kelp.webp`、`night.webp` 是三个海域的实机缩略图，只在图鉴使用。`docs/reef.webp` 是带操作界面的实机截图。

## 岩石与波光

`limestone.webp` 使用 Rob Tuytel 的 [Rock 3](https://polyhaven.com/a/rock_3)，原素材按 [CC0](https://creativecommons.org/publicdomain/zero/1.0/) 提供。原始文件为 1K JPG，包含漫反射 `rock_3_diff_1k.jpg`、环境遮蔽 `rock_3_ao_1k.jpg` 和法线 `rock_3_nor_gl_1k.jpg`。缩放至 512 × 512 后，红绿通道存储法线的两个分量，蓝通道存储结合了遮蔽的反射强度。

`swell.webp` 由本项目生成。脚本叠加 168 组方向与频率不同的波，存储水面坡度和折射后光线在下方平面汇聚的强度。运行时在不同尺度上对纹理进行平移和扰动，在水面、沙地、珊瑚和鱼身上形成流动的反光和焦散。

从仓库根目录执行以下命令可重新生成这两份材质。需要安装 FFmpeg，也可以用环境变量 `FFMPEG` 指定可执行文件。省略岩石素材目录时只更新波光。

```sh
node scripts/sea-materials.mjs /path/to/rock_3
```

## 鹿角珊瑚

`acropora.json` 来自史密森尼学会无脊椎动物学馆藏的 *Acropora secale* 扫描模型，由 [Mint 的 Staghorn Coral Specimen 页面](https://mint.gg/free-3d-models/staghorn-coral-specimen) 提供 [CC0 模型](https://mint.gg/examples/library-imports/staghorn-coral-specimen.glb)。

在 Blender 5.3 中移除标本底座、合并接缝并简化网格。对每个顶点沿多个方向检测遮挡，保存位置、遮蔽和三角形索引。两档模型每株约 9,400 和 2,700 个三角形。游戏根据光照和周围环境着色。海扇、盘状珊瑚、管海绵和植物由本项目的代码生成。

```sh
blender --background --factory-startup --python scripts/bake-coral.py -- /path/to/staghorn-coral-specimen.glb src/media/acropora.json
```

仓库已包含运行所需的材质和简化网格。日常开发、构建和离线游玩均无需下载原始素材或安装 Blender。

## 声音与标记

`ocean.mp3` 为 Sound 生成的 32 秒原创环境音，包含水流、远处的浪声和气泡。用 FFmpeg 提升 24 dB，首尾各做 0.22 秒淡入淡出后压缩。播放器用 2400 Hz 低通滤波器柔化高频。操作提示音由 Web Audio 用滤波噪声即时合成，与环境音共用音量滑杆，初始增益为 0.24。`mark.svg` 为本项目手绘的矢量标记。
