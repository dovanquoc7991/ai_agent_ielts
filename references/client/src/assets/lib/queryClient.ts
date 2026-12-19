import { QueryClient, QueryFunction } from "@tanstack/react-query";

export const TOKEN_KEY = "auth_token";
const DOMAIN_URL = "https://huy-nguyen-ielts.com";
// const DOMAIN_URL = "http://127.0.0.1:8000";
/** Base URL of the Laravel API (same value apiRequest uses). */
export const API_BASE_URL = DOMAIN_URL;

export type ApiErrorDetail = {
  message: string;
  status: number;
  url: string;
};

const REQUEST_TIMEOUT_MS = 90000;
const DEFAULT_TIMEOUT_MESSAGE = "The request is taking longer than expected. Please wait a moment and try again.";
const DEFAULT_NETWORK_MESSAGE = "Can't connect to the server right now. Please check your internet connection and try again.";

export function notifyApiError(detail: ApiErrorDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ApiErrorDetail>("api:error", { detail }));
}

export function notifySessionExpired(detail: ApiErrorDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ApiErrorDetail>("auth:session-expired", { detail }));
}

function isAbortError(error: unknown) {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

export function getFriendlyApiErrorMessage(error: unknown, fallback = DEFAULT_NETWORK_MESSAGE) {
  if (error instanceof Error) {
    const message = error.message.trim();
    const normalized = message.toLowerCase();

    if (normalized.includes("failed to fetch") || normalized.includes("networkerror") || normalized.includes("load failed")) {
      return fallback;
    }

    if (normalized.includes("timeout") || normalized.includes("timed out") || isAbortError(error)) {
      return DEFAULT_TIMEOUT_MESSAGE;
    }

    if (message) {
      return message;
    }
  }

  return fallback;
}

function getCookie(name: string): string | null {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(";").shift() || null;
  return null;
}

async function readResponseBody(res: Response) {
  const contentType = res.headers.get("content-type");
  if (contentType && contentType.includes("application/json")) {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
  return await res.text();
}

function isHtmlResponse(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return normalized.startsWith("<!doctype html") || normalized.startsWith("<html") || normalized.includes("<pre class=\"sf-dump\"");
}

function emitHttpError(url: string, status: number, result: any, hasAuthToken: boolean) {
  const isSessionCheckEndpoint = url === "/api/user" || url === "/api/me";
  const rawMessage = result?.message || result || "Server error";
  const looksLikeExpiredSession =
    typeof rawMessage === "string" &&
    rawMessage.toLowerCase().includes("expired");
  const shouldTreatAsSessionExpired =
    hasAuthToken &&
    url !== "/api/login" &&
    (status === 401 ||
      (status === 500 && looksLikeExpiredSession));

  const message =
    shouldTreatAsSessionExpired && isSessionCheckEndpoint
      ? "Phiên đăng nhập đã hết hạn. Vui lòng xác nhận để đăng nhập lại."
      : isHtmlResponse(rawMessage)
        ? status >= 500 ? "Máy chủ đang gặp sự cố. Vui lòng thử lại sau." : "Yêu cầu không hợp lệ. Vui lòng thử lại."
        : rawMessage;

  const detail: ApiErrorDetail = { message, status, url };

  if (shouldTreatAsSessionExpired) {
    notifySessionExpired(detail);
  } else {
    notifyApiError(detail);
  }
  const error = new Error(message) as Error & { status?: number; response?: any };
  error.status = status;
  error.response = result;
  throw error;
}

function emitNetworkError(url: string, error: unknown) {
  const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
  const message = isAbortError(error)
    ? DEFAULT_TIMEOUT_MESSAGE
    : isOffline
      ? "You appear to be offline. Please check your internet connection and try again."
      : DEFAULT_NETWORK_MESSAGE;

  const detail: ApiErrorDetail = { message, status: 0, url };
  notifyApiError(detail);

  const networkError = new Error(message) as Error & { status?: number; response?: any };
  networkError.status = 0;
  networkError.response = error;
  throw networkError;
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
  token?: string | null,
  options?: { timeoutMs?: number },
): Promise<any> {
  // Always ask for JSON so Laravel returns JSON 401/422 instead of HTML redirects/errors.
  const header: Record<string, string> = { Accept: "application/json" };

  if (data && !(data instanceof FormData)) {
    header["Content-Type"] = "application/json";
  }

  if (!token) {
    token = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
  }
  const hasAuthToken = Boolean(token);
  if (token) {
    header["Authorization"] = `Bearer ${token}`;
  }

  const xsrfToken = getCookie("XSRF-TOKEN");
  if (xsrfToken) {
    header["X-XSRF-TOKEN"] = decodeURIComponent(xsrfToken);
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller
    ? window.setTimeout(() => controller.abort(), options?.timeoutMs ?? REQUEST_TIMEOUT_MS)
    : undefined;

  try {
    const res = await fetch(DOMAIN_URL + url, {
      method,
      credentials: "omit",
      headers: header,
      body: data instanceof FormData ? data : data ? JSON.stringify(data) : undefined,
      signal: controller?.signal,
    });

    const result = await readResponseBody(res);

    if (!res.ok) {
      emitHttpError(url, res.status, result, hasAuthToken);
    }

    return result;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      emitNetworkError(url, error);
    }

    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("failed to fetch") || message.toLowerCase().includes("networkerror") || message.toLowerCase().includes("load failed")) {
      emitNetworkError(url, error);
    }

    throw error;
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }
}

export const getQueryFn = <T>(): QueryFunction<T | null> =>
  async ({ queryKey, signal }) => {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };

    const token = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
    const hasAuthToken = Boolean(token);
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const url = queryKey[0] as string;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller
      ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : undefined;

    try {
      const res = await fetch(DOMAIN_URL + url, { headers, signal: signal ?? controller?.signal });
      const result = await readResponseBody(res);

      if (!res.ok) {
        emitHttpError(url, res.status, result, hasAuthToken);
      }

      return result;
    } catch (error) {
      // React Query cancellation is expected during logout/navigation. Do not
      // turn an intentional abort into a timeout notification.
      if (signal?.aborted) {
        throw error;
      }

      if (error instanceof Error && error.name === "AbortError") {
        emitNetworkError(url, error);
      }

      const message = error instanceof Error ? error.message : "";
      if (message.toLowerCase().includes("failed to fetch") || message.toLowerCase().includes("networkerror") || message.toLowerCase().includes("load failed")) {
        emitNetworkError(url, error);
      }

      throw error;
    } finally {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    }
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn(),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
