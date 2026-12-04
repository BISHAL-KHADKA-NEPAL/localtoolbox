/**
 * Test server: Serve dist/ with headers from dist/_headers
 * This simulates Cloudflare Pages' header behavior for Playwright tests.
 */

import { createServer } from 'http';
import { readFileSync, existsSync, statSync } from 'fs';
import { resolve, join, extname } from 'path';

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

const PORT = 4321;
const DIST_DIR = resolve('dist');

// Parse headers from dist/_headers
function parseHeaders(): Map<string, string> {
  const headersPath = join(DIST_DIR, '_headers');
  if (!existsSync(headersPath)) {
    console.error('dist/_headers not found. Run npm run generate:headers first.');
    process.exit(1);
  }

  const content = readFileSync(headersPath, 'utf-8');
  const headers = new Map<string, string>();

  // Find the /* block which contains all global headers
  const lines = content.split('\n');
  let inGlobalBlock = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '/*') {
      inGlobalBlock = true;
      continue;
    }
    if (inGlobalBlock && trimmed && !trimmed.startsWith('#')) {
      const colonIndex = trimmed.indexOf(':');
      if (colonIndex > 0) {
        const key = trimmed.slice(0, colonIndex).trim();
        const value = trimmed.slice(colonIndex + 1).trim();
        headers.set(key, value);
      }
    }
    // Stop at the next path-specific block
    if (inGlobalBlock && trimmed && !trimmed.startsWith('#') && trimmed.endsWith('/*')) {
      break;
    }
  }

  return headers;
}

// MIME types for static files
const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const headers = parseHeaders();
console.log('Loaded headers from dist/_headers:');
for (const [key, value] of headers) {
  console.log(`  ${key}: ${value}`);
}

const server = createServer((req, res) => {
  // strip query string before resolving the file path
  const url = (req.url || '/').split('?')[0];
  let filePath = join(DIST_DIR, url);

  // Handle directory requests
  if (url.endsWith('/')) {
    filePath = join(filePath, 'index.html');
  }

  // Try to find the file (existsSync is true for directories too, so check isFile)
  if (!isFile(filePath)) {
    // Try .html extension for clean URLs
    if (isFile(filePath + '.html')) {
      filePath += '.html';
    } else if (isFile(join(filePath, 'index.html'))) {
      filePath = join(filePath, 'index.html');
    } else {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>404 Not Found</h1>');
      return;
    }
  }

  const ext = extname(filePath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  try {
    const content = readFileSync(filePath);
    const responseHeaders: Record<string, string> = {
      'Content-Type': contentType,
      'Content-Length': content.length.toString(),
      'Cache-Control': 'public, max-age=0, must-revalidate',
    };

    // Apply headers from _headers
    for (const [key, value] of headers) {
      responseHeaders[key] = value;
    }

    // WASM files need CORP for COEP
    if (ext === '.wasm') {
      responseHeaders['Cross-Origin-Resource-Policy'] = 'cross-origin';
    }

    // Long cache for static assets
    if (url.startsWith('/_assets/') || url.startsWith('/wasm/')) {
      responseHeaders['Cache-Control'] = 'public, max-age=31536000, immutable';
    }

    // Service worker
    if (url === '/sw.js') {
      responseHeaders['Service-Worker-Allowed'] = '/';
    }

    res.writeHead(200, responseHeaders);
    res.end(content);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h1>500 Internal Server Error</h1>');
    console.error('Error serving', filePath, err);
  }
});

server.listen(PORT, () => {
  console.log(`Test server running at http://localhost:${PORT}/`);
  console.log('Serving dist/ with headers from dist/_headers');
  console.log('Press Ctrl+C to stop');
});