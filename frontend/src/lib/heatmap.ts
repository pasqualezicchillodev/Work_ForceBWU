export function coverageClass(planned: number, required: number): string {
  if (required === 0) return "bg-gray-50";
  if (planned >= required) return "bg-green-100";
  if (planned >= required / 2) return "bg-amber-200";
  return "bg-red-300";
}
