import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// O Cloudflare Pages define CF_PAGES=1 no build. Lá o site é estático (dist/client) e a API
// roda em functions/; o plugin de Worker só é usado fora do Pages (dev, testes, deploy de Worker).
const pages = process.env.CF_PAGES === "1";

export default defineConfig(({ command }) => {
  // The deployment bundle must not inherit a development NODE_ENV from its host.
  if (command === "build") process.env.NODE_ENV = "production";

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(pages ? [] : [cloudflare({ configPath: "./wrangler.worker.jsonc" })]),
    ],
    build: pages ? { outDir: "dist/client", emptyOutDir: true } : undefined,
    server: {
      host: "0.0.0.0",
      port: Number(process.env.PORT || 5173),
      strictPort: true,
    },
  };
});
