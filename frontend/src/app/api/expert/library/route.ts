import { existsSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

type SqliteDb = {
  prepare: (sql: string) => { all: (...params: unknown[]) => unknown[] };
  close: () => void;
};

function getDatabaseSync(): (new (path: string, options?: { readOnly?: boolean }) => SqliteDb) | null {
  const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => { DatabaseSync?: new (path: string, options?: { readOnly?: boolean }) => SqliteDb } | undefined }).getBuiltinModule;
  return getBuiltin?.("node:sqlite")?.DatabaseSync ?? null;
}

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
  const dbPath = path.resolve(process.cwd(), "..", "freud-neural-draft", "data", "freud-library.sqlite");

  if (!existsSync(dbPath)) {
    return NextResponse.json({ available: false, results: [] });
  }
  const DatabaseSync = getDatabaseSync();
  if (!DatabaseSync) {
    return NextResponse.json({ available: false, results: [] });
  }
  if (!ftsQuery) {
    return NextResponse.json({ available: true, results: [] });
  }

  let db: SqliteDb | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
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
    db?.close();
  }
}
