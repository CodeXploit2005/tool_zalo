import type { NextConfig } from "next";
import path from "node:path";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
  return {
    // Keep production builds from replacing chunks used by the default dev server.
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next" : ".next-production",
    outputFileTracingRoot: path.join(__dirname, ".."),
    async rewrites() {
      return [
        {
          source: "/api/:path*",
          destination: "http://127.0.0.1:3456/api/:path*",
        },
      ];
    },
  };
}
