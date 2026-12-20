// Доступ к библиотеке трудов Фрейда (SQLite FTS5, собирается freud-neural-draft/prepare_data.py).
import { existsSync } from "node:fs";
import path from "node:path";
import { questionTerms } from "./freudTerms";

export type SqliteDb = {
  prepare: (sql: string) => { all: (...params: unknown[]) => unknown[] };
  close: () => void;
};
type DatabaseSyncCtor = new (path: string, options?: { readOnly?: boolean }) => SqliteDb;

export type Passage = { title: string; year: number; translator: string; text: string };

export function libraryPath() {
  return process.env.FREUD_LIBRARY_PATH ?? path.resolve(process.cwd(), "..", "freud-neural-draft", "data", "freud-library.sqlite");
}

/** Открывает библиотеку только для чтения или возвращает null, если её нет. */
export function openLibrary(): SqliteDb | null {
  const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => { DatabaseSync?: DatabaseSyncCtor } | undefined }).getBuiltinModule;
  const DatabaseSync = getBuiltin?.("node:sqlite")?.DatabaseSync;
  const file = libraryPath();
  if (!DatabaseSync || !existsSync(file)) return null;
  return new DatabaseSync(file, { readOnly: true });
}

/** Фрагменты, лучше всего отвечающие на вопрос (поиск по английским терминам, ранжирование bm25). */
export function findPassages(db: SqliteDb, question: string, limit = 4): { terms: string[]; passages: Passage[] } {
  const terms = questionTerms(question);
  if (terms.length === 0) return { terms, passages: [] };
  const rows = db.prepare(
    `SELECT w.title AS title, w.year AS year, w.translator AS translator, f.content AS text
     FROM chunks_fts f JOIN works w ON w.id = f.work_id
     WHERE chunks_fts MATCH ? ORDER BY bm25(chunks_fts) LIMIT ?`,
  ).all(terms.map(term => `"${term}"`).join(" OR "), limit) as Passage[];
  return { terms, passages: rows.map(row => ({ ...row, text: row.text.slice(0, 1500) })) };
}
