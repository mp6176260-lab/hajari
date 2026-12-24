// Cloudflare Pages Function: same-origin proxy for /health and /health/* -> Render backend.
// Reuses the /api proxy logic while keeping this file standalone (no extra route exposed).

interface ProxyEnv {
  API_BACKEND_URL?: string;
}

interface PagesContext {
  request: Request;
  env: ProxyEnv;
}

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

  const incomingUrl = new URL(request.url);
  if (incomingUrl.pathname !== "/health" && incomingUrl.pathname !== "/health/db") {
    return jsonError(404, "Not found", "NOT_FOUND");
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(`${backendBase}${incomingUrl.pathname}${incomingUrl.search}`);
  } catch {
    return jsonError(500, "Invalid API_BACKEND_URL configuration.", "PROXY_CONFIG_ERROR");
  }

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl.toString(), {
      method: request.method,
      headers: { accept: request.headers.get("accept") ?? "application/json" },
      redirect: "manual",
    });
  } catch {
    return jsonError(502, "Backend health check is temporarily unreachable.", "API_UNREACHABLE");
  }

  const responseHeaders = new Headers(upstream.headers);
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
