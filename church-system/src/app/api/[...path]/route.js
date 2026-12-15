// src/app/api/[...path]/route.js
// Server-side API proxy Route Handler for Next.js (App Router)
// Unlike next.config.mjs external rewrites (where Vercel Edge can strip Authorization headers
// on HTTPS -> HTTP proxies), this Node.js Route Handler explicitly forwards Authorization,
// x-auth-token, Cookie, and binary/multipart bodies intact to the Contabo VPS backend.

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const getBackendBaseUrl = () => {
  const defaultUrl =
    process.env.NODE_ENV === 'development'
      ? 'http://localhost:5000'
      : 'http://207.180.200.207:5000';

  const configured = (
    process.env.BACKEND_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    defaultUrl
  )
    .trim()
    .replace(/\/+$/, '');

  // Never proxy to an old Render URL if a stale env var is still set
  if (configured.includes('onrender.com')) {
    return defaultUrl;
  }

  return configured;
};

async function proxyRequest(request, context) {
  try {
    const params = await context.params;
    const pathSegments = Array.isArray(params?.path) ? params.path : [];
    const incomingUrl = new URL(request.url);
    const backendBase = getBackendBaseUrl();
    const targetUrl = `${backendBase}/api/${pathSegments.join('/')}${incomingUrl.search}`;

    // Copy safe request headers and explicitly preserve auth + cookies
    const forwardHeaders = new Headers();
    const hopByHop = new Set([
      'host',
      'connection',
      'keep-alive',
      'proxy-authenticate',
      'proxy-authorization',
      'te',
      'trailers',
      'transfer-encoding',
      'upgrade',
      'content-length',
      'accept-encoding',
    ]);

    request.headers.forEach((value, key) => {
      if (!hopByHop.has(key.toLowerCase())) {
        forwardHeaders.set(key, value);
      }
    });

    // Ensure Authorization / x-auth-token are preserved explicitly
    const authHeader = request.headers.get('authorization');
    const customAuthToken = request.headers.get('x-auth-token');
    if (authHeader) {
      forwardHeaders.set('authorization', authHeader);
    } else if (customAuthToken) {
      forwardHeaders.set('authorization', `Bearer ${customAuthToken}`);
    }
    if (customAuthToken) {
      forwardHeaders.set('x-auth-token', customAuthToken);
    }

    const method = request.method.toUpperCase();
    const fetchOptions = {
      method,
      headers: forwardHeaders,
      redirect: 'manual',
      cache: 'no-store',
    };

    if (method !== 'GET' && method !== 'HEAD') {
      const bodyBuffer = await request.arrayBuffer();
      if (bodyBuffer.byteLength > 0) {
        fetchOptions.body = bodyBuffer;
      }
    }

    const backendResponse = await fetch(targetUrl, fetchOptions);

    // Build response headers, preserving multiple Set-Cookie headers cleanly
    const responseHeaders = new Headers();
    backendResponse.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (
        lower === 'transfer-encoding' ||
        lower === 'content-encoding' ||
        lower === 'content-length' ||
        lower === 'connection' ||
        lower === 'set-cookie'
      ) {
        return;
      }
      responseHeaders.set(key, value);
    });

    // Preserve Set-Cookie headers (supports Node 20+ getSetCookie())
    const setCookies =
      typeof backendResponse.headers.getSetCookie === 'function'
        ? backendResponse.headers.getSetCookie()
        : backendResponse.headers.get('set-cookie')
        ? [backendResponse.headers.get('set-cookie')]
        : [];

    for (const cookie of setCookies) {
      responseHeaders.append('set-cookie', cookie);
    }

    const responseBuffer = await backendResponse.arrayBuffer();
    return new Response(responseBuffer, {
      status: backendResponse.status,
      statusText: backendResponse.statusText,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error('[API Proxy Error]:', err?.message || err);
    return new Response(
      JSON.stringify({
        success: false,
        message: 'የሰርቨር ግንኙነት ለጊዜው ተቋርጧል። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።',
        error: err?.message || 'Backend proxy error',
      }),
      {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}

export async function GET(request, context) {
  return proxyRequest(request, context);
}

export async function POST(request, context) {
  return proxyRequest(request, context);
}

export async function PUT(request, context) {
  return proxyRequest(request, context);
}

export async function PATCH(request, context) {
  return proxyRequest(request, context);
}

export async function DELETE(request, context) {
  return proxyRequest(request, context);
}

export async function OPTIONS(request, context) {
  return proxyRequest(request, context);
}
