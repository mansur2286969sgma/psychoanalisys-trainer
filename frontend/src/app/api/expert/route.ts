import { facts, infer, knowledgeVersion, rules, sources, evaluateHypothesis, type Observation } from "@/lib/expert";

export async function GET() {
  return Response.json({ version: knowledgeVersion, facts, rules, sources });
}
export async function POST(request: Request) {
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "invalid_json" }, { status: 400 }); }
  const observations = body?.observations;
  if (!Array.isArray(observations) || observations.length > facts.length || observations.some(o =>
    !o || !facts.some(f => f.id === o.fact) || !["yes", "no", "unknown"].includes(o.value)) ||
    new Set(observations.map(o => o.fact)).size !== observations.length ||
    (body.hypothesis !== undefined && (typeof body.hypothesis !== "string" || body.hypothesis.length > 10000))) {
    return Response.json({ error: "invalid_observations" }, { status: 400 });
  }
  const results = infer(observations as Observation[]);
  return Response.json({ version: knowledgeVersion, results,
    vocabulary: body.hypothesis?.trim() ? evaluateHypothesis(body.hypothesis, results.filter(r => r.status === "supported").map(r => r.ruleId)) : null });
}
