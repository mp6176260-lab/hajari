import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Pure React + TypeScript + Vite SPA config for Vercel deployment.
// During local development, /api and /health proxy to the local Express backend.
export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routeFileIgnorePattern: "(api|\\.server\\.)",
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(process.cwd(), "./src"),
    },
  },
  server: {
    port: 8080,
    proxy: {
      "/api": {
        target: process.env["API_PROXY_TARGET"] || "http://localhost:4000",
        changeOrigin: true,
      },
      "/health": {
        target: process.env["API_PROXY_TARGET"] || "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
});
