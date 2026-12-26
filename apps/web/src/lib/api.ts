// Every call to our server goes through here.

export interface MatchSummary {
  id: string;
  teams: string[];
  overs: number;
  lastSeq: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: "fan" | "admin";
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = "",
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options: { body?: object; token?: string | null } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.body ? "POST" : "GET",
      headers: {
        ...(options.body && { "Content-Type": "application/json" }),
        ...(options.token && { Authorization: `Bearer ${options.token}` }),
      },
      body: options.body && JSON.stringify(options.body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data.message ?? "Something went wrong. Please try again.", data.error);
  return data as T;
}
