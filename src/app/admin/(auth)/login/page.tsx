import { LoginForm } from "./LoginForm";

export const metadata = { title: "Admin girişi" };

export default function LoginPage() {
  return (
    <main className="mx-auto mt-24 w-full max-w-sm px-4">
      <h1 className="font-display mb-6 text-center text-3xl">Admin girişi</h1>
      <LoginForm />
    </main>
  );
}
