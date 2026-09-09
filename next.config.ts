import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['crypto'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'gateway.pinata.cloud',
      },
      {
        protocol: 'https',
        hostname: 'ipfs.io',
      },
    ],
  },
}

export default nextConfig
