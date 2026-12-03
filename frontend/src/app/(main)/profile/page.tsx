import Link from "next/link";
import LogoutButton from "@/features/auth/logout-button";
import ProfileForm from "@/features/auth/profile-form";
import { getCurrentProfile, requireCurrentUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

const P: Record<string, string> = {
  back: "M15 6l-6 6 6 6",
  chevron: "M9 6l6 6-6 6",
  pencil: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z",
  shield: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z",
  car: "M5 17v-5l2-5h10l2 5v5M5 14h14M8 14h.01M16 14h.01",
  history: "M3 12a9 9 0 103-6.7L3 8M3 3v5h5M12 7v5l3 2",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15l1.6 1-2 3.4-1.8-.7a7 7 0 01-1.6.9L15.3 21h-4l-.3-1.4a7 7 0 01-1.6-.9l-1.8.7-2-3.4 1.4-1.2a7 7 0 010-1.8L5.6 11.8l2-3.4 1.8.7a7 7 0 011.6-.9L11.3 7h4",
  help: "M12 21a9 9 0 100-18 9 9 0 000 18zM9.1 9.5a3 3 0 015.8 1c0 2-2.9 2.3-2.9 4M12 17.5h.01",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
};

function Ico({ n }: { n: keyof typeof P }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[n]} />
    </svg>
  );
}

function Row({ icon, label, href }: { icon: keyof typeof P; label: string; href?: string }) {
  const body = (
    <>
      <span className="menu-ico"><Ico n={icon} /></span>
      <span className="menu-label">{label}</span>
      {href ? <Ico n="chevron" /> : <em>Segera hadir</em>}
    </>
  );
  return href ? (
    <Link className="menu-row" href={href}>{body}</Link>
  ) : (
    <div className="menu-row is-soon">{body}</div>
  );
}

export default async function ProfilePage() {
  await requireCurrentUser();
  const profile = await getCurrentProfile();

  if (!profile) {
    return (
      <main className="page-shell stack profile-page">
        <p className="form-status error">Profil belum bisa dimuat.</p>
        <LogoutButton />
      </main>
    );
  }

  return (
    <main className="page-shell stack profile-page">
      <header className="profile-top">
        <Link href="/" aria-label="Kembali"><Ico n="back" /></Link>
        <h1>Profilku</h1>
        <span />
      </header>

      <section className="profile-card">
        <details>
          <summary>
            <span className="avatar" aria-hidden="true">
              <svg width="44" height="44" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2" /><path d="M3.5 21c0-4.4 3.8-7 8.5-7s8.5 2.6 8.5 7z" /></svg>
            </span>
            <span className="who">
              <strong>{profile.name}</strong>
              <small>ID: {profile.user_id.slice(0, 7)}</small>
              <span className={`status-badge ${profile.identity_status}`}>
                {profile.identity_status === "verified" ? "Terverifikasi" : "Belum terverifikasi"}
              </span>
            </span>
            <span className="edit-btn" aria-label="Edit profil"><Ico n="pencil" /></span>
          </summary>
          <ProfileForm initialProfile={profile} />
        </details>
      </section>

      <p className="menu-title">Akun</p>
      <div className="menu-group">
        <Row icon="shield" label="Verifikasi Akun" href="/profile/verification" />
        <Row icon="car" label="Kendaraanku" href="/vehicles" />
        <Row icon="star" label="Rating saya" href="/profile/ratings" />
        <Row icon="history" label="Riwayat" />
      </div>

      <p className="menu-title">Preferensi &amp; dukungan</p>
      <div className="menu-group">
        <Row icon="gear" label="Pengaturan" />
        <Row icon="help" label="Bantuan" />
      </div>
      <LogoutButton />
    </main>
  );
}