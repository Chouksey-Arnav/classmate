import type { NextConfig } from "next";

// The privacy policy and support page must show a real contact before the app is submitted (App Review 5.1.1(i), 1.2).
if (process.env.VERCEL_ENV === "production" && !process.env.SUPPORT_EMAIL) {
  throw new Error("Set SUPPORT_EMAIL in Vercel (Production) before deploying: it is the contact on /privacy, /terms and /support.");
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Classmate on the web lives at /web (it was /app). Old links and bookmarks still land there.
  redirects() {
    return [{ source: '/app', destination: '/web', permanent: false }];
  },
};

export default nextConfig;
