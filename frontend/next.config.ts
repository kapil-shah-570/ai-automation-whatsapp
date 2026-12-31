import type { NextConfig } from 'next';

// Server-side only: where the Express API lives. Never exposed to the browser.
const onVercel = !!process.env.VERCEL;
// Rewrites are fixed at build time: on Vercel a missing BACKEND_URL would send every API call to localhost.
if (onVercel && !process.env.BACKEND_URL) throw new Error('Set BACKEND_URL (the public https URL of the Express API) in the Vercel project settings, then redeploy.');
const BACKEND_URL = (process.env.BACKEND_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

const nextConfig: NextConfig = {
  // '.nosync' suffix keeps build output out of iCloud Drive sync on macOS Desktop/Documents folders.
  distDir: process.env.NEXT_DIST_DIR ?? (onVercel ? '.next' : '.next.nosync'),
  // Self-contained server bundle for the Docker image (node server.js); Vercel builds its own output.
  ...(onVercel ? {} : { output: 'standalone' as const }),
  reactStrictMode: true,
  poweredByHeader: false,
  // Reading a long document with AI can take longer than the default 30 seconds.
  experimental: { proxyTimeout: 120_000 },
  // Same-origin proxy so the httpOnly refresh cookie is first-party and no CORS is needed.
  async rewrites() {
    return [
      { source: '/api/v1/:path*', destination: `${BACKEND_URL}/api/v1/:path*` },
      // WhatsApp webhook on the website's own address too, so one public domain serves both.
      { source: '/api/webhooks/:path*', destination: `${BACKEND_URL}/api/webhooks/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
        ],
      },
    ];
  },
};
export default nextConfig;
