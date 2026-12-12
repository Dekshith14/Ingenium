import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";

function mediapipeWasmPlugin(): Plugin {
  const wasmSrcDir = path.resolve(__dirname, "node_modules/@mediapipe/tasks-vision/wasm");
  return {
    name: "mediapipe-wasm-assets",
    configureServer(server) {
      server.middlewares.use("/mediapipe/wasm", (req, res, next) => {
        const cleanPath = (req.url || "").split("?")[0].replace(/^\/+/, "");
        if (!cleanPath || cleanPath.includes("..")) return next();
        const filePath = path.join(wasmSrcDir, cleanPath);
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return next();
        if (cleanPath.endsWith(".wasm")) {
          res.setHeader("Content-Type", "application/wasm");
        } else if (cleanPath.endsWith(".js")) {
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        }
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle() {
      if (!fs.existsSync(wasmSrcDir)) return;
      const outDir = path.resolve(__dirname, "dist/mediapipe/wasm");
      fs.mkdirSync(outDir, { recursive: true });
      fs.cpSync(wasmSrcDir, outDir, { recursive: true });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), mediapipeWasmPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("recharts") || id.includes("d3-")) return "vendor-charts";
          if (id.includes("monaco-editor") || id.includes("@monaco-editor")) return "vendor-monaco";
          if (id.includes("@mediapipe")) return "vendor-mediapipe";
          if (id.includes("framer-motion")) return "vendor-motion";
          if (id.includes("@radix-ui") || id.includes("lucide-react")) return "vendor-ui";
          if (id.includes("react-router") || id.includes("react-dom") || id.includes("/react/")) {
            return "vendor-react";
          }
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
