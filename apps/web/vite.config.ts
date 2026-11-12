import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "orbital-prototype-entry",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return mode === "prototype"
            ? html.replace("/src/main.tsx", "/src/prototype-main.tsx")
            : html;
        },
      },
      generateBundle() {
        if (mode !== "prototype") return;
        this.emitFile({
          type: "asset",
          fileName: "_headers",
          source:
            "/*\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Content-Type-Options: nosniff\n",
        });
      },
    },
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: "http://127.0.0.1:3001", changeOrigin: true, ws: true },
    },
  },
}));
