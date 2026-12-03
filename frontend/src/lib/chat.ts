import type { Message, TripMember } from "@/lib/api/types";

/** Gabungkan pesan baru tanpa duplikat, tetap urut dari yang paling lama. */
export function mergeMessages(prev: Message[], incoming: Message[]): Message[] {
  if (incoming.length === 0) return prev;

  const seen = new Set(prev.map((message) => message.message_id));
  const fresh = incoming.filter((message) => !seen.has(message.message_id));
  return fresh.length === 0 ? prev : [...prev, ...fresh];
}

/** Driver atau passenger dengan member status `active` boleh membuka chat. */
export function isChatParticipant(
  currentUserId: string,
  driverId: string,
  members: TripMember[] | null | undefined,
): boolean {
  if (currentUserId === driverId) return true;
  return (
    members?.some(
      (member) => member.user_id === currentUserId && member.status === "active",
    ) ?? false
  );
}

const readKey = (tripId: string) => `lelaku-chat-read-${tripId}`;

/** Waktu pesan terakhir yang sudah dibaca user untuk trip ini (ISO string atau null). */
export function getChatReadAt(tripId: string): string | null {
  try {
    return window.localStorage.getItem(readKey(tripId));
  } catch {
    return null;
  }
}

export function setChatReadAt(tripId: string, sentAt: string): void {
  try {
    const prev = window.localStorage.getItem(readKey(tripId));
    if (!prev || sentAt > prev) window.localStorage.setItem(readKey(tripId), sentAt);
  } catch {
    /* abaikan */
  }
}
