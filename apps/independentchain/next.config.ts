import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Lint runs as a dedicated CI step with pinned tooling; keep build independent.
  eslint: { ignoreDuringBuilds: true },
  // API routes require a server runtime; do not use static export.
  images: { unoptimized: true },
};

export default nextConfig;
