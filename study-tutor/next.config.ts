import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // The Next.js dev-tools "N" badge is fixed at the bottom-left corner and
  // overlaps real UI (card buttons, chapter text) on small screens. Disable it
  // so dev and production look the same.
  devIndicators: false,
  outputFileTracingRoot: path.join(__dirname, "../"),
  outputFileTracingIncludes: {
    "/api/**/*": ["../books/**/*", "./books/**/*"],
    "/**/*": ["../books/**/*", "./books/**/*"]
  }
};

export default nextConfig;
