import VerificationView from "@/features/verification/verification-view";
import { requireCurrentUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function VerificationPage() {
  await requireCurrentUser();

  return (
    <main className="page-shell">
      <section className="card stack">
        <div>
          <h1>Verifikasi driver</h1>
          <p className="muted">
            Unggah dokumen identitas untuk bisa mempublikasikan perjalanan sebagai driver.
          </p>
        </div>
        <VerificationView />
      </section>
    </main>
  );
}
