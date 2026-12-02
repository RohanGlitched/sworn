import type { NextConfig } from "next";
import { execSync } from "node:child_process";

function buildHash(): string {
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "local";
  }
}

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: { SWORN_BUILD: process.env.SWORN_BUILD || buildHash() },
  // The register's published data ships with the server functions.
  outputFileTracingIncludes: { "/**": ["./data/public/**/*"] },
};

export default config;
