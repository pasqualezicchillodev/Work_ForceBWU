import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { ApiCall, createChatRunner, initialChatState } from "./chatFlow";
import { PendingAction } from "./pendingAction";

const fakeApi = (fn: (path: string, opts?: RequestInit) => Promise<unknown>): ApiCall =>
  vi.fn(fn) as unknown as ApiCall;

const labels = {
  actionLabel: (tool: string) => tool,
  cancelled: (label: string) => `❌ Annullato: ${label}`,
  actionError: (label: string, msg: string) => `⚠️ Errore su ${label}: ${msg}`,
  error: (msg: string) => `Errore: ${msg}`,
};

const act = (id: number, batch_id = "b1"): PendingAction => ({
  id,
  tool_name: "create_absence",
  payload: { operator_id: 1 },
  batch_id,
});

describe("chatFlow runner", () => {
  it("blocca click ravvicinati su azioni concorrenti e poi riprende con l'intero lotto", async () => {
    let resolveFirst!: (v: unknown) => void;
    const calls: string[] = [];
    const callApi = fakeApi(async (path: string) => {
      calls.push(path);
      if (path === "/assistant/actions/1/confirm") {
        return new Promise((r) => {
          resolveFirst = r;
        });
      }
      if (path === "/assistant/actions/2/confirm") {
        return { result: { created: "absence" } };
      }
      if (path === "/assistant/resume") {
        return {
          reply: "Tutto pronto.",
          reply_masked: "Tutto pronto.",
          resume_masked: "Esito azioni",
          pending_actions: [],
        };
      }
      throw new Error(`unexpected ${path}`);
    });

    const states: ReturnType<typeof initialChatState>[] = [];
    const busyStates: boolean[] = [];
    const runner = createChatRunner(
      { ...initialChatState(), pending: [act(1), act(2)] },
      labels,
      callApi,
      (s) => states.push(s),
      (b) => busyStates.push(b),
    );

    const p1 = runner.resolve(act(1), true);
    // Secondo click sincrono prima che il primo abbia completato: deve essere ignorato
    const p2 = runner.resolve(act(2), true);
    await p2;
    expect(calls).toEqual(["/assistant/actions/1/confirm"]);

    resolveFirst({ result: { created: "absence" } });
    await p1;
    expect(runner.state().pending).toEqual([act(2)]);

    await runner.resolve(act(2), true);
    expect(calls).toEqual([
      "/assistant/actions/1/confirm",
      "/assistant/actions/2/confirm",
      "/assistant/resume",
    ]);
    expect(runner.state().pending).toEqual([]);
    const msgs1 = runner.state().messages;
    expect(msgs1[msgs1.length - 1]?.display).toBe("Tutto pronto.");
    expect(busyStates).toContain(true);
    expect(busyStates[busyStates.length - 1]).toBe(false);
  });

  it("su errore 503 non terminale tiene l'azione in pending senza chiamare /resume", async () => {
    let failSecond = true;
    const calls: string[] = [];
    const callApi = fakeApi(async (path: string) => {
      calls.push(path);
      if (path === "/assistant/actions/1/confirm") return { result: {} };
      if (path === "/assistant/actions/2/confirm") {
        if (failSecond) throw new ApiError(503, "Service Unavailable");
        return { result: {} };
      }
      if (path === "/assistant/resume") {
        return { reply: "Fatto.", reply_masked: "Fatto.", resume_masked: "Esito", pending_actions: [] };
      }
      throw new Error(`unexpected ${path}`);
    });

    const runner = createChatRunner(
      { ...initialChatState(), pending: [act(1), act(2)] },
      labels,
      callApi,
      () => {},
      () => {},
    );

    await runner.resolve(act(1), true);
    await runner.resolve(act(2), true);
    expect(calls).toEqual(["/assistant/actions/1/confirm", "/assistant/actions/2/confirm"]);
    expect(runner.state().pending).toEqual([act(2)]);

    failSecond = false;
    await runner.resolve(act(2), true);
    expect(calls).toEqual([
      "/assistant/actions/1/confirm",
      "/assistant/actions/2/confirm",
      "/assistant/actions/2/confirm",
      "/assistant/resume",
    ]);
    expect(runner.state().pending).toEqual([]);
  });

  it("se /resume fallisce (504) conserva gli id per Riprova e non perde gli esiti su un nuovo messaggio", async () => {
    let failResume = true;
    const requestBodies: { path: string; body: unknown }[] = [];
    const callApi = fakeApi(async (path: string, opts?: RequestInit) => {
      requestBodies.push({ path, body: opts?.body ? JSON.parse(opts.body as string) : null });
      if (path === "/assistant/actions/1/confirm") {
        throw new ApiError(422, "Impossibile", "failed");
      }
      if (path === "/assistant/resume") {
        if (failResume) throw new ApiError(504, "Timeout");
        return {
          reply: "Errore spiegato.",
          reply_masked: "Errore spiegato.",
          resume_masked: "Esito FALLITA",
          pending_actions: [],
        };
      }
      if (path === "/assistant/chat") {
        return {
          reply: "Ok.",
          reply_masked: "Ok.",
          user_masked: "e adesso?",
          pending_actions: [],
          name_doubts: [],
        };
      }
      throw new Error(`unexpected ${path}`);
    });

    const runner = createChatRunner(
      {
        ...initialChatState(),
        messages: [
          { role: "user", content: "fai" },
          { role: "assistant", content: "Conferma." },
        ],
        pending: [act(1)],
      },
      labels,
      callApi,
      () => {},
      () => {},
    );

    await runner.resolve(act(1), true);
    expect(runner.state().pending).toEqual([]);
    expect(runner.state().pendingResume).toEqual([1]);

    // Un nuovo messaggio utente mentre pendingResume è ancora pendente fa prima ripartire /resume
    failResume = false;
    const sent = await runner.send("e adesso?");
    expect(sent).toEqual({ sent: true, doubt: null });
    expect(runner.state().pendingResume).toBeNull();
    expect(requestBodies.map((r) => r.path)).toEqual([
      "/assistant/actions/1/confirm",
      "/assistant/resume",
      "/assistant/resume",
      "/assistant/chat",
    ]);
    const chatMessages = (requestBodies[3].body as { messages: { role: string; content: string }[] }).messages;
    expect(chatMessages).toEqual([
      { role: "user", content: "fai", ignored_words: [] },
      { role: "assistant", content: "Conferma.", ignored_words: [] },
      { role: "user", content: "Esito FALLITA", ignored_words: [] },
      { role: "assistant", content: "Errore spiegato.", ignored_words: [] },
      { role: "user", content: "e adesso?", ignored_words: [] },
    ]);
  });

  it("retryResume ritenta /resume direttamente e ripristina la conversazione", async () => {
    let failResume = true;
    const callApi = fakeApi(async (path: string) => {
      if (path === "/assistant/actions/1/confirm") return { result: {} };
      if (path === "/assistant/resume") {
        if (failResume) throw new ApiError(504, "Timeout");
        return {
          reply: "Ripreso!",
          reply_masked: "Ripreso!",
          resume_masked: "Esito OK",
          pending_actions: [],
        };
      }
      throw new Error(`unexpected ${path}`);
    });

    const runner = createChatRunner(
      { ...initialChatState(), pending: [act(1)] },
      labels,
      callApi,
      () => {},
      () => {},
    );

    await runner.resolve(act(1), true);
    expect(runner.state().pendingResume).toEqual([1]);

    failResume = false;
    await runner.retryResume();
    expect(runner.state().pendingResume).toBeNull();
    const msgs2 = runner.state().messages;
    expect(msgs2[msgs2.length - 1]?.display).toBe("Ripreso!");
  });

  it("se il primo /resume fallisce e poi si risolve un secondo lotto, /resume riceve tutti gli id", async () => {
    let failFirstResume = true;
    const resumeCalls: number[][] = [];
    const callApi = fakeApi(async (path: string, opts?: RequestInit) => {
      if (path.startsWith("/assistant/actions/")) return { result: {} };
      if (path === "/assistant/resume") {
        const body = JSON.parse(opts?.body as string) as { action_ids: number[] };
        resumeCalls.push(body.action_ids);
        if (failFirstResume) {
          failFirstResume = false;
          throw new ApiError(504, "Timeout");
        }
        return {
          reply: "Tutti gli esiti ricevuti.",
          reply_masked: "Tutti gli esiti ricevuti.",
          resume_masked: "Esito 1, 2, 3",
          pending_actions: [],
        };
      }
      throw new Error(`unexpected ${path}`);
    });

    const a1 = act(1, "b1");
    const a2 = act(2, "b1");
    const a3 = act(3, "b2");
    const runner = createChatRunner(
      { ...initialChatState(), pending: [a1, a2, a3] },
      labels,
      callApi,
      () => {},
      () => {},
    );

    await runner.resolve(a1, true);
    await runner.resolve(a2, true);
    expect(resumeCalls).toEqual([[1, 2]]);
    expect(runner.state().pendingResume).toEqual([1, 2]);
    expect(runner.state().pending).toEqual([a3]);

    await runner.resolve(a3, true);
    expect(resumeCalls).toEqual([[1, 2], [1, 2, 3]]);
    expect(runner.state().pendingResume).toBeNull();
    expect(runner.state().pending).toEqual([]);
  });
});
