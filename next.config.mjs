/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  typescript: {
    // لا يتم تجاهل أخطاء TypeScript أثناء البناء
    ignoreBuildErrors: false,
  },
  eslint: {
    // ESLint مُفعّل أثناء البناء لضمان جودة الكود
    ignoreDuringBuilds: false,
  },
};

export default nextConfig;
