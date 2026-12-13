import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    const imagorUrl = process.env.IMAGOR_INTERNAL_URL?.replace(/\/$/, "");
    if (!imagorUrl) return [];

    // Production routes /images in Traefik. This rewrite keeps local
    // development on the same origin when IMAGOR_INTERNAL_URL is set.
    return [
      {
        source: "/images/:path*",
        destination: `${imagorUrl}/:path*`,
      },
    ];
  },
  /* config options here */
  outputFileTracingIncludes: {
    "/": [
      "./assets/licenses-dcat.rdf",
      "./assets/licenses-skos.rdf",
      "./assets/licenses-spdx.json",
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "www.hammerhai.eu",
        port: "",
        pathname: "/wp-content/uploads/**",
      },
    ],
  },
};

export default nextConfig;
