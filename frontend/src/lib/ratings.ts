import type { TripMember } from "@/lib/api/types";

/** Driver menilai seluruh penumpang; penumpang menilai driver; diri sendiri dikecualikan. */
export function ratingTargets(members: TripMember[], meId: string): TripMember[] {
  const amDriver = members.some((m) => m.user_id === meId && m.role === "driver");
  return amDriver
    ? members.filter((m) => m.role === "passenger")
    : members.filter((m) => m.role === "driver" && m.user_id !== meId);
}
