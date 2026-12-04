import Link from "next/link";
import { redirect } from "next/navigation";
import { googleSignInAction } from "@/app/actions/auth";
import { googleEnabled } from "@/auth";
import { RegisterForm } from "@/components/forms/auth-forms";
import { Button } from "@/components/ui";
import { getCurrentUser } from "@/server/auth/session";

export const metadata = { title: "Create account" };

export default async function Register() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <>
      <h1 className="mb-4 text-lg font-semibold">Create your account</h1>
      {googleEnabled() && (
        <>
          <form action={googleSignInAction}><Button type="submit" className="w-full">Continue with Google</Button></form>
          <p className="my-3 text-center text-xs text-muted">or</p>
        </>
      )}
      <RegisterForm />
      <p className="mt-4 text-center text-muted">Have an account? <Link href="/login" className="text-brand-text">Sign in</Link></p>
    </>
  );
}
