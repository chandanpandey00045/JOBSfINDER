import Link from "next/link";
import { redirect } from "next/navigation";
import { googleSignInAction } from "@/app/actions/auth";
import { googleEnabled } from "@/auth";
import { LoginForm } from "@/components/forms/auth-forms";
import { Button, Notice } from "@/components/ui";
import { getCurrentUser } from "@/server/auth/session";

export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  OAuthAccountNotLinked: "An account with this email already exists. Sign in with your password, then link Google in Settings.",
  AccessDenied: "Google sign-in was refused.",
};

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; changed?: string }> }) {
  if (await getCurrentUser()) redirect("/dashboard");
  const { error, changed } = await searchParams;
  return (
    <>
      <h1 className="mb-4 text-lg font-semibold">Sign in</h1>
      {error && <Notice tone="red" className="mb-3">{ERRORS[error] ?? "Sign-in failed. Please try again."}</Notice>}
      {changed && <Notice tone="green" className="mb-3">Password changed. Sign in again.</Notice>}
      {googleEnabled() && (
        <>
          <form action={googleSignInAction}><Button type="submit" className="w-full">Continue with Google</Button></form>
          <p className="my-3 text-center text-xs text-muted">or</p>
        </>
      )}
      <LoginForm />
      <p className="mt-4 text-center text-muted">New here? <Link href="/register" className="text-brand-text">Create an account</Link></p>
    </>
  );
}
