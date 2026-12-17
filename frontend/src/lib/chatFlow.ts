import { actionDoneMessage } from "./actionResult";
import { ChatMsg, DoubtPart, dropAt, saveMasked, toRequest } from "./nameDoubts";
import { PendingAction, isTerminalActionError, resolveBatchStep } from "./pendingAction";

export type ApiCall = <T>(path: string, opts?: RequestInit) => Promise<T>;

export interface ChatLabels {
  actionLabel: (tool: string) => string;
  cancelled: (label: string) => string;
  actionError: (label: string, msg: string) => string;
  error: (msg: string) => string;
}

export interface ChatSessionState {
  messages: ChatMsg[];
  pending: PendingAction[];
  resolvedByBatch: Record<string, number[]>;
  pendingResume: number[] | null;
}

export const initialChatState = (): ChatSessionState => ({
  messages: [],
  pending: [],
  resolvedByBatch: {},
  pendingResume: null,
});

interface ChatResponse {
  reply: string;
  reply_masked: string;
  user_masked: string;
  pending_actions: PendingAction[];
  name_doubts: DoubtPart[];
}

interface ResumeResponse {
  reply: string;
  reply_masked: string;
  resume_masked: string;
  pending_actions: PendingAction[];
}

export function createChatRunner(
  initial: ChatSessionState,
  labels: ChatLabels,
  callApi: ApiCall,
  onState: (state: ChatSessionState) => void,
  onBusy: (busy: boolean) => void,
  onResolving?: (id: number | null) => void,
) {
  let state = initial;
  let locked = false;

  const commit = (next: ChatSessionState) => {
    state = next;
    onState(next);
  };

  const runTurn = async <T extends { reply: string; reply_masked: string; pending_actions: PendingAction[] }>(
    path: string,
    body: unknown,
    onSuccess: (res: T) => ChatSessionState,
    onError: (msg: string) => ChatSessionState,
  ) => {
    onBusy(true);
    try {
      const res = await callApi<T>(path, {
        method: "POST",
        body: JSON.stringify(body),
      });
      commit(onSuccess(res));
      return res;
    } catch (e) {
      commit(onError((e as Error).message));
      return null;
    } finally {
      onBusy(false);
    }
  };

  const runSubmit = async (nextMessages: ChatMsg[], index: number): Promise<DoubtPart[] | null> => {
    commit({ ...state, messages: nextMessages });
    const res = await runTurn<ChatResponse>(
      "/assistant/chat",
      { messages: toRequest(nextMessages) },
      (r) =>
        r.name_doubts.length > 0
          ? state
          : {
              ...state,
              messages: [
                ...saveMasked(state.messages, index, r.user_masked),
                { role: "assistant", content: r.reply_masked, display: r.reply },
              ],
              pending: [...state.pending, ...r.pending_actions],
            },
      (msg) => ({
        ...state,
        messages: [...state.messages, { role: "assistant", content: labels.error(msg) }],
      }),
    );
    return res && res.name_doubts.length > 0 ? res.name_doubts : null;
  };

  const runResume = async (actionIds: number[]): Promise<boolean> => {
    const res = await runTurn<ResumeResponse>(
      "/assistant/resume",
      { messages: toRequest(state.messages), action_ids: actionIds },
      (r) => ({
        ...state,
        messages: [
          ...state.messages,
          { role: "user", content: r.resume_masked, visibility: "backend" },
          { role: "assistant", content: r.reply_masked, display: r.reply },
        ],
        pending: [...state.pending, ...r.pending_actions],
        pendingResume: null,
      }),
      (msg) => ({
        ...state,
        messages: [...state.messages, { role: "assistant", content: labels.error(msg), visibility: "ui" }],
        pendingResume: actionIds,
      }),
    );
    return res !== null;
  };

  const withLock = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    if (locked) return fallback;
    locked = true;
    try {
      return await fn();
    } finally {
      locked = false;
    }
  };

  return {
    state: () => state,
    dropMessage: (index: number) => commit({ ...state, messages: dropAt(state.messages, index) }),
    send: (text: string, onAccepted?: () => void) =>
      withLock(
        async () => {
          if (!text.trim()) return { sent: false, doubt: null as DoubtPart[] | null };
          if (state.pendingResume !== null) {
            const ok = await runResume(state.pendingResume);
            if (!ok) return { sent: false, doubt: null as DoubtPart[] | null };
          }
          onAccepted?.();
          const next = [...state.messages, { role: "user" as const, content: text }];
          const doubt = await runSubmit(next, next.length - 1);
          return { sent: true, doubt };
        },
        { sent: false, doubt: null as DoubtPart[] | null },
      ),
    submit: (next: ChatMsg[]) =>
      withLock(() => runSubmit(next, next.length - 1), null as DoubtPart[] | null),
    retryResume: () =>
      withLock(async () => {
        if (state.pendingResume !== null) await runResume(state.pendingResume);
      }, undefined),
    resolve: (action: PendingAction, ok: boolean) =>
      withLock(async () => {
        onResolving?.(action.id);
        const label = labels.actionLabel(action.tool_name);
        let bubble: ChatMsg;
        let removed = false;
        try {
          const res = await callApi<{ result?: unknown }>(
            `/assistant/actions/${action.id}/${ok ? "confirm" : "reject"}`,
            { method: "POST" },
          );
          removed = true;
          bubble = {
            role: "assistant",
            content: ok ? actionDoneMessage(label, res.result) : labels.cancelled(label),
            visibility: "ui",
          };
        } catch (e) {
          removed = isTerminalActionError(e);
          bubble = {
            role: "assistant",
            content: labels.actionError(label, (e as Error).message),
            visibility: "ui",
          };
        } finally {
          onResolving?.(null);
        }
        const nextMessages = [...state.messages, bubble];
        const step = resolveBatchStep(state.pending, state.resolvedByBatch, action.id, removed);
        const mergedResume = step.readyToResume
          ? [
              ...(state.pendingResume ?? []),
              ...step.readyToResume.filter((id) => !state.pendingResume?.includes(id)),
            ]
          : state.pendingResume;
        commit({
          ...state,
          messages: nextMessages,
          pending: step.pending,
          resolvedByBatch: step.resolvedByBatch,
          pendingResume: mergedResume,
        });
        if (step.readyToResume !== null && mergedResume !== null) {
          await runResume(mergedResume);
        }
      }, undefined),
  };
}
