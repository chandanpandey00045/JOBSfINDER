import Link from "next/link";
import { ResetForm } from "@/components/forms/auth-forms";
import { Notice } from "@/components/ui";

export const metadata = { title: "Choose a new password", referrer: "no-referrer" };

export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <>
      <h1 className="mb-4 text-lg font-semibold">Choose a new password</h1>
      {token ? <ResetForm token={token} /> : <Notice tone="red">This link is incomplete. Request a new one.</Notice>}
      <p className="mt-4 flex justify-center gap-4"><Link href="/login" className="text-brand-text">Sign in</Link><Link href="/forgot-password" className="text-brand-text">New link</Link></p>
    </>
  );
}
