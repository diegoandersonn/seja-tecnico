import type { NextConfig } from "next";

// Em produção a API fica em outro host (ex.: Render); o rewrite mantém o
// front same-origin (cookies de sessão sem CORS cross-site). Local: :4000.
const apiUrl = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  // o motor e os dados são pacotes TypeScript do monorepo, compilados pelo Next
  transpilePackages: ["@seja/engine", "@seja/data"],
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
