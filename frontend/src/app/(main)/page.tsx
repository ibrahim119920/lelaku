import Link from "next/link";

import Icon from "@/components/ui/icon";
import { requireCurrentUser } from "@/lib/server/auth";

function getGreeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "Asia/Jakarta",
    }).format(new Date()),
  );

  if (hour < 11) return "Selamat pagi,";
  if (hour < 15) return "Selamat siang,";
  if (hour < 18) return "Selamat sore,";
  return "Selamat malam,";
}

export default async function HomePage() {
  const user = await requireCurrentUser();
  const firstName = user.name.split(" ")[0];

  return (
    <main>
      <section className="home-top">
        {/* STATIS: belum ada fitur lokasi & notifikasi, jadi hanya tampilan */}
        <div className="home-topbar">
          <p className="home-location">
            <span className="home-location-icon">
              <Icon name="pin" size={20} />
            </span>
            <span>
              <small>Lokasi sekarang</small>
              <strong>
                Sleman <Icon name="chevronDown" size={18} />
              </strong>
            </span>
          </p>
          <span className="home-bell" aria-hidden="true">
            <Icon name="bell" />
          </span>
        </div>

        <p className="home-greeting">
          <small>{getGreeting()}</small>
          <strong>{firstName}</strong>
        </p>

        <div className="home-searchrow">
          <Link className="home-search" href="/trips">
            <Icon name="search" />
            <span>Set tujuan kamu di sini...</span>
          </Link>
          <Link className="home-filter" href="/trips" aria-label="Buka pencarian dan filter">
            <Icon name="filter" />
          </Link>
        </div>
      </section>

      <section className="home-section">
        <div className="stack tight">
          <h2>Siap untuk pergi?</h2>
          <p>Pilih perjalanan atau tawarkan perjalananmu ke orang sekitar.</p>
        </div>

        <div className="home-actions">
          <Link className="home-action primary" href="/trips">
            <Icon name="car" />
            Cari Perjalanan
          </Link>
          <Link className="home-action" href="/trips/new">
            <Icon name="group" />
            Publikasikan
          </Link>
        </div>

        {/* Isian sebenarnya ada di halaman /trips; kartu ini jalan pintas ke sana */}
        <Link className="route-card" href="/trips">
          <span className="route-main">
            <span className="route-rows">
              <span className="route-row">
                <span className="route-marker origin" aria-hidden="true" />
                <span className="route-text">
                  <small>Titik Jemput</small>
                  <strong>Sleman, Yogyakarta</strong>
                </span>
              </span>
              <span className="route-row">
                <span className="route-marker" aria-hidden="true">
                  <Icon name="arrowDown" size={16} />
                </span>
                <span className="route-text">
                  <small>Titik Tujuan</small>
                  <strong className="placeholder">Ke mana kamu akan pergi?</strong>
                </span>
              </span>
            </span>
            <span className="route-swap" aria-hidden="true">
              <Icon name="swap" size={20} />
            </span>
          </span>
        </Link>
      </section>

      {/* STATIS: fitur dompet belum ada. Data di bawah hanya contoh tampilan. */}
      <section className="home-section">
        <div className="row">
          <h2>Dompetku</h2>
          <span className="soon-tag">Segera hadir</span>
        </div>
        <div className="wallet-card" role="group" aria-label="Contoh tampilan dompet, belum aktif">
          <div className="wallet-item">
            <span className="wallet-icon">
              <Icon name="card" />
            </span>
            <strong>Card</strong>
            <small>•• 8462</small>
          </div>
          <div className="wallet-item">
            <span className="wallet-icon">
              <Icon name="wallet" />
            </span>
            <strong>e-Wallet</strong>
            <small>Rp 248k</small>
          </div>
          <div className="wallet-item">
            <span className="wallet-icon">
              <Icon name="bank" />
            </span>
            <strong>Bank</strong>
            <small>2 linked</small>
          </div>
        </div>
      </section>
    </main>
  );
}