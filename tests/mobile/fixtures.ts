import { test as base, expect, type BrowserContext } from "@playwright/test";

const userId = "00000000-0000-4000-8000-000000000010";
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
};

/** Fully local Supabase HTTP boundary. Never fall through to a remote host. */
export async function mockMobileBackend(context: BrowserContext) {
  const rows = new Map<string, Record<string, unknown>>();
  await context.addInitScript(id => {
    if (!["http:", "https:"].includes(location.protocol)) return;
    if (sessionStorage.getItem("__mobileSeeded")) return;
    sessionStorage.setItem("__mobileSeeded", "1");
    const key = "sb-127-auth-token";
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      access_token: `local-test-${id}`, refresh_token: `local-refresh-${id}`,
      token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id, email: "mobile@example.test", aud: "authenticated", role: "authenticated",
        app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
    }));
  }, userId);
  await context.route(url => !["127.0.0.1", "localhost"].includes(url.hostname) || url.port === "9", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/auth/v1/user") {
      const id = request.headers().authorization?.replace(/^Bearer local-test-/, "");
      if (!id) return route.fulfill({ status: 401, headers, json: { message: "Invalid session" } });
      return route.fulfill({ status: 200, headers, json: {
        id, email: "mobile@example.test", aud: "authenticated", role: "authenticated",
        app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z",
      } });
    }
    if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204, headers });
    if (url.pathname === "/rest/v1/user_data") {
      const payload = request.postDataJSON() as Record<string, unknown> | null;
      const id = url.searchParams.get("user_id")?.replace(/^eq\./, "") ?? String(payload?.user_id ?? userId);
      if (request.method() === "GET") return route.fulfill({ status: 200, headers, json: rows.has(id) ? [rows.get(id)] : [] });
      const row = { ...rows.get(id), ...payload, user_id: id, updated_at: new Date().toISOString() };
      rows.set(id, row);
      return route.fulfill({ status: 200, headers, json: row });
    }
    if (url.pathname === "/rest/v1/profiles") return route.fulfill({ status: 200, headers, json: [] });
    return route.fulfill({ status: 404, headers, json: { message: `Unmocked local endpoint: ${url.pathname}` } });
  });
}

export const test = base.extend<{ backend: void }>({
  backend: [async ({ context }, use) => {
    await mockMobileBackend(context);
    await use();
  }, { auto: true }],
});

export { expect };
