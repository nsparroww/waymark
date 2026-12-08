import type { NextConfig } from 'next';

// Pages depend on the signed-in user (progress, votes), so they render per request.
const nextConfig: NextConfig = {};

export default nextConfig;
