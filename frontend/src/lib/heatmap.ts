export function coverageClass(planned: number, required: number): string {
  if (required === 0) return "bg-neutral-50";
  if (planned >= required) return "bg-success-100";
  if (planned >= required / 2) return "bg-warning-200";
  return "bg-danger-300";
}
