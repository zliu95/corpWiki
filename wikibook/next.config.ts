import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  turbopack: {
    root: '/Users/zizhanliu/Documents/work/project/corpWiki/wikibook',
  },
};

export default nextConfig;
