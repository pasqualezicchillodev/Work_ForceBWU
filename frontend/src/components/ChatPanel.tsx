import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";

interface Msg { role: "user" | "assistant"; content: string }
interface PendingAction { id: number; tool_name: string; payload: Record<string, unknown> }

export default function ChatPanel() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [pending, setPending] = useState<PendingAction[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [resolving, setResolving] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: Event) => setInput((e as CustomEvent<string>).detail);
    window.addEventListener("chat-prefill", handler);
    return () => window.removeEventListener("chat-prefill", handler);
  }, []);

  useEffect(() => { bottomRef.current?.scrollIntoView(); }, [messages, pending]);

  const send = async () => {
    if (!input.trim() || busy) return;
    const next = [...messages, { role: "user" as const, content: input }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await api<{ reply: string; pending_actions: PendingAction[] }>(
        "/assistant/chat", { method: "POST", body: JSON.stringify({ messages: next }) });
      setMessages((m) => [...m, { role: "assistant", content: res.reply }]);
      setPending((p) => [...p, ...res.pending_actions]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: `Errore: ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (action: PendingAction, ok: boolean) => {
    if (resolving !== null) return;
    setResolving(action.id);
    try {
      await api(`/assistant/actions/${action.id}/${ok ? "confirm" : "reject"}`, { method: "POST" });
      setPending((p) => p.filter((a) => a.id !== action.id));
      setMessages((m) => [...m, { role: "assistant",
        content: ok ? `✅ Eseguito: ${action.tool_name}` : `❌ Annullato: ${action.tool_name}` }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant",
        content: `⚠️ Errore su ${action.tool_name}: ${(e as Error).message}` }]);
    } finally {
      setResolving(null);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="border-b p-3 font-semibold">Assistente</div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 text-sm">
        {messages.length === 0 && (
          <p className="text-gray-400 text-xs">
            Chiedimi di inserire dati, generare turni o spiegare gli alert.
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`rounded p-2 whitespace-pre-wrap ${
            m.role === "user" ? "bg-blue-50 ml-6" : "bg-gray-100 mr-6"}`}>
            {m.content}
          </div>
        ))}
        {pending.map((a) => (
          <div key={a.id} className="rounded border border-amber-300 bg-amber-50 p-2 text-xs space-y-1">
            <div className="font-medium">Conferma azione: {a.tool_name}</div>
            <pre className="overflow-x-auto">{JSON.stringify(a.payload, null, 1)}</pre>
            <div className="space-x-2">
              <button className="rounded bg-green-600 text-white px-2 py-0.5" disabled={resolving !== null}
                onClick={() => resolve(a, true)}>Conferma</button>
              <button className="rounded bg-red-600 text-white px-2 py-0.5" disabled={resolving !== null}
                onClick={() => resolve(a, false)}>Rifiuta</button>
            </div>
          </div>
        ))}
        {busy && <p className="text-gray-400 text-xs">Sto pensando…</p>}
        <div ref={bottomRef} />
      </div>
      <div className="border-t p-2 flex gap-1">
        <input className="border rounded px-2 py-1 flex-1" value={input}
          placeholder="Scrivi…" onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className="rounded bg-blue-600 text-white px-3" onClick={send} disabled={busy}>→</button>
      </div>
    </div>
  );
}
