/** @type {import('next').NextConfig} */
const nextConfig = {
    webpack(config, { isServer }) {
        if (isServer) config.externals.push({ 'node:sqlite': 'commonjs node:sqlite' });
        return config;
    },
    eslint: {
        ignoreDuringBuilds: true, // Disable ESLint during build
    },
    
};

export default nextConfig;
