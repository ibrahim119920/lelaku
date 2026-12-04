import { apiFetch } from "@/lib/api/client";

export type VerificationInput = { role: "driver" | "passenger"; name: string; nik: string; sim: File | null; ktp: File | null };

export type VerificationResult = { status: string; document_url?: string | null };

export async function submitVerification(input: VerificationInput): Promise<VerificationResult> {
  // Sementara/demo: unggah = langsung verified, tanpa review admin.
  // Driver wajib SIM; penumpang memakai KTP bila ada (boleh tanpa berkas).
  const file = input.role === "driver" ? input.sim : (input.ktp ?? input.sim);
  const body = new FormData();
  if (file) body.append("document", file);

  if (input.role === "driver") {
    return apiFetch<VerificationResult>("/verification/driver", { method: "POST", body });
  }
  return apiFetch<VerificationResult>("/verification/identity", { method: "POST", body });
}
