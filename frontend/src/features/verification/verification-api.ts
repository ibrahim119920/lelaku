export type VerificationInput = { role: "driver" | "passenger"; name: string; nik: string; sim: File | null; ktp: File | null };

export async function submitVerification(_input: VerificationInput): Promise<void> {
  throw new Error("SERVICE_UNAVAILABLE");
}