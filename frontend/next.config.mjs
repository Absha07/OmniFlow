import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["three", "@react-three/fiber", "@react-three/drei"],
  webpack: (config) => {
    // Dedupe three only — do not alias react (Next 15 needs React 19's cache())
    config.resolve.alias = {
      ...config.resolve.alias,
      three: path.resolve(__dirname, "../node_modules/three"),
    };
    return config;
  },
};

export default nextConfig;
