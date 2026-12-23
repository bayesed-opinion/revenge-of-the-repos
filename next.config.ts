import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // The preview images read their fonts from disk, so the files must ship with the function.
  outputFileTracingIncludes: { "/api/card/[username]": ["./assets/*.ttf"] },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};
export default config;
