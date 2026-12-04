"use client";

import Link from "next/link";
import { useState } from "react";
import { toApiError } from "@/lib/api/client";
import { submitVerification } from "./verification-api";

const MAX = 5 * 1024 * 1024;
type Role = "driver" | "passenger";
type Notice = { title: string; desc: string; error?: boolean };

function checkFile(f: File | null): string {
  if (!f) return "";
  if (!["image/jpeg", "image/png"].includes(f.type)) return "Format harus JPG atau PNG.";
  if (f.size > MAX) return "Ukuran file maksimal 5 MB.";
  return "";
}

function FileCard(props: { title: string; tag?: string; hint: string; file: File | null; error: string; onPick: (f: File | null) => void }) {
  const { title, tag, hint, file, error, onPick } = props;
  return (
    <div className={`vfx-card${error ? " is-error" : ""}`}>
      <div className="vfx-card-row">
        <div className="vfx-card-text">
          <div className="vfx-card-title">
            <strong>{title}</strong>
            {tag ? <span className="vfx-tag">{tag}</span> : null}
          </div>
          <p>{error || (file ? `${file.name} • ${(file.size / 1048576).toFixed(1)} MB` : hint)}</p>
        </div>
        <label className="vfx-btn">
          {file ? "Ganti" : "Unggah"}
          <input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
        </label>
      </div>
      <small>JPG / PNG · Maks. 5 MB</small>
    </div>
  );
}

export default function VerificationForm() {
  const [role, setRole] = useState<Role>("driver");
  const [name, setName] = useState("");
  const [nik, setNik] = useState("");
  const [ktp, setKtp] = useState<File | null>(null);
  const [sim, setSim] = useState<File | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(false);

  const isDriver = role === "driver";
  const ktpErr = checkFile(ktp);
  const simErr = checkFile(sim);
  const ready = Boolean(name.trim() && nik && (!isDriver || sim) && !ktpErr && !simErr);

  const info: Notice = notice ?? {
    title: "Lengkapi data untuk memulai",
    desc: isDriver
      ? "Driver wajib mengisi nama, NIK, serta mengunggah SIM. KTP boleh dilewati."
      : "Penumpang cukup mengisi nama dan NIK. SIM dan KTP boleh dilewati.",
  };

  async function onSubmit() {
    setNotice(null);
    if (!name.trim() || !nik || (isDriver && !sim))
      return setNotice({ error: true, title: "Data wajib belum lengkap", desc: isDriver ? "Isi nama, NIK, dan unggah foto SIM." : "Isi nama dan NIK." });
    if (name.trim().length < 3 || /\d/.test(name))
      return setNotice({ error: true, title: "Nama tidak valid", desc: "Gunakan nama lengkap sesuai KTP." });
    if (!/^\d{16}$/.test(nik))
      return setNotice({ error: true, title: "Format NIK salah", desc: "NIK harus 16 digit angka." });
    setLoading(true);
    try {
      await submitVerification({ role, name: name.trim(), nik, sim, ktp });
      setNotice({
        title: "Verifikasi berhasil",
        desc: isDriver
          ? "Akunmu sekarang terverifikasi sebagai driver. Kamu bisa mempublikasikan perjalanan."
          : "Identitasmu sekarang terverifikasi. Kamu bisa bergabung ke perjalanan.",
      });
    } catch (err) {
      setNotice({ error: true, title: "Verifikasi gagal", desc: toApiError(err).message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="vfx">
      <div className="vfx-head">
        <Link href="/profile" className="vfx-logo" aria-label="Kembali ke profil">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192x192.png" alt="Lelaku" width={56} height={56} />
        </Link>
        <div className="vfx-head-r"><b>PENDAFTARAN</b><span>Lengkapi identitasmu</span></div>
      </div>

      <h1>Verifikasi identitas</h1>

      <div className={`vfx-info${info.error ? " is-error" : ""}`} role={info.error ? "alert" : undefined}>
        <strong>{info.title}</strong>
        <p>{info.desc}</p>
      </div>

      <p className="vfx-label">Saya mendaftar sebagai</p>
      <div className="vfx-toggle" role="group" aria-label="Saya mendaftar sebagai">
        {(["driver", "passenger"] as Role[]).map((r) => (
          <button key={r} type="button" className={role === r ? "on" : ""} onClick={() => setRole(r)}>
            {r === "driver" ? "Driver" : "Penumpang"}
          </button>
        ))}
      </div>
      <small className="vfx-help">Driver: SIM wajib &nbsp;•&nbsp; Penumpang: SIM &amp; KTP opsional</small>

      <label className="vfx-label" htmlFor="vf-name">Nama lengkap sesuai KTP</label>
      <input className="vfx-input" id="vf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Masukkan nama sesuai KTP" />

      <label className="vfx-label" htmlFor="vf-nik">Nomor Induk Kependudukan (NIK)</label>
      <input className="vfx-input" id="vf-nik" inputMode="numeric" maxLength={16} value={nik} onChange={(e) => setNik(e.target.value.replace(/\D/g, ""))} placeholder="Masukkan 16 digit NIK" />

      <FileCard title="Foto SIM" tag={isDriver ? "Wajib untuk driver" : "Opsional"} hint="Pastikan SIM masih berlaku." file={sim} error={simErr} onPick={setSim} />
      <FileCard title="Foto KTP" tag="Opsional" hint="Pastikan seluruh data terbaca jelas." file={ktp} error={ktpErr} onPick={setKtp} />

      <button className="vfx-submit" type="button" disabled={!ready || loading} aria-busy={loading} onClick={onSubmit}>
        {loading ? "Memeriksa dokumen..." : ready ? "Kirim verifikasi" : "Lengkapi data terlebih dahulu"}
      </button>
      <p className="vfx-note">Dokumenmu hanya digunakan untuk verifikasi identitas dan tidak ditampilkan ke pengguna lain.</p>
    </div>
  );
}