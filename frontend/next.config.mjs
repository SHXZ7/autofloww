/** @type {import('next').NextConfig} */
const nextConfig = process.env.NEXT_PUBLIC_CLOUDFLARE_PAGES === "1" ? {
  output: "export",
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_API_URL: "/_backend" },
} : {
  devIndicators: false,
  async headers() {
    return [
      {
        // The homepage animation frames. Their addresses carry a version number
        // (FRAME_VERSION in HeroScrollVideo.jsx), so browsers can keep them.
        source: "/hero/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
