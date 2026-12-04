import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Link href="/dashboard" className="text-brand-text underline">Go to your dashboard</Link>
    </div>
  );
}
