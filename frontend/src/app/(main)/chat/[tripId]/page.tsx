import ChatView from "@/features/chat/chat-view";
import { requireCurrentUser } from "@/lib/server/auth";

export default async function ChatPage() {
  const user = await requireCurrentUser();
  return <ChatView currentUserId={user.user_id} />;
}