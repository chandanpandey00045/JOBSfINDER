import { Bars } from "@/components/charts";
import { Card, CardTitle, PageHeader, Stat } from "@/components/ui";
import { analytics } from "@/server/analytics";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Analytics" };

export default async function Analytics() {
  const user = await requireUser();
  const data = await analytics(user.id);
  const percent = (value: number | null) => (value === null ? "—" : `${value}%`);
  const { totals } = data;
  return (
    <>
      <PageHeader title="Analytics" description="Based only on applications you have confirmed." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Applications submitted" value={totals.submitted} />
        <Stat label="Submission success rate" value={percent(data.successRate)} hint={`${totals.submitted} confirmed, ${totals.failedAttempts} failed attempts`} />
        <Stat label="Employer response rate" value={percent(data.responseRate)} hint={`${totals.responded} of ${totals.submitted} moved past Applied`} />
        <Stat label="Interview conversion" value={percent(data.interviewRate)} hint={`${totals.interviews} of ${totals.submitted} reached interview`} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><CardTitle>Applications by week</CardTitle><Bars data={data.weekly} valueKey="applications" valueName="Applications" title="Applications per week, last 12 weeks" /></Card>
        <Card><CardTitle>Applications by month</CardTitle><Bars data={data.monthly} valueKey="applications" valueName="Applications" title="Applications per month, last 12 months" /></Card>
        <Card><CardTitle>Applications by platform</CardTitle><Bars horizontal data={data.byPlatform} valueKey="applications" valueName="Applications" title="Applications by platform" /></Card>
        <Card><CardTitle description="How many applications ever reached each stage">Interview funnel</CardTitle><Bars horizontal data={data.funnel} valueKey="applications" valueName="Applications" title="Applications reaching each stage" /></Card>
        <Card className="lg:col-span-2"><CardTitle description={`${totals.scored} scored jobs`}>Job match distribution</CardTitle><Bars data={data.distribution} valueKey="jobs" valueName="Jobs" title="Number of jobs in each match score range" /></Card>
      </div>
    </>
  );
}
