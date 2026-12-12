/**
 * supabaseClient.ts — minimal fetch-based PostgREST client (no new deps).
 *
 * Server-side only. Credentials come from Netlify env vars, never code:
 *   SUPABASE_URL            e.g. https://<project>.supabase.co
 *   SUPABASE_SECRET_KEY     sb_secret_… key (preferred), or
 *   SUPABASE_SERVICE_ROLE_KEY  legacy service_role JWT (accepted alias)
 * Both bypass RLS; RLS is enabled with no policies, so the publishable
 * key alone can access nothing. Never expose either key to the frontend.
 *
 * Header rule (matches import/import.mjs, verified there): the key always
 * goes in `apikey`. New sb_secret_ keys are apikey-only — sending one as
 * a Bearer token is rejected. A legacy service_role JWT additionally goes
 * in `Authorization: Bearer …`, because PostgREST derives the DB role
 * from that header; apikey alone would fall back to the anon role and
 * RLS would block every table.
 */

export class SupabaseError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: string;
  readonly hint?: string;
  readonly table?: string;
  readonly operation: string;

  constructor(
    message: string,
    init: {
      status: number;
      code?: string;
      details?: string;
      hint?: string;
      table?: string;
      operation: string;
    },
  ) {
    super(message);
    this.name = "SupabaseError";
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.hint = init.hint;
    this.table = init.table;
    this.operation = init.operation;
  }
}

export interface SupabaseClientOptions {
  url?: string;
  key?: string;
  /** Per-request timeout. Default 15s (Netlify function limit is ~10-26s). */
  timeoutMs?: number;
  /** Injectable for tests. Defaults to global fetch (Node 18+ / Netlify). */
  fetchImpl?: typeof fetch;
}

export interface SupabaseClient {
  /** All rows of a table, paginated (PostgREST caps a response at 1000). */
  selectAll<T = Record<string, unknown>>(
    table: string,
    order?: string,
  ): Promise<T[]>;
  /** Rows matching a raw PostgREST query string, e.g. "key=eq.state_version". */
  select<T = Record<string, unknown>>(
    table: string,
    query: string,
  ): Promise<T[]>;
  /** Insert-or-update by primary key, chunked. */
  upsert(
    table: string,
    rows: Record<string, unknown>[],
    primaryKey: string,
  ): Promise<void>;
  /** Delete rows by primary-key values, chunked. */
  deleteByIds(table: string, primaryKey: string, ids: unknown[]): Promise<void>;
}

const PAGE_SIZE = 1000;
const WRITE_CHUNK = 200;

/**
 * PostgREST bulk insert/upsert requires every object in the array to have
 * exactly the same keys ("All object keys must match", HTTP 400). Rows from
 * stateMapping omit undefined optional fields, so one batch can mix key
 * sets (e.g. nfc_cards with/without `label`/`revoked_at` — live bug
 * 2026-12-12 when linking a card). Group rows by key-set signature so each
 * request is homogeneous. Grouping (not null-filling) preserves semantics:
 * an omitted column keeps its DB default on insert and its stored value on
 * update, whereas an invented null would overwrite data and can violate
 * NOT NULL DEFAULT columns.
 */
export function groupRowsByKeySet(
  rows: Record<string, unknown>[],
): Record<string, unknown>[][] {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of rows) {
    const signature = Object.keys(row).sort().join("\u0000");
    const group = groups.get(signature);
    if (group) group.push(row);
    else groups.set(signature, [row]);
  }
  return [...groups.values()];
}

export function resolveSupabaseEnv(options?: SupabaseClientOptions): {
  url: string;
  key: string;
} {
  const url = (options?.url ?? process.env.SUPABASE_URL ?? "")
    .trim()
    .replace(/\/$/, "");
  const key = (
    options?.key ??
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    ""
  ).trim();
  if (!url || !key) {
    throw new SupabaseError(
      "Supabase is not configured: set SUPABASE_URL and SUPABASE_SECRET_KEY " +
        "(or SUPABASE_SERVICE_ROLE_KEY) in the server environment.",
      { status: 0, operation: "configure" },
    );
  }
  return { url, key };
}

export function createSupabaseClient(
  options?: SupabaseClientOptions,
): SupabaseClient {
  const { url, key } = resolveSupabaseEnv(options);
  const timeoutMs = options?.timeoutMs ?? 15_000;
  const fetchImpl = options?.fetchImpl ?? fetch;

  const headers = (extra?: Record<string, string>): Record<string, string> => ({
    apikey: key,
    ...(key.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${key}` }),
    ...extra,
  });

  async function request(
    operation: string,
    table: string,
    path: string,
    init: { method: string; body?: unknown; prefer?: string; range?: string },
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(`${url}/rest/v1/${path}`, {
        method: init.method,
        headers: headers({
          ...(init.body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
          ...(init.prefer ? { Prefer: init.prefer } : {}),
          ...(init.range ? { Range: init.range, "Range-Unit": "items" } : {}),
        }),
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      const timedOut = err instanceof Error && err.name === "AbortError";
      throw new SupabaseError(
        timedOut
          ? `Supabase ${operation} on ${table} timed out after ${timeoutMs}ms`
          : `Supabase ${operation} on ${table} network error: ${err instanceof Error ? err.message : String(err)}`,
        { status: 0, table, operation },
      );
    } finally {
      clearTimeout(timer);
    }

    const text = await res.text();
    if (!res.ok) {
      let parsed: {
        message?: string;
        code?: string;
        details?: string;
        hint?: string;
      } = {};
      try {
        parsed = JSON.parse(text);
      } catch {
        /* non-JSON error body */
      }
      throw new SupabaseError(
        `Supabase ${operation} on ${table} failed (HTTP ${res.status}): ` +
          (parsed.message ?? text.slice(0, 500)),
        {
          status: res.status,
          code: parsed.code,
          details: parsed.details,
          hint: parsed.hint,
          table,
          operation,
        },
      );
    }
    return text ? JSON.parse(text) : null;
  }

  return {
    async selectAll<T = Record<string, unknown>>(
      table: string,
      order?: string,
    ): Promise<T[]> {
      const rows: T[] = [];
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const query = `select=*${order ? `&order=${encodeURIComponent(order)}` : ""}`;
        const page = (await request("select", table, `${table}?${query}`, {
          method: "GET",
          range: `${offset}-${offset + PAGE_SIZE - 1}`,
        })) as T[];
        rows.push(...page);
        if (page.length < PAGE_SIZE) return rows;
      }
    },

    async select<T = Record<string, unknown>>(
      table: string,
      query: string,
    ): Promise<T[]> {
      return request("select", table, `${table}?${query}`, {
        method: "GET",
      }) as Promise<T[]>;
    },

    async upsert(table, rows, primaryKey) {
      for (const group of groupRowsByKeySet(rows)) {
        for (let i = 0; i < group.length; i += WRITE_CHUNK) {
          await request(
            "upsert",
            table,
            `${table}?on_conflict=${encodeURIComponent(primaryKey)}`,
            {
              method: "POST",
              body: group.slice(i, i + WRITE_CHUNK),
              prefer: "resolution=merge-duplicates,return=minimal",
            },
          );
        }
      }
    },

    async deleteByIds(table, primaryKey, ids) {
      for (let i = 0; i < ids.length; i += WRITE_CHUNK) {
        const list = ids
          .slice(i, i + WRITE_CHUNK)
          .map((id) => `"${String(id).replace(/"/g, '\\"')}"`)
          .join(",");
        await request(
          "delete",
          table,
          `${table}?${encodeURIComponent(primaryKey)}=in.(${encodeURIComponent(list)})`,
          {
            method: "DELETE",
            prefer: "return=minimal",
          },
        );
      }
    },
  };
}
