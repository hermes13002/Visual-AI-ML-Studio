import type { ApiErrorBody } from "../types/experiment";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(message: string, status: number, code = "api_error", details?: Record<string, unknown>) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const url = path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    let code = "http_error";
    let details: Record<string, unknown> | undefined;

    try {
      const body = (await response.json()) as ApiErrorBody;
      if (body.error) {
        message = body.error.message;
        code = body.error.code;
        details = body.error.details;
      } else if (body.detail) {
        message = body.detail;
      }
    } catch {
      // Fall back to default message if response body is not JSON
    }

    throw new ApiClientError(message, response.status, code, details);
  }

  return (await response.json()) as T;
}
