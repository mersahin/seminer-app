import { LoginForm } from "./LoginForm";

export const metadata = { title: "Admin girişi" };

export default function LoginPage() {
  return (
    <main className="mx-auto mt-24 w-full max-w-sm px-4">
      <h1 className="mb-6 text-center text-2xl font-bold">Seminer Admin</h1>
      <LoginForm />
    </main>
  );
}
