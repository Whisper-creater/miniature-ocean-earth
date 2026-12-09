# 微缩海洋地球

[打开在线预览](https://whisper-creater.github.io/miniature-ocean-earth/)

在浏览器里探索一颗微缩海洋地球。可以从太空旋转地球，在陆地和水下漫游，也可以跟着鱼群游动。

- 点击或轻触水域，鱼会朝标记周围的不同位置游去。再次点选可以改目标。
- 外太空视角支持拖拽旋转、滚轮和双指缩放。水下视角用 `WASD` 游动、`Q` 和 `E` 升降。
- 鱼群数量可以调为 20 至 240 条。按「复位」可回到初始视角并清除集合点。

项目使用 Three.js 和 Vite。地形、海洋、地标和鱼模型由代码生成，页面可作为纯静态站点运行。

## 本地运行

使用 Node.js 24 和 `package.json` 指定的 pnpm 版本。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

运行 `pnpm test` 检查召鱼和模型间距。运行 `pnpm build --base=./` 构建可放在仓库子路径下的 `dist/`。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。
