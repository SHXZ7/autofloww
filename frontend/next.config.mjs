/** @type {import('next').NextConfig} */
const nextConfig = {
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
