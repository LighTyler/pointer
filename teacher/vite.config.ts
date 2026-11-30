import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  base: "/pointer/teacher/",
  build: {
    outDir: fileURLToPath(new URL("../dist/teacher", import.meta.url)),
    emptyOutDir: false
  }
});