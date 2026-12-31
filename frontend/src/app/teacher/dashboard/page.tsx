import { TeacherDashboard, type DashboardView } from "@/components/TeacherDashboard";

const VIEWS: DashboardView[] = ["unreviewed", "drafts", "suggestions"];

export default async function TeacherDashboardPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const requested = (await searchParams).show;
  const show = VIEWS.find(view => view === requested);
  return <TeacherDashboard key={show ?? "all"} show={show} />;
}
