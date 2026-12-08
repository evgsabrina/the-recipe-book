import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => {
  // The deployment bundle must not inherit a development NODE_ENV from its host.
  if (command === "build") process.env.NODE_ENV = "production";

  return {
    plugins: [react(), tailwindcss(), cloudflare()],
    server: {
      host: "0.0.0.0",
      port: Number(process.env.PORT || 5173),
      strictPort: true,
    },
  };
});
