import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["mammoth", "unpdf", "pg", "nodemailer"],
  staticPageGenerationTimeout: 120,
};

export default nextConfig;
