import type { NextConfig } from "next";

// The isolated ENTRY Finanzas lab (entry-platform scripts/finanzas-lab/start-console-lab.ps1)
// runs Console in its own folder under .next so it never collides with another
// build or server of this checkout. Unset everywhere else.
const labDistDir = process.env.MINERVA_CONSOLE_LAB_DIST_DIR;

const nextConfig: NextConfig = {
  ...(labDistDir === ".next/console-lab" ? { distDir: labDistDir } : {}),
  async headers() {
    return [
      {
        source: "/entry/register/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, max-age=0",
          },
          {
            key: "Pragma",
            value: "no-cache",
          },
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
      {
        source: "/minerva-entry-push-sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
