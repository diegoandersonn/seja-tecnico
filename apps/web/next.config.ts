import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // o motor e os dados são pacotes TypeScript do monorepo, compilados pelo Next
  transpilePackages: ["@seja/engine", "@seja/data"],
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: "http://localhost:4000/api/:path*" }];
  },
};

export default nextConfig;
