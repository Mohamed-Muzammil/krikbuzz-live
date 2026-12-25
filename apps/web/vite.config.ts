import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// While coding, the website runs on its own port and passes API calls on to our server.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://localhost:3000",
      "/ws": { target: "ws://localhost:3000", ws: true },
    },
  },
});
