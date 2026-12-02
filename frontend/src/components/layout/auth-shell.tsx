import Image from "next/image";
import type { ReactNode } from "react";

type AuthShellProps = {
  title: string;
  subtitle: string;
  children: ReactNode;
};

export default function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        {/* width/height = ukuran asli file auth-hero.png hasil export Langkah 1 */}
        <Image className="auth-hero" src="/images/auth-hero.png" alt="" width={752} height={394} priority />
        <div className="stack tight">
          <h1 className="auth-title">{title}</h1>
          <p className="auth-subtitle">{subtitle}</p>
        </div>
        {children}
        <p className="auth-tagline">
          Satu akun, banyak tujuan.
          <br />
          Siap berbagi perjalanan berikutnya?
        </p>
      </section>
    </main>
  );
}