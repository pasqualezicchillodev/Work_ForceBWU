import { apiErrorMessage } from "../lib/apiError";
import { getLang } from "../lib/i18n";

const API = "http://localhost:8000/api";

/** fetch verso l'API con la lingua corrente: il backend risponde in quella lingua. */
export function apiFetch(path: string, opts: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...opts,
    headers: { "Accept-Language": getLang(), ...opts.headers },
  });
}

export class ApiError extends Error {
  readonly status: number;
  readonly actionStatus?: string;
  constructor(status: number, message: string, actionStatus?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.actionStatus = actionStatus;
  }
}

function parseActionStatus(text: string): string | undefined {
  try {
    const val = (JSON.parse(text) as { action_status?: unknown })?.action_status;
    return typeof val === "string" ? val : undefined;
  } catch {
    return undefined;
  }
}

export async function api<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...opts.headers },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new ApiError(res.status, apiErrorMessage(text), parseActionStatus(text));
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export interface Team {
  id: number;
  name: string;
  service_hours: Record<string, [number, number] | null>;
}

export interface Operator {
  id: number;
  name: string;
  daily_hours: number;
  weekly_hours: number;
  max_days_per_week: number;
  overtime_allowed: boolean;
  skills: string[];
  team_ids: number[];
}

export interface Absence {
  id: number;
  operator_id: number;
  type: string;
  start_date: string;
  end_date: string;
  start_hour: number | null;
  end_hour: number | null;
}

export interface Coverage {
  id: number;
  team_id: number;
  date: string;
  hour: number;
  required: number;
  required_skill: number;
  skill: string;
}

export interface GapAlert {
  type: "COVERAGE_GAP";
  team_id: number;
  date: string;
  hour: number;
  missing: number;
  missing_skill: number;
  skill: string;
  reasons: { operator_id: number; name: string; reason: string }[];
}

export interface SoftAlert {
  type: "SOFT_VIOLATION";
  kind: string;
  spread?: number;
  changes?: number;
  excess?: number;
  counts?: { operator_id: number; name: string; count?: number; distinct_starts?: number }[];
}

export type PlanAlert = GapAlert | SoftAlert;

export interface Plan {
  id: number;
  name: string;
  team_ids: number[];
  start_date: string;
  end_date: string;
  status: string;
  rules: Record<string, unknown>;
  alerts: PlanAlert[];
  soft_report: Record<string, number>;
}

export interface Assignment {
  id?: number;
  operator_id: number;
  team_id: number;
  date: string;
  start_hour: number;
  end_hour: number;
  break_hour?: number | null;
}

export interface PlanDetail {
  plan: Plan;
  assignments: Assignment[];
}

export interface ValidationResult {
  violations: { code: string; operator_id: number; date: string; detail: string; severity?: "error" | "warning" }[];
  gaps: { team_id: number; date: string; hour: number; missing: number; missing_skill: number; skill: string }[];
}
