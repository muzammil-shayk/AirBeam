import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { origins } from "./src/lib/origins.js";

// Only in the build: the dev server needs inline scripts and a websocket.
// A <meta> tag cannot carry frame-ancestors, sandbox or reporting. Those, like
// X-Content-Type-Options and Strict-Transport-Security, must be real headers from the host.
const contentSecurityPolicy = () => {
  let policy;
  return {
    name: "content-security-policy",
    apply: "build",
    configResolved({ env }) {
      const { api, qr } = origins(env);
      policy = [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self'",
        "font-src 'self'",
        "img-src 'self' blob:", // blob: photo previews
        `connect-src 'self' ${new URL(api).origin}`,
        `frame-src ${new URL(qr).origin}`,
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join("; ");
    },
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: policy },
        injectTo: "head-prepend",
      },
    ],
  };
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  // Small images stay files: the policy above has no data: addresses.
  build: { assetsInlineLimit: 0 },
});
