
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  basePath: '/UndertaleCalculatorQuest',
  trailingSlash: true,

  typescript: {
    ignoreBuildErrors: true,
  },

  images: {
    unoptimized: true,
  },
};

export default nextConfig;
