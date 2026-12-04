import { ExternalLink } from "lucide-react";
import { PlatformMark } from "@/components/badges";
import { ImportForm } from "@/components/forms/import-form";
import { Card, CardTitle, PageHeader } from "@/components/ui";
import { PLATFORMS } from "@/lib/platforms";
import { requireUser } from "@/server/auth/session";
import { searchTerms } from "@/server/platforms";

export const metadata = { title: "Import a job" };

export default async function ImportPage() {
  const user = await requireUser();
  const { titles, locations } = await searchTerms(user.id);
  const place = locations.find((l) => !/remote/i.test(l)) ?? "";
  const assisted = PLATFORMS.filter((p) => p.searchUrl);

  return (
    <>
      <PageHeader title="Import a job" description="For LinkedIn, Naukri, Indeed and any other site: paste what you found. It is deduplicated and scored." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><ImportForm /></Card>
        <Card className="h-fit">
          <CardTitle description={`Opens each platform's own search for "${titles[0] ?? "Data Engineer"}"${place ? ` in ${place}` : ""}.`}>Search the platforms</CardTitle>
          <ul className="space-y-1">
            {assisted.map((p) => (
              <li key={p.key}>
                <a href={p.searchUrl!({ title: titles[0] ?? "Data Engineer", location: place })} target="_blank" rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-lg p-2 hover:bg-surface-2">
                  <PlatformMark platform={p.key} showName /> <ExternalLink className="size-3.5 text-muted" />
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
