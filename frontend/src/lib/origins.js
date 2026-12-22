// The two other addresses the page talks to. vite.config.js puts both in the Content-Security-Policy.
export const origins = (env = {}) => ({
  api: env.VITE_API_URL || "https://airbeam-backend.onrender.com",
  qr: env.VITE_QR_ORIGIN || "https://airqr.vercel.app",
});
