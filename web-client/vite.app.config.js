// The studio for the Windows and Android apps: npm run build:app → dist-app/, which app/Maui packs.
// Always a normal production build. Never --mode: many modules add test hooks in any other mode.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { appBuild } from "./build/appBuild.js";

export default defineConfig({
  plugins: [appBuild(), react()],
  build: { outDir: "dist-app", emptyOutDir: true },
});
