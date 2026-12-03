"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";

import { ErrorNotice } from "@/components/ui/error-notice";
import { ApiError, apiFetch, toApiError } from "@/lib/api/client";
import { useApi } from "@/lib/api/use-api";

type DriverVerification = {
  status: string;
  document_url: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  verified: "Terverifikasi",
  pending: "Menunggu review",
  rejected: "Ditolak",
  unverified: "Belum terverifikasi",
};

const MAX_BYTES = 5 * 1024 * 1024;

export default function VerificationView() {
  const verification = useApi<DriverVerification>("/verification/driver/me");
  const [error, setError] = useState<ApiError | string | null>(null);
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const status = verification.data?.status ?? "unverified";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage("");

    const input = event.currentTarget.elements.namedItem("document") as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      setError("Pilih dokumen terlebih dahulu.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Ukuran dokumen maksimal 5 MB.");
      return;
    }

    const body = new FormData();
    body.append("document", file);

    setUploading(true);
    try {
      await apiFetch<DriverVerification>("/verification/driver", {
        method: "POST",
        body,
      });
      input.value = "";
      setMessage("Dokumen diterima. Akunmu sekarang terverifikasi sebagai driver.");
      verification.reload();
    } catch (err) {
      setError(err instanceof Error && !(err instanceof ApiError) ? err.message : toApiError(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="stack">
      {verification.data ? (
        <div className="card">
          <p>
            Status driver:{" "}
            <span className={`status-badge ${status}`}>{STATUS_LABEL[status] ?? status}</span>
          </p>
          {status === "verified" ? (
            <p className="muted">
              Kamu sudah bisa mempublikasikan perjalanan.{" "}
              <Link className="text-link" href="/trips/new">
                Buat perjalanan
              </Link>
              .
            </p>
          ) : (
            <p className="muted">
              Unggah KTP atau SIM. Untuk sementara, unggahan langsung menandai akun sebagai
              driver terverifikasi.
            </p>
          )}
        </div>
      ) : null}

      {verification.loading && !verification.data ? <p className="muted">Memuat status…</p> : null}
      {verification.error ? <ErrorNotice error={verification.error} /> : null}

      {status !== "verified" ? (
        <form className="card form-grid" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="document">Dokumen identitas (KTP/SIM)</label>
            <input
              id="document"
              name="document"
              type="file"
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              required
            />
            <p className="muted">JPG, PNG, atau PDF. Maksimal 5 MB.</p>
          </div>
          {error ? <ErrorNotice error={error} /> : null}
          {message ? <p role="status">{message}</p> : null}
          <button className="button" type="submit" disabled={uploading}>
            {uploading ? "Mengunggah…" : "Unggah & verifikasi"}
          </button>
        </form>
      ) : message ? (
        <p role="status">{message}</p>
      ) : null}
    </div>
  );
}
