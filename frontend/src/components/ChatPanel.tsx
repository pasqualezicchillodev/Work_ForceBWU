import {
  PointerEvent as ReactPointerEvent,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { api } from "../api/client";
import { actionDoneMessage } from "../lib/actionResult";
import { tryT, useT } from "../lib/i18n";
import {
  ChatMsg,
  DoubtChoice,
  DoubtPart,
  NameDoubt,
  candidateLabel,
  dropAt,
  editedInput,
  replaceDoubtful,
  resolveDoubts,
  saveMasked,
  toRequest,
} from "../lib/nameDoubts";
import { PendingAction, pendingFields } from "../lib/pendingAction";
import { Alert, Button, Icon, Input } from "./ui";

/** Nome leggibile di un'azione dell'assistente; uno strumento sconosciuto resta com'è. */
const actionLabel = (tool: string) => tryT(`tool.${tool}`) ?? tool;

export interface ChatLayout {
  open: boolean;
  mode: "docked" | "floating";
  /** larghezza del pannello agganciato */
  width: number;
  /** posizione e dimensioni della finestra staccata */
  float: { x: number; y: number; w: number; h: number };
}

const LAYOUT_KEY = "chat-layout";
const DOCK_MIN = 280;
const FLOAT_MIN = { w: 300, h: 320 };
const NAV_HEIGHT = 54;

const DEFAULT_LAYOUT: ChatLayout = {
  open: true,
  mode: "docked",
  width: 380,
  float: { x: 0, y: 0, w: 380, h: 520 },
};

function loadLayout(): ChatLayout {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "null");
    if (saved && typeof saved === "object") {
      return { ...DEFAULT_LAYOUT, ...saved, float: { ...DEFAULT_LAYOUT.float, ...saved.float } };
    }
  } catch {
    /* storage non disponibile o dato corrotto: si usa il default */
  }
  return DEFAULT_LAYOUT;
}

/** Stato di visualizzazione della chat, condiviso fra la barra in alto e il pannello. */
export function useChatLayout() {
  const [layout, setLayout] = useState<ChatLayout>(loadLayout);
  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      /* preferenza solo di comodità: se non si salva, pazienza */
    }
  }, [layout]);
  return [layout, setLayout] as const;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const dockMax = () => Math.max(DOCK_MIN, window.innerWidth - 480);

/** Trascinamento col puntatore: `apply` riceve lo spostamento dal punto di partenza. */
function dragFrom(
  e: ReactPointerEvent,
  cursor: string,
  apply: (dx: number, dy: number) => void,
) {
  if (e.button !== 0) return;
  e.preventDefault();
  const sx = e.clientX;
  const sy = e.clientY;
  const move = (ev: PointerEvent) => apply(ev.clientX - sx, ev.clientY - sy);
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };
  document.body.style.cursor = cursor;
  document.body.style.userSelect = "none";
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

/** Finestra staccata tenuta dentro la viewport, anche dopo un resize della finestra del browser. */
function fitFloat(f: ChatLayout["float"]) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = clamp(f.w, FLOAT_MIN.w, vw - 16);
  const h = clamp(f.h, FLOAT_MIN.h, vh - NAV_HEIGHT - 16);
  // x/y = 0 alla prima apertura: la finestra parte in basso a destra
  const x = f.x === 0 && f.y === 0 ? vw - w - 24 : clamp(f.x, 8, vw - w - 8);
  const y = f.x === 0 && f.y === 0 ? vh - h - 24 : clamp(f.y, NAV_HEIGHT + 8, vh - h - 8);
  return { x, y, w, h };
}

export default function ChatPanel({
  layout,
  setLayout,
}: {
  layout: ChatLayout;
  setLayout: (update: (l: ChatLayout) => ChatLayout) => void;
}) {
  const t = useT();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [pending, setPending] = useState<PendingAction[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [resolving, setResolving] = useState<number | null>(null);
  // `index`: posizione del messaggio dubbio, che può non essere più l'ultimo
  const [doubt, setDoubt] = useState<{
    parts: DoubtPart[];
    choices: (DoubtChoice | undefined)[];
    index: number;
  } | null>(null);
  const { open, mode } = layout;
  const setOpen = (v: boolean) => setLayout((l) => ({ ...l, open: v }));
  const [, rerender] = useState(0);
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
  }, [messages, pending, doubt, open, mode]);

  // al resize del browser ricalcola i limiti di pannello e finestra
  useEffect(() => {
    const onResize = () => rerender((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const submit = async (next: ChatMsg[]) => {
    const index = next.length - 1;
    setBusy(true);
    try {
      const res = await api<{
        reply: string;
        reply_masked: string;
        user_masked: string;
        pending_actions: PendingAction[];
        name_doubts: DoubtPart[];
      }>("/assistant/chat", {
        method: "POST",
        body: JSON.stringify({ messages: toRequest(next) }),
      });
      if (res.name_doubts.length > 0) {
        setDoubt({ parts: res.name_doubts, choices: [], index });
        return;
      }
      setMessages((m) => [
        ...saveMasked(m, index, res.user_masked),
        { role: "assistant", content: res.reply_masked, display: res.reply },
      ]);
      setPending((p) => [...p, ...res.pending_actions]);
    } catch (e) {
      setMessages((m) => [
        ...m,
        { role: "assistant", content: t("chat.error", { msg: (e as Error).message }) },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    if (!input.trim() || busy || doubt) return;
    const next = [...messages, { role: "user" as const, content: input }];
    setMessages(next);
    setInput("");
    void submit(next);
  };

  const choose = (index: number, choice: DoubtChoice) => {
    if (!doubt) return;
    const choices = [...doubt.choices];
    choices[index] = choice;
    const doubts = doubt.parts.filter((p) => typeof p !== "string");
    if (doubts.some((_, i) => choices[i] === undefined)) {
      setDoubt({ ...doubt, choices });
      return;
    }
    const done = resolveDoubts(doubt.parts, choices as DoubtChoice[]);
    const next = replaceDoubtful(messages, doubt.index, {
      role: "user",
      content: done.content,
      display: done.display,
      ignored: done.ignored,
    });
    setDoubt(null);
    setMessages(next);
    void submit(next);
  };

  const editMessage = () => {
    if (!doubt) return;
    const m = messages[doubt.index];
    setInput(editedInput(m.display ?? m.content, input));
    setMessages(dropAt(messages, doubt.index));
    setDoubt(null);
  };

  const resolve = async (action: PendingAction, ok: boolean) => {
    if (resolving !== null) return;
    setResolving(action.id);
    try {
      const res = await api<{ result?: unknown }>(
        `/assistant/actions/${action.id}/${ok ? "confirm" : "reject"}`,
        { method: "POST" },
      );
      setPending((p) => p.filter((a) => a.id !== action.id));
      const label = actionLabel(action.tool_name);
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: ok ? actionDoneMessage(label, res.result) : t("chat.cancelled", { label }),
        },
      ]);
    } catch (e) {
      const label = actionLabel(action.tool_name);
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: t("chat.actionError", { label, msg: (e as Error).message }),
        },
      ]);
    } finally {
      setResolving(null);
    }
  };

  if (!open) return null;

  const header = (
    <div
      className={`flex shrink-0 items-center justify-between gap-2 bg-brand-600 px-4 py-3 text-white ${
        mode === "floating" ? "cursor-move touch-none" : ""
      }`}
      onPointerDown={
        mode === "floating"
          ? (e) => {
              if ((e.target as HTMLElement).closest("button")) return;
              const start = fitFloat(layout.float);
              dragFrom(e, "move", (dx, dy) =>
                setLayout((l) => ({ ...l, float: fitFloat({ ...start, x: start.x + dx, y: start.y + dy }) })),
              );
            }
          : undefined
      }
    >
      <div className="min-w-0">
        <div className="font-semibold">{t("chat.name")}</div>
        <div className="text-xs text-brand-100">{t("chat.subtitle")}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <HeaderButton
          label={mode === "docked" ? t("chat.undock") : t("chat.dock")}
          onClick={() =>
            setLayout((l) => ({ ...l, mode: l.mode === "docked" ? "floating" : "docked" }))
          }
        >
          <Icon name={mode === "docked" ? "popout" : "dock"} size={16} />
        </HeaderButton>
        <HeaderButton label={t("chat.hide")} onClick={() => setOpen(false)}>
          <Icon name="close" size={16} />
        </HeaderButton>
      </div>
    </div>
  );

  const body = (
    <>
      {header}
      <div className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
        {messages.length === 0 && (
          <p className="text-xs text-neutral-400">
            {t("chat.greeting")}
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
              {m.display ?? m.content}
            </div>
          </div>
        ))}
        {pending.map((a) => (
          <Alert key={a.id} tone="warning" className="space-y-1.5 text-xs">
            <div className="font-medium">
              {t("chat.confirmAction", { label: actionLabel(a.tool_name) })}
            </div>
            <div className="space-y-0.5">
              {pendingFields(a.payload, a.labels).map((f) => (
                <div key={f.key}>
                  <span className="text-warning-700">{f.label}:</span> {f.value}
                  {f.ids !== null && (
                    <span className="ml-1 text-[10px] text-neutral-500">(id {f.ids})</span>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-0.5">
              <Button
                variant="primary"
                size="sm"
                disabled={resolving !== null || doubt !== null}
                onClick={() => resolve(a, true)}
              >
                {t("chat.confirm")}
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={resolving !== null || doubt !== null}
                onClick={() => resolve(a, false)}
              >
                {t("chat.reject")}
              </Button>
            </div>
          </Alert>
        ))}
        {doubt && (
          <Alert tone="warning" className="space-y-2 text-xs">
            <div className="font-medium">{t("chat.doubtTitle")}</div>
            {doubt.parts
              .filter((p): p is NameDoubt => typeof p !== "string")
              .map((d, i) =>
                doubt.choices[i] === undefined ? (
                  <div key={i} className="space-y-1">
                    <div>{t("chat.doubtQuestion", { text: d.text })}</div>
                    <div className="flex flex-wrap gap-2">
                      {d.candidates.map((c) => (
                        <Button key={c.id} variant="primary" size="sm" onClick={() => choose(i, c.id)}>
                          {candidateLabel(d, c)}
                        </Button>
                      ))}
                      <Button variant="secondary" size="sm" onClick={() => choose(i, "none")}>
                        {t("chat.notOperator")}
                      </Button>
                    </div>
                  </div>
                ) : null,
              )}
            <Button variant="secondary" size="sm" onClick={editMessage}>
              {t("chat.editMessage")}
            </Button>
          </Alert>
        )}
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
            placeholder={t("chat.placeholder")}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
          />
        </div>
        <Button
          onClick={send}
          disabled={busy || doubt !== null}
          className="h-9 w-9 shrink-0 rounded-full p-0"
          aria-label={t("chat.send")}
        >
          <Icon name="send" size={15} />
        </Button>
      </div>
    </>
  );

  if (mode === "floating") {
    const f = fitFloat(layout.float);
    return (
      <div
        role="dialog"
        aria-label={t("chat.dialogLabel")}
        className="fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-surface shadow-elevated"
        style={{ left: f.x, top: f.y, width: f.w, height: f.h }}
      >
        {body}
        <div
          aria-hidden="true"
          title={t("chat.resize")}
          className="absolute bottom-0 right-0 flex h-4 w-4 cursor-nwse-resize touch-none items-end justify-end p-0.5 text-neutral-400"
          onPointerDown={(e) =>
            dragFrom(e, "nwse-resize", (dx, dy) =>
              setLayout((l) => ({
                ...l,
                float: fitFloat({ ...f, w: f.w + dx, h: f.h + dy }),
              })),
            )
          }
        >
          <svg viewBox="0 0 10 10" width="10" height="10" stroke="currentColor" strokeWidth="1.2">
            <path d="M9 3 3 9M9 6 6 9" />
          </svg>
        </div>
      </div>
    );
  }

  const width = clamp(layout.width, DOCK_MIN, dockMax());
  const setWidth = (w: number) =>
    setLayout((l) => ({ ...l, width: clamp(w, DOCK_MIN, dockMax()) }));
  return (
    <aside
      aria-label={t("chat.dialogLabel")}
      className="relative flex shrink-0 flex-col border-l border-neutral-200 bg-surface"
      style={{ width }}
    >
      {/* bordo trascinabile per cambiare la larghezza, anche da tastiera con le frecce */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("chat.widthLabel")}
        aria-valuenow={width}
        aria-valuemin={DOCK_MIN}
        aria-valuemax={dockMax()}
        tabIndex={0}
        className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none transition-colors
          hover:bg-brand-600/30 focus-visible:bg-brand-600/40 focus-visible:outline-none"
        onPointerDown={(e) => dragFrom(e, "col-resize", (dx) => setWidth(width - dx))}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setWidth(width + 20);
          else if (e.key === "ArrowRight") setWidth(width - 20);
          else return;
          e.preventDefault();
        }}
      />
      {body}
    </aside>
  );
}

function HeaderButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="rounded-md p-1 text-brand-100 transition-colors hover:bg-brand-700 hover:text-white
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      {children}
    </button>
  );
}
