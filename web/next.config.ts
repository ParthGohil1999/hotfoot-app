import type { NextConfig } from 'next';
import path from 'node:path';

const root = path.resolve(__dirname);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: root,
  turbopack: {
    root,
  },
};

export default nextConfig;
