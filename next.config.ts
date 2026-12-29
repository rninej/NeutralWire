import type { NextConfig } from "next";

const isStaticExport = process.env.NEXT_STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  output: isStaticExport ? "export" : "standalone",
  trailingSlash: isStaticExport ? true : undefined,
  images: isStaticExport ? { unoptimized: true } : undefined,
  /* config options here */
  typescript: {
    ignoreBuildErrors: false,
  },
  reactStrictMode: false,
  turbopack: {
    resolveAlias: {
      'next/link': './src/components/no-prefetch-link.tsx',
    },
  },
  // Story share card route reads these font files at runtime.
  outputFileTracingIncludes: {
    '/api/**': ['./src/app/api/og-image/fonts/*.ttf'],
  },
};

export default nextConfig;
