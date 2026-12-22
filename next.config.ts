import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  rewrites: process.env.CAPACITOR_BUILD === "1" ? undefined : async () => [
    {
      source: "/mcp",
      destination: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://iilpkekzjbwqlvjtcbqs.supabase.co") + "/functions/v1/mcp",
    },
  ],
  poweredByHeader: false,
  reactStrictMode: true,
  output: process.env.CAPACITOR_BUILD === "1" ? "export" : undefined,
  images: process.env.CAPACITOR_BUILD === "1" ? { unoptimized: true } : undefined,
};

export default nextConfig;
