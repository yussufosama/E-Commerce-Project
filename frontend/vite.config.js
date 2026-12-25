import { defineConfig } from "vite";
export default defineConfig(({ mode }) => ({
  define:
    mode === "preview" ? { "import.meta.env.VITE_PREVIEW_MODE": JSON.stringify("true") } : {},
  build: {
    outDir: mode === "preview" ? "dist" : "../backend/frontend-dist",
    emptyOutDir: true,
  },
  server: { proxy: { "/api": "http://127.0.0.1:5000", "/media": "http://127.0.0.1:5000" }, fs: { allow: ['..'] } },
}));
