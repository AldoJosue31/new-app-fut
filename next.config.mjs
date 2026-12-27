import path from "node:path";

const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (publicKey && !publicKey.startsWith("sb_publishable_")) {
  throw new Error("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be a publishable key.");
}

/** @type {import("next").NextConfig} */
const nextConfig = {
  compiler: {
    styledComponents: true,
  },
  images: {
    unoptimized: true,
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
        ],
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "(?<host>.*\\.vercel\\.app)" }],
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
  reactStrictMode: true,
  turbopack: {
    resolveAlias: {
      "ort.bundle.min.mjs": {
        browser: "onnxruntime-web",
      },
      fs: {
        browser: "./src/lib/browserEmptyModule.js",
      },
      path: {
        browser: "./src/lib/browserEmptyModule.js",
      },
    },
  },
  webpack(config, { isServer }) {
    if (!isServer) {
      config.resolve.alias["ort.bundle.min.mjs"] = path.join(
        process.cwd(),
        "node_modules",
        "onnxruntime-web",
        "dist",
        "ort.bundle.min.mjs",
      );
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
      };
    }

    return config;
  },
};

export default nextConfig;
