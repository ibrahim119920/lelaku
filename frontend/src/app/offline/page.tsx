import type { Metadata } from "next";

export const metadata: Metadata = { title: "Tidak ada koneksi | Lelaku" };

export default function OfflinePage() {
  return (
    <main
      style={{
        alignItems: "center",
        background: "#e7f5dc",
        color: "#34432b",
        display: "grid",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        gap: "1.25rem",
        justifyItems: "center",
        minHeight: "100vh",
        padding: "2rem 1.5rem",
        textAlign: "center",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          alignItems: "center",
          background: "#cfe1b9",
          borderRadius: "1.5rem",
          color: "#4b5c36",
          display: "flex",
          height: "5rem",
          justifyContent: "center",
          width: "5rem",
        }}
      >
        <svg
          width="40"
          height="40"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 8.8a15 15 0 0 1 20 0" />
          <path d="M5 12.5a10 10 0 0 1 14 0" />
          <path d="M8.5 16a5 5 0 0 1 7 0" />
          <circle cx="12" cy="19.5" r="1" fill="currentColor" />
          <path d="M3 3l18 18" />
        </svg>
      </span>

      <div>
        <h1 style={{ fontSize: "1.5rem", margin: "0 0 0.5rem" }}>Kamu sedang offline</h1>
        <p style={{ color: "#4b5c36", margin: 0, maxWidth: "20rem" }}>
          Koneksi internet terputus. Periksa jaringanmu, lalu coba lagi.
        </p>
      </div>

      {/* Tautan biasa (bukan next/link) agar memuat ulang penuh saat koneksi pulih */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a
        href="/"
        style={{
          background: "#5c6b42",
          borderRadius: "1rem",
          color: "#ffffff",
          fontWeight: 700,
          minWidth: "12rem",
          padding: "0.95rem 1.5rem",
          textDecoration: "none",
        }}
      >
        Coba lagi
      </a>
    </main>
  );
}