import type { Assignment } from "../api/client";

type ShiftHours = Pick<Assignment, "start_hour" | "end_hour" | "break_hour">;

/** Worked hours that include a 1h break, and the allowed hours of work before it (as in the backend). */
const BREAK_DURATION = 8;
const BREAK_OFFSETS = [3, 4, 5];
const DEFAULT_BREAK_OFFSET = 4;

/**
 * Shift hours built from the editor draft: an 8h shift gets a 1h break.
 * The break keeps its offset from the start of the shift being edited, brought
 * back into the allowed range; a new shift gets it after 4 hours.
 */
export function shiftFromDraft(
  start: number,
  duration: number,
  original?: ShiftHours,
): ShiftHours {
  if (duration !== BREAK_DURATION) {
    return { start_hour: start, end_hour: start + duration, break_hour: null };
  }
  const min = BREAK_OFFSETS[0];
  const max = BREAK_OFFSETS[BREAK_OFFSETS.length - 1];
  const offset =
    original?.break_hour != null
      ? Math.min(max, Math.max(min, original.break_hour - original.start_hour))
      : DEFAULT_BREAK_OFFSET;
  return { start_hour: start, end_hour: start + duration + 1, break_hour: start + offset };
}
