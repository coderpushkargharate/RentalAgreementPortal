import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

// OpenStreetMap tiles are the fallback map. Google Maps JS API needs its script, tile, font and data hosts.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} https://maps.googleapis.com https://maps.gstatic.com https://checkout.razorpay.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com https://tile.openstreetmap.org https://*.razorpay.com",
  "connect-src 'self' https://maps.googleapis.com https://*.googleapis.com https://*.gstatic.com https://*.razorpay.com",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: https://api.razorpay.com https://checkout.razorpay.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://api.razorpay.com",
  "object-src 'self'",
].join('; ');

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ['mongoose', 'nodemailer', 'pdf-lib'],
  experimental: {
    // Uploads pass through proxy.ts (CSRF check); allow up to the 25 MB upload ceiling.
    proxyClientMaxBodySize: '26mb',
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=(self), payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com")' },
          ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
        ],
      },
    ];
  },
};

export default nextConfig;
