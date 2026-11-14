import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // API routes require a server runtime; do not use static export.
  images: { unoptimized: true },
};

export default nextConfig;
