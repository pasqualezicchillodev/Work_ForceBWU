import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { Alert, Button, Icon, Input } from "./ui";

interface Msg { role: "user" | "assistant"; content: string }
interface PendingAction { id: number; tool_name: string; payload: Record<string, unknown> }

const ACTION_LABELS: Record<string, string> = {
  create_operator: "Crea operatore",
  create_absence: "Registra assenza",
  set_coverage: "Imposta copertura",
  run_plan: "Genera turni",
  extend_plan: "Estendi piano",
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
  weeks: "Settimane",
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
  const [open, setOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      setInput((e as CustomEvent<string>).detail);
      setOpen(true);
    };
    window.addEventListener("chat-prefill", handler);
    return () => window.removeEventListener("chat-prefill", handler);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView();
  }, [messages, pending, open]);

  const send = async () => {
    if (!input.trim() || busy) return;
    const next = [...messages, { role: "user" as const, content: input }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await api<{ reply: string; pending_actions: PendingAction[] }>(
        "/assistant/chat",
        { method: "POST", body: JSON.stringify({ messages: next }) },
      );
      setMessages((m) => [...m, { role: "assistant", content: res.reply }]);
      setPending((p) => [...p, ...res.pending_actions]);
    } catch (e) {
      setMessages((m) => [
        ...m,
        { role: "assistant", content: `Errore: ${(e as Error).message}` },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (action: PendingAction, ok: boolean) => {
    if (resolving !== null) return;
    setResolving(action.id);
    try {
      await api(`/assistant/actions/${action.id}/${ok ? "confirm" : "reject"}`, {
        method: "POST",
      });
      setPending((p) => p.filter((a) => a.id !== action.id));
      const label = ACTION_LABELS[action.tool_name] ?? action.tool_name;
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: ok ? `✅ Eseguito: ${label}` : `❌ Annullato: ${label}`,
        },
      ]);
    } catch (e) {
      const label = ACTION_LABELS[action.tool_name] ?? action.tool_name;
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: `⚠️ Errore su ${label}: ${(e as Error).message}`,
        },
      ]);
    } finally {
      setResolving(null);
    }
  };

  return (
    <>
      {open && (
        <div
          className="fixed bottom-24 right-6 z-50 flex w-[340px] max-w-[calc(100vw-3rem)]
            flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-elevated"
          style={{ height: "min(420px, calc(100vh - 8rem))" }}
        >
          <div className="flex items-center justify-between bg-brand-600 px-4 py-3 text-white">
            <div>
              <div className="font-semibold">Assistente</div>
              <div className="text-xs text-brand-100">Dati, turni e alert</div>
            </div>
            <button
              onClick={() => setOpen(false)}
              aria-label="Chiudi assistente"
              className="rounded-md p-1 text-brand-100 transition-colors hover:bg-brand-700 hover:text-white
                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
            {messages.length === 0 && (
              <p className="text-xs text-neutral-400">
                Chiedimi di inserire dati, generare turni o spiegare gli alert.
              </p>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 ${
                    m.role === "user"
                      ? "rounded-br-sm bg-brand-600 text-white"
                      : "rounded-bl-sm bg-neutral-100 text-neutral-900"
                  }`}
                >
                  {m.content}
                </div>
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
                        <span className="text-warning-700">{FIELD_LABELS[k] ?? k}:</span>{" "}
                        {val}
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-2 pt-0.5">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={resolving !== null}
                    onClick={() => resolve(a, true)}
                  >
                    Conferma
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={resolving !== null}
                    onClick={() => resolve(a, false)}
                  >
                    Rifiuta
                  </Button>
                </div>
              </Alert>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="flex gap-1 rounded-2xl rounded-bl-sm bg-neutral-100 px-3 py-3">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-neutral-400" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-neutral-400 [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-neutral-400 [animation-delay:300ms]" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
          <div className="flex items-center gap-2 border-t border-neutral-200 p-2">
            <div className="flex-1">
              <Input
                value={input}
                placeholder="Scrivi…"
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
              />
            </div>
            <Button
              onClick={send}
              disabled={busy}
              className="h-9 w-9 shrink-0 rounded-full p-0"
              aria-label="Invia"
            >
              <Icon name="send" size={15} />
            </Button>
          </div>
        </div>
      )}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Chiudi assistente" : "Apri assistente"}
        className="fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full
          bg-brand-600 text-white shadow-elevated transition-colors hover:bg-brand-700
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600
          focus-visible:ring-offset-2"
      >
        {open ? <Icon name="close" size={18} /> : <Icon name="chat" size={18} />}
      </button>
    </>
  );
}
