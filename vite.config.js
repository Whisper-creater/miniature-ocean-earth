import { defineConfig } from "vite";

export default defineConfig({
  // Resolve the core and add-on imports to one copy on Windows pnpm checkouts.
  resolve: { dedupe: ["three"] },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "three", test: /node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
});
