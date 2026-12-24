export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const rawBase = import.meta.env.VITE_API_BASE_URL ?? "";
export const API_BASE_URL = String(rawBase).trim().replace(/\/+$/, "");

let memoryCsrfToken: string | null = null;

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function setCsrfToken(token: string | null): void {
  memoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  return readCookie("hajri_csrf") || memoryCsrfToken;
}

export async function ensureCsrfToken(): Promise<string> {
  const existing = getCsrfToken();
  if (existing) return existing;
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/auth/csrf`, {
      method: "GET",
      credentials: "include",
    });
  } catch {
    throw new ApiError(
      0,
      "Cannot reach the backend API server. Make sure the backend is running (port 4000 locally) and try again.",
      "API_UNREACHABLE",
    );
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      res.status >= 500
        ? "Cannot reach the backend API server. Start the backend server (backend/.env + npm run dev) or wait a moment if it is waking up."
        : "Could not initialize security token.",
      res.status >= 500 ? "API_UNREACHABLE" : "CSRF_INIT_FAILED",
    );
  }
  const data = (await res.json()) as { csrfToken?: string };
  if (!data.csrfToken) {
    throw new ApiError(500, "Missing security token from server.");
  }
  memoryCsrfToken = data.csrfToken;
  return data.csrfToken;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const isMutation = method !== "GET";

  let url = `${API_BASE_URL}${path}`;
  if (options.query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (isMutation) {
    const token = await ensureCsrfToken();
    headers["X-CSRF-Token"] = token;
  }

  const res = await fetch(url, {
    method,
    credentials: "include",
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const payload = (await res.json()) as { error?: string; code?: string };
      if (payload.error) message = payload.error;
      if (payload.code) code = payload.code;
    } catch {
      // Non-JSON error body
    }
    // If CSRF cookie went stale, clear cached token so the next attempt fetches a fresh one.
    if (code === "CSRF_INVALID") {
      memoryCsrfToken = null;
    }
    throw new ApiError(res.status, message, code);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
