// Thin HTTP client for the Samvidhan public API. No DB, no secrets — just relays the
// documented, rate-limited, CC-BY /api/v1 contract. Base URL and optional key from env.

export const API_BASE = (process.env.SAMVIDHAN_API_BASE ?? 'http://localhost:3000/api/v1').replace(/\/+$/, '');
const API_KEY = process.env.SAMVIDHAN_API_KEY;

export type ApiResult = { data: unknown; meta?: Record<string, unknown> };
export type Query = Record<string, string | number | boolean | undefined>;

/** GET a path under the API base, with optional query params. Throws on non-2xx. */
export async function apiGet(path: string, query?: Query): Promise<ApiResult> {
  const url = new URL(API_BASE + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    }
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (API_KEY) headers.Authorization = `Bearer ${API_KEY}`;

  let res: Response;
  try {
    res = await fetch(url, { headers });
  } catch (e) {
    throw new Error(
      `Could not reach the Samvidhan API at ${API_BASE}. Is the server running / SAMVIDHAN_API_BASE set? (${
        e instanceof Error ? e.message : String(e)
      })`,
    );
  }
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const msg = (json as { error?: string })?.error ?? `HTTP ${res.status}`;
    throw new Error(`Samvidhan API ${res.status} on ${path}: ${msg}`);
  }
  return json as ApiResult;
}
