import { defineConfig } from "vite";

// Port berbeda dari frontend lama (5173) supaya keduanya bisa jalan bersamaan.
export default defineConfig({
  server: { port: 5174 },
});
