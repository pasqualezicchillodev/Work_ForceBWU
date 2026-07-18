import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { Alert, Button, Input } from "./ui";

interface Msg { role: "user" | "assistant"; content: string }
interface PendingAction { id: number; tool_name: string; payload: Record<string, unknown> }

const ACTION_LABELS: Record<string, string> = {
  create_operator: "Crea operatore",
  create_absence: "Registra assenza",
  set_coverage: "Imposta copertura",
  run_plan: "Genera turni",
};

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  daily_hours: "Ore giornaliere",
  max_days_per_week: "Giorni max/settimana",
  overtime_allowed: "Straordinari consentiti",
  skills: "Competenze",
  team_ids: "Team",
  operator_id: "Operatore",
  type: "Tipo",
  start_date: "Dal",
  end_date: "Al",
  team_id: "Team",
  date: "Data",
  hour: "Ora",
  required: "Richiesti",
  required_skill: "Richiesti con competenza",
  skill: "Competenza",
  plan_id: "Piano",
};

function fieldValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.length ? value.join(", ") : null;
  if (typeof value === "boolean") return value ? "Sì" : "No";
  return String(value);
}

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
      const label = ACTION_LABELS[action.tool_name] ?? action.tool_name;
      setMessages((m) => [...m, { role: "assistant",
        content: ok ? `✅ Eseguito: ${label}` : `❌ Annullato: ${label}` }]);
    } catch (e) {
      const label = ACTION_LABELS[action.tool_name] ?? action.tool_name;
      setMessages((m) => [...m, { role: "assistant",
        content: `⚠️ Errore su ${label}: ${(e as Error).message}` }]);
    } finally {
      setResolving(null);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-neutral-200 p-3 font-semibold text-neutral-900">Assistente</div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 text-sm">
        {messages.length === 0 && (
          <p className="text-neutral-400 text-xs">
            Chiedimi di inserire dati, generare turni o spiegare gli alert.
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`rounded-lg p-2 whitespace-pre-wrap ${
            m.role === "user" ? "bg-brand-50 text-neutral-900 ml-6" : "bg-neutral-100 text-neutral-900 mr-6"}`}>
            {m.content}
          </div>
        ))}
        {pending.map((a) => (
          <Alert key={a.id} tone="warning" className="space-y-1.5 text-xs">
            <div className="font-medium">
              Conferma azione: {ACTION_LABELS[a.tool_name] ?? a.tool_name}
            </div>
            <div className="space-y-0.5">
              {Object.entries(a.payload).map(([k, v]) => {
                const val = fieldValue(v);
                if (val === null) return null;
                return (
                  <div key={k}>
                    <span className="text-warning-700">{FIELD_LABELS[k] ?? k}:</span> {val}
                  </div>
                );
              })}
            </div>
            <div className="flex gap-2 pt-0.5">
              <Button variant="primary" size="sm" disabled={resolving !== null}
                onClick={() => resolve(a, true)}>Conferma</Button>
              <Button variant="danger" size="sm" disabled={resolving !== null}
                onClick={() => resolve(a, false)}>Rifiuta</Button>
            </div>
          </Alert>
        ))}
        {busy && <p className="text-neutral-400 text-xs">Sto pensando…</p>}
        <div ref={bottomRef} />
      </div>
      <div className="border-t border-neutral-200 p-2 flex gap-2">
        <div className="flex-1">
          <Input value={input} placeholder="Scrivi…" onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()} />
        </div>
        <Button onClick={send} disabled={busy}>→</Button>
      </div>
    </div>
  );
}
