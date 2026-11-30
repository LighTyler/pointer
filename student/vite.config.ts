import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  base: "/pointer/student/",
  build: {
    outDir: fileURLToPath(new URL("../dist/student", import.meta.url)),
    emptyOutDir: false
  }
});