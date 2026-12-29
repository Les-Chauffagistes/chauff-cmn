import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeletionConsumer } from "./index";

function fakeAuth(userIds: string[]) {
  const acks: [string, unknown][] = [];
  const fetch = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/pending")) {
      return Response.json({
        deletions: userIds.map((user_id) => ({ user_id, requested_at: "2026-01-01T00:00:00+00:00" })),
      });
    }
    acks.push([url, JSON.parse(String(init?.body))]);
    return Response.json({});
  });
  vi.stubGlobal("fetch", fetch);
  return { acks, fetch };
}

describe("createDeletionConsumer", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("confirme done et blocked, et passe les échecs", async () => {
    const { acks } = fakeAuth(["1", "2", "3"]);
    const consumer = createDeletionConsumer({
      authUrl: "http://auth/",
      token: "t",
      handler: async (id) => {
        if (id === "1") throw new Error("base indisponible");
        if (id === "2") return { blocked: "commande en cours" };
      },
    });

    expect(await consumer.runOnce()).toBe(1);
    expect(acks).toEqual([
      ["http://auth/internal/deletions/2/ack", { status: "blocked", reason: "commande en cours" }],
      ["http://auth/internal/deletions/3/ack", { status: "done" }],
    ]);
  });

  it("continue après une panne d'auth et s'arrête sur stop", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async () => new Response("", { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    const consumer = createDeletionConsumer({ authUrl: "http://auth", token: "t", handler: async () => {}, intervalMs: 10 });

    consumer.start();
    await vi.advanceTimersByTimeAsync(25);
    const calls = fetch.mock.calls.length;
    consumer.stop();
    await vi.advanceTimersByTimeAsync(50);

    expect(calls).toBeGreaterThan(1);
    expect(fetch.mock.calls.length).toBe(calls);
  });
});
