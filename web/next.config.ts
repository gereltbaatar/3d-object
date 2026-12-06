import type { NextConfig } from "next";

const API_ORIGIN = process.env.API_ORIGIN ?? "http://127.0.0.1:5050";

const nextConfig: NextConfig = {
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  // iPhones on the same Wi-Fi reach the AR model through this server.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.local"],
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` }];
  },
  experimental: {
    // Point-cloud reconstruction answers in one long request (about a minute).
    proxyTimeout: 10 * 60 * 1000,
    // 30+ full-resolution phone photos easily pass Next's 10MB default; Flask caps at 200MB.
    proxyClientMaxBodySize: "250mb",
  },
};

export default nextConfig;
