import AuthShell from "@/components/layout/auth-shell";
import LoginForm from "@/features/auth/login-form";

export default function LoginPage() {
  return (
    <AuthShell title="Selamat datang kembali" subtitle="Login ke akunmu untuk melanjutkan perjalanan.">
      <LoginForm />
    </AuthShell>
  );
}