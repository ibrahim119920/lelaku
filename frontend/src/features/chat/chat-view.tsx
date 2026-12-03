"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { ErrorNotice } from "@/components/ui/error-notice";
import { ApiError, apiFetch, jsonBody, toApiError } from "@/lib/api/client";
import type { Message } from "@/lib/api/types";
import { mergeMessages, setChatReadAt } from "@/lib/chat";

const POLL_INTERVAL_MS = 4000;
const QUICK_REPLIES = ["Saya segera ke sana", "Baik, terima kasih"];

function hhmm(iso: string) {
  return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export default function ChatView({ currentUserId }: { currentUserId: string }) {
  const { tripId } = useParams<{ tripId: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [content, setContent] = useState("");
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastSentAt = useRef<string | null>(null);

  function merge(incoming: Message[]) {
    if (incoming.length === 0) return;
    setMessages((prev) => mergeMessages(prev, incoming));
    lastSentAt.current = incoming[incoming.length - 1].sent_at;
    setChatReadAt(tripId, incoming[incoming.length - 1].sent_at);
  }

  // Polling (bukan WebSocket): muat awal, lalu tiap beberapa detik minta pesan setelah sent_at terakhir.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const params = new URLSearchParams();
        if (lastSentAt.current) params.set("after", lastSentAt.current);
        const query = params.toString();
        const incoming = await apiFetch<Message[]>(
          `/trips/${tripId}/messages${query ? `?${query}` : ""}`,
        );
        if (cancelled) return;
        merge(incoming);
        setError(null);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        const apiError = toApiError(err);
        setError(apiError);
        setLoading(false);
        // 401/403/404 tidak akan membaik dengan retry; hentikan polling.
        if ([401, 403, 404].includes(apiError.status)) return;
      }
      timer = setTimeout(poll, POLL_INTERVAL_MS);
    }

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [tripId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = content.trim();
    if (!text) return;
    setSending(true);
    try {
      const created = await apiFetch<Message>(`/trips/${tripId}/messages`, jsonBody({ content: text }));
      merge([created]);
      setContent("");
      setError(null);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setSending(false);
    }
  }

  const blocked = error !== null && [401, 403, 404].includes(error.status);

  return (
    <main className="ch">
      <header className="ch-top">
        <Link className="td-back" href={`/trips/${tripId}`} aria-label="Kembali">←</Link>
        <h1>Chat Perjalanan</h1>
        <span />
      </header>

      <div className="ch-log" aria-live="polite">
        {error ? <ErrorNotice error={error} /> : null}
        {loading ? <p className="rq-load">Memuat pesan…</p> : null}
        {!loading && !blocked && messages.length === 0 ? (
          <div className="rq-empty">
            <strong>Belum ada pesan</strong>
            <p>Mulai percakapan dengan driver atau penumpang.</p>
          </div>
        ) : null}
        {messages.map((message) => {
          const mine = message.sender_id === currentUserId;
          return (
            <div className={`ch-msg${mine ? " mine" : ""}`} key={message.message_id}>
              {!mine ? <small className="ch-name">{message.sender_name}</small> : null}
              <p>{message.content}</p>
              <time dateTime={message.sent_at}>{hhmm(message.sent_at)}</time>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="ch-compose">
        <div className="ch-quick">
          {QUICK_REPLIES.map((text) => (
            <button key={text} type="button" disabled={blocked} onClick={() => setContent(text)}>
              {text}
            </button>
          ))}
        </div>
        <form onSubmit={send}>
          <input
            id="message"
            name="message"
            maxLength={2000}
            placeholder="Tulis pesan..."
            value={content}
            onChange={(event) => setContent(event.target.value)}
            disabled={blocked}
            aria-label="Pesan"
          />
          <button className="ch-send" type="submit" disabled={sending || blocked} aria-label="Kirim pesan">
            {sending ? "…" : "➤"}
          </button>
        </form>
        <small>Jangan bagikan PIN atau kode OTP di chat.</small>
      </div>
    </main>
  );
}