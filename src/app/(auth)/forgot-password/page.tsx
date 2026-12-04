import Link from "next/link";
import { ForgotForm } from "@/components/forms/auth-forms";
import { Notice } from "@/components/ui";
import { mailConfigured } from "@/server/mail";

export const metadata = { title: "Forgot password" };
export const dynamic = "force-dynamic";

export default function Forgot() {
  return (
    <>
      <h1 className="mb-4 text-lg font-semibold">Reset your password</h1>
      {!mailConfigured() && (
        <Notice tone="amber" className="mb-3">
          {process.env.NODE_ENV === "production" ? "Email is not configured, so reset links cannot be sent. Contact the administrator." : "Email is not configured. In development the link is printed in the server console."}
        </Notice>
      )}
      <ForgotForm />
      <p className="mt-4 text-center"><Link href="/login" className="text-brand-text">Back to sign in</Link></p>
    </>
  );
}
