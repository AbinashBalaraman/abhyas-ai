import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, "../"),
  outputFileTracingIncludes: {
    "/api/**/*": ["../books/**/*", "../syllabus_db/**/*.md"],
    "/**/*": ["../books/**/*", "../syllabus_db/**/*.md"]
  }
};

export default nextConfig;
