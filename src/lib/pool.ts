export type PoolCandidate = {
  consultantId: string;
  weight: number;
  capacity: number | null;
  /** All registrations of this seminar assigned to the consultant (own link + pool). */
  count: number;
  lastPoolAssignedAt: Date | null;
};

/**
 * Fair pool assignment:
 * 1. skip consultants that reached their capacity for this seminar
 * 2. lowest load (count / weight) wins, so own-link successes are taken into account
 * 3. tie -> the one who waited longest since their last pool assignment
 * 4. tie -> stable by id
 */
export function choosePoolConsultant(candidates: PoolCandidate[]): string | null {
  const open = candidates.filter((c) => c.capacity == null || c.count < c.capacity);
  if (open.length === 0) return null;
  const sorted = [...open].sort((a, b) => {
    const la = a.count / Math.max(a.weight, 1);
    const lb = b.count / Math.max(b.weight, 1);
    if (la !== lb) return la - lb;
    const ta = a.lastPoolAssignedAt?.getTime() ?? 0;
    const tb = b.lastPoolAssignedAt?.getTime() ?? 0;
    if (ta !== tb) return ta - tb;
    return a.consultantId < b.consultantId ? -1 : 1;
  });
  return sorted[0].consultantId;
}
