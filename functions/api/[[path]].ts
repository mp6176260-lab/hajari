// Cloudflare Pages Function: same-origin proxy for /api and /api/* -> Render backend.
// Keeps auth/CSRF cookies first-party (SameSite=Lax) even across *.pages.dev and *.onrender.com.
// Configure API_BACKEND_URL in Cloudflare Pages → Settings → Environment variables.

interface ProxyEnv {
  API_BACKEND_URL?: string;
}

interface PagesContext {
  request: Request;
  env: ProxyEnv;
}

const HOP_BY_HOP_REQUEST_HEADERS = [
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

function jsonError(status: number, error: string, code: string): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const backendBase = (env.API_BACKEND_URL ?? "").trim().replace(/\/+$/, "");

  if (!backendBase) {
    return jsonError(
      503,
      "Backend proxy is not configured. Set API_BACKEND_URL in Cloudflare Pages settings.",
      "PROXY_NOT_CONFIGURED",
    );
  }

  let targetUrl: URL;
  try {
    const incomingUrl = new URL(request.url);
    targetUrl = new URL(`${backendBase}${incomingUrl.pathname}${incomingUrl.search}`);
  } catch {
    return jsonError(500, "Invalid API_BACKEND_URL configuration.", "PROXY_CONFIG_ERROR");
  }

  const headers = new Headers(request.headers);
  for (const name of HOP_BY_HOP_REQUEST_HEADERS) {
    headers.delete(name);
  }
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) {
    headers.set("x-forwarded-for", clientIp);
  }

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl.toString(), {
      method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: "manual",
    });
  } catch {
    return jsonError(
      502,
      "Cannot reach the backend API server. It may be waking up—please wait a moment and try again.",
      "API_UNREACHABLE",
    );
  }

  const responseHeaders = new Headers(upstream.headers);
  // Cloudflare Workers fetch decodes compressed responses automatically.
  responseHeaders.delete("content-encoding");
  responseHeaders.delete("content-length");
  if (!responseHeaders.has("cache-control")) {
    responseHeaders.set("cache-control", "no-store");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
