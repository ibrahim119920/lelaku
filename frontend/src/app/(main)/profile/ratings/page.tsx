import RatingSummary from "@/features/ratings/rating-summary";
import { getCurrentProfile, requireCurrentUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function RatingsPage() {
  await requireCurrentUser();
  const profile = await getCurrentProfile();
  if (!profile) return <main className="page-shell"><p className="form-status error">Profil belum bisa dimuat.</p></main>;
  return <RatingSummary userId={profile.user_id} name={profile.name} />;
}