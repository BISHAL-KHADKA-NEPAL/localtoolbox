/**
 * Middleware to inject security headers locally.
 * Cloudflare Pages applies these via public/_headers, but the dev/preview server doesn't.
 * This ensures privacy tests can verify headers locally.
 * Uses CSP from src/lib/csp.ts as single source of truth.
 */

import { defineMiddleware } from 'astro:middleware';
import { CSP_HEADER } from '@/lib/csp';

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP_HEADER,
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
};

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();

  // Only add headers in preview/dev mode (not in static build output)
  if (import.meta.env.DEV || import.meta.env.MODE === 'preview') {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      response.headers.set(key, value);
    }
  }

  return response;
});