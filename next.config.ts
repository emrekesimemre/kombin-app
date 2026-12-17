import type { NextConfig } from "next";
import withPWAInit, { runtimeCaching } from "@ducanh2912/next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  reloadOnOnline: true,
  workboxOptions: {
    importScripts: ["/clear-api-cache.js"],
    runtimeCaching: [
      {
        urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/api/"),
        handler: "NetworkOnly",
        options: { fetchOptions: { cache: "no-store" } },
      },
      {
        urlPattern: ({ url }) => url.hostname === 'res.cloudinary.com',
        handler: 'NetworkOnly',
      },
      ...runtimeCaching.filter((rule) => rule.options?.cacheName !== "apis"),
    ],
  },
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{
      source: "/api/:path*",
      headers: [{ key: "Cache-Control", value: "private, no-store" }],
    }];
  },
};

export default withPWA(nextConfig);
