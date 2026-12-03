import VerificationForm from "@/features/verification/verification-form";
import { requireCurrentUser } from "@/lib/server/auth";

export default async function VerificationPage() {
  await requireCurrentUser();
  return (
    <main className="page-shell">
      <VerificationForm />
    </main>
  );
}