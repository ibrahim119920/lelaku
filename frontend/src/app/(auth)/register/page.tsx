import AuthShell from "@/components/layout/auth-shell";
import RegisterForm from "@/features/auth/register-form";

export default function RegisterPage() {
  return (
    <AuthShell title="Buat akun baru" subtitle="Daftar dan mulai berbagi perjalananmu.">
      <RegisterForm />
    </AuthShell>
  );
}
