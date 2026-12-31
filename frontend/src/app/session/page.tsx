import { FirstSession } from "@/components/FirstSession";

export default async function SessionPage({ searchParams }: { searchParams: Promise<{ case?: string | string[] }> }) {
  const requested = (await searchParams).case;
  return <FirstSession initialCaseId={typeof requested === "string" ? requested : ""} />;
}
