import type { NextConfig } from "next";
import { HOME } from "./lib/config.ts";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The home page is the home alliance's dashboard.
  async redirects() {
    return [{ source: "/", destination: `/${HOME.tag}`, permanent: false }];
  },
};

export default nextConfig;
