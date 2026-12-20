import { NextResponse } from "next/server";
import { openLibrary } from "@/lib/freudLibrary";

type LibraryRow = {
  workId: string;
  title: string;
  author: string;
  translator: string;
  year: number;
  source: string;
  snippet: string;
};

function buildFtsQuery(raw: string): string {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[^\p{L}\p{N}_-]/gu, ""))
    .filter((part) => part.length >= 2)
    .slice(0, 8);
  return tokens.map((token) => `"${token}"`).join(" AND ");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawQuery = url.searchParams.get("q") ?? "";
  const ftsQuery = buildFtsQuery(rawQuery);
  const db = openLibrary();
  if (!db) {
    return NextResponse.json({ available: false, results: [] });
  }
  if (!ftsQuery) {
    db.close();
    return NextResponse.json({ available: true, results: [] });
  }

  try {
    const rows = db
      .prepare(
        `SELECT
           w.id AS workId,
           w.title AS title,
           w.author AS author,
           w.translator AS translator,
           w.year AS year,
           w.source AS source,
           snippet(chunks_fts, 2, '[', ']', ' … ', 28) AS snippet
         FROM chunks_fts
         JOIN works w ON w.id = chunks_fts.work_id
         WHERE chunks_fts MATCH ?
         ORDER BY bm25(chunks_fts)
         LIMIT 8`
      )
      .all(ftsQuery) as LibraryRow[];
    return NextResponse.json({ available: true, results: rows });
  } catch {
    return NextResponse.json({ available: true, results: [] }, { status: 400 });
  } finally {
    db.close();
  }
}
