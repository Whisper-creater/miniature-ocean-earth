import { fileURLToPath } from "node:url";
import { defineConfig, normalizePath } from "vite";

// Resolve pnpm links once. On Windows mixed path separators can split
// Three's core from its add-ons and break discovery of the clip encoder.
const entry = (name) => normalizePath(fileURLToPath(import.meta.resolve(name)));

export default defineConfig({
  resolve: {
    alias: [
      { find: "three/addons/utils/BufferGeometryUtils.js", replacement: entry("three/addons/utils/BufferGeometryUtils.js") },
      { find: /^three$/, replacement: entry("three") },
      { find: /^mediabunny$/, replacement: entry("mediabunny") },
    ],
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "three", test: /node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
});
