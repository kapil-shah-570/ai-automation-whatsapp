import type { NextConfig } from 'next';

// Server-side only: where the Express API lives. Never exposed to the browser.
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  // '.nosync' suffix keeps build output out of iCloud Drive sync on macOS Desktop/Documents folders.
  distDir: process.env.NEXT_DIST_DIR ?? '.next.nosync',
  // Self-contained server bundle for the Docker image (node server.js).
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  // Same-origin proxy so the httpOnly refresh cookie is first-party and no CORS is needed.
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${BACKEND_URL}/api/v1/:path*` }];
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
        ],
      },
    ];
  },
};
export default nextConfig;
