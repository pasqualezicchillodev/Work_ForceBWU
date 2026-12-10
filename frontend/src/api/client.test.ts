import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../lib/i18n";
import { api, apiFetch } from "./client";

function mockFetch() {
  const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const headersOf = (fetchMock: ReturnType<typeof mockFetch>) =>
  (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;

afterEach(() => {
  vi.unstubAllGlobals();
  setLang("it");
});

describe("client API", () => {
  it("manda Accept-Language con la lingua corrente a ogni richiesta", async () => {
    const fetchMock = mockFetch();
    setLang("en");
    await api("/teams");
    expect(headersOf(fetchMock)["Accept-Language"]).toBe("en");
    expect(headersOf(fetchMock)["Content-Type"]).toBe("application/json");

    fetchMock.mockClear();
    setLang("it");
    await api("/teams", { method: "POST", body: "{}" });
    expect(headersOf(fetchMock)["Accept-Language"]).toBe("it");
  });

  it("anche l'upload CSV (senza Content-Type: lo mette il browser)", async () => {
    const fetchMock = mockFetch();
    setLang("en");
    await apiFetch("/operators/import", { method: "POST", body: new FormData() });
    expect(headersOf(fetchMock)).toEqual({ "Accept-Language": "en" });
  });
});
