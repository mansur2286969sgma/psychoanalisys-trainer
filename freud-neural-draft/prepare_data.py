"""Build the Sigmund Freud corpus (books, scientific papers, lectures, case histories)."""
import hashlib
import json
import re
import shutil
import sqlite3
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent

SELECTED_PAPERS_ID = 75132
SELECTED_CHAPTERS = [
    ("I", "II", "The Psychic Mechanism of Hysterical Phenomena", "paper", 1893),
    ("II", "III", "The Case of Miss Lucy R.", "case_history", 1895),
    ("III", "IV", "The Case of Miss Elisabeth v. R.", "case_history", 1895),
    ("IV", "V", "The Psychotherapy of Hysteria", "paper", 1895),
    ("V", "VI", "The Defense Neuro-Psychoses", "paper", 1894),
    ("VI", "VII", "On the Right to Separate from Neurasthenia a Definite Symptom-Complex as Anxiety Neurosis", "paper", 1895),
    ("VII", "VIII", "Further Observations on the Defense Neuropsychoses", "paper", 1896),
    ("VIII", "IX", "On Psychotherapy", "paper", 1904),
    ("IX", "X", "My Views on the Role of Sexuality in the Etiology of the Neuroses", "paper", 1906),
    ("X", None, "Hysterical Fancies and Their Relations to Bisexuality", "paper", 1908),
]

BOOKS = [
    {"ebook_id": 66048, "title": "The Interpretation of Dreams", "category": "book", "year": 1900, "translator": "A. A. Brill"},
    {"ebook_id": 38219, "title": "A General Introduction to Psychoanalysis", "category": "lectures", "year": 1920, "translator": "G. Stanley Hall"},
    {"ebook_id": 15489, "title": "Dream Psychology: Psychoanalysis for Beginners", "category": "book", "year": 1920, "translator": "M. D. Eder"},
    {"ebook_id": 14969, "title": "Three Contributions to the Theory of Sex", "category": "book", "year": 1905, "translator": "A. A. Brill"},
    {"ebook_id": 41214, "title": "Totem and Taboo", "category": "book", "year": 1913, "translator": "A. A. Brill"},
    {"ebook_id": 35877, "title": "Group Psychology and the Analysis of the Ego", "category": "book", "year": 1921, "translator": "James Strachey"},
]


def _download(ebook_id: int, dest: Path) -> None:
    urls = [
        f"https://gutenberg.pglaf.org/cache/epub/{ebook_id}/pg{ebook_id}.txt",
        f"https://www.gutenberg.org/cache/epub/{ebook_id}/pg{ebook_id}.txt",
    ]
    last_err = None
    for url in urls:
        try:
            req = Request(url, headers={"User-Agent": "psychoanalysis-trainer/1.0"})
            with urlopen(req, timeout=60) as response:
                dest.write_bytes(response.read())
            return
        except Exception as err:
            last_err = err
    raise RuntimeError(f"Failed to download Gutenberg #{ebook_id}: {last_err}")


def _strip_gutenberg_boilerplate(text: str) -> str:
    start = re.search(r"\*\*\* START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK .*?\*\*\*", text)
    end = re.search(r"\*\*\* END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK .*?\*\*\*", text)
    if start and end and end.start() > start.end():
        text = text[start.end():end.start()]
    paragraphs = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", text)]
    return "\n\n".join(p for p in paragraphs if p)


def _chunk_text(text: str, max_chars: int = 2000) -> list[str]:
    chunks = []
    current = []
    current_len = 0
    for para in text.split("\n\n"):
        if current and current_len + len(para) + 2 > max_chars:
            chunks.append("\n\n".join(current))
            current = [para]
            current_len = len(para)
        else:
            current.append(para)
            current_len += len(para) + 2
    if current:
        chunks.append("\n\n".join(current))
    return chunks


def _build_sqlite(records: list[dict], db_path: Path) -> None:
    if db_path.exists():
        db_path.unlink()
    con = sqlite3.connect(db_path)
    cur = con.cursor()
    cur.executescript(
        """
        CREATE TABLE works (
            id TEXT PRIMARY KEY,
            ebook_id INTEGER NOT NULL,
            author TEXT NOT NULL,
            translator TEXT NOT NULL,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            year INTEGER NOT NULL,
            language TEXT NOT NULL,
            source TEXT NOT NULL,
            char_count INTEGER NOT NULL,
            word_count INTEGER NOT NULL,
            text TEXT NOT NULL
        );
        CREATE TABLE chunks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            work_id TEXT NOT NULL REFERENCES works(id) ON DELETE CASCADE,
            chunk_index INTEGER NOT NULL,
            content TEXT NOT NULL
        );
        CREATE INDEX idx_works_category ON works(category);
        CREATE INDEX idx_chunks_work ON chunks(work_id, chunk_index);
        """
    )
    fts_enabled = False
    try:
        cur.execute("CREATE VIRTUAL TABLE chunks_fts USING fts5(work_id UNINDEXED, title, content);")
        fts_enabled = True
    except sqlite3.OperationalError:
        fts_enabled = False

    for rec in records:
        cur.execute(
            """
            INSERT INTO works (id, ebook_id, author, translator, title, category, year, language, source, char_count, word_count, text)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                rec["id"],
                rec["ebook_id"],
                rec["author"],
                rec["translator"],
                rec["title"],
                rec["category"],
                rec["year"],
                rec["language"],
                rec["source"],
                rec["char_count"],
                rec["word_count"],
                rec["text"],
            ),
        )
        for idx, chunk in enumerate(_chunk_text(rec["text"])):
            cur.execute("INSERT INTO chunks (work_id, chunk_index, content) VALUES (?, ?, ?)", (rec["id"], idx, chunk))
            if fts_enabled:
                cur.execute("INSERT INTO chunks_fts (work_id, title, content) VALUES (?, ?, ?)", (rec["id"], rec["title"], chunk))

    con.commit()
    con.close()


def prepare():
    folder = ROOT / "data"
    books_dir = folder / "books"
    folder.mkdir(exist_ok=True)
    books_dir.mkdir(exist_ok=True)

    raw_75132 = folder / "freud-75132.txt"
    bundled = Path("/opt/corpus/freud-75132.txt")
    if not raw_75132.exists():
        if bundled.exists():
            shutil.copyfile(bundled, raw_75132)
        else:
            _download(SELECTED_PAPERS_ID, raw_75132)

    text_75132 = raw_75132.read_text(encoding="utf-8-sig")
    end_marker = re.search(r"\*\*\* END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK .*?\*\*\*", text_75132)
    end_pos = end_marker.start() if end_marker else len(text_75132)
    text_75132_body = text_75132[:end_pos]

    records = []
    manifest_sources = [
        {
            "ebook_id": SELECTED_PAPERS_ID,
            "title": "Selected papers on hysteria and other psychoneuroses",
            "download_url": f"https://www.gutenberg.org/cache/epub/{SELECTED_PAPERS_ID}/pg{SELECTED_PAPERS_ID}.txt",
            "raw_sha256": hashlib.sha256(raw_75132.read_bytes()).hexdigest(),
            "year": 1909,
            "language": "en",
            "rights": "Public domain in USA per Gutenberg. Full license in raw source.",
        }
    ]

    for number, following, title, category, year in SELECTED_CHAPTERS:
        if following:
            pattern = rf"(?ms)^\s*CHAPTER {number}\.\s*$(.*?)^\s*CHAPTER {following}\.\s*$"
        else:
            pattern = rf"(?ms)^\s*CHAPTER {number}\.\s*$(.*)\Z"
        match = re.search(pattern, text_75132_body)
        if not match:
            raise ValueError(f"Missing chapter {number}; source layout changed")
        paragraphs = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", match[1])]
        body = "\n\n".join(p for p in paragraphs if p)
        records.append({
            "id": f"freud-75132-{number.lower()}",
            "ebook_id": SELECTED_PAPERS_ID,
            "author": "Sigmund Freud",
            "translator": "A. A. Brill",
            "language": "en",
            "category": category,
            "year": year,
            "title": title,
            "source": f"https://www.gutenberg.org/ebooks/{SELECTED_PAPERS_ID}",
            "char_count": len(body),
            "word_count": len(body.split()),
            "text": body,
        })

    for book in BOOKS:
        eid = book["ebook_id"]
        raw_book = books_dir / f"freud-{eid}.txt"
        if not raw_book.exists():
            _download(eid, raw_book)
        body = _strip_gutenberg_boilerplate(raw_book.read_text(encoding="utf-8-sig"))
        records.append({
            "id": f"freud-{eid}",
            "ebook_id": eid,
            "author": "Sigmund Freud",
            "translator": book["translator"],
            "language": "en",
            "category": book["category"],
            "year": book["year"],
            "title": book["title"],
            "source": f"https://www.gutenberg.org/ebooks/{eid}",
            "char_count": len(body),
            "word_count": len(body.split()),
            "text": body,
        })
        manifest_sources.append({
            "ebook_id": eid,
            "title": book["title"],
            "category": book["category"],
            "download_url": f"https://www.gutenberg.org/cache/epub/{eid}/pg{eid}.txt",
            "raw_sha256": hashlib.sha256(raw_book.read_bytes()).hexdigest(),
            "year": book["year"],
            "language": "en",
            "rights": "Public domain in USA per Gutenberg. Full license in raw source.",
        })

    jsonl_payload = "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in records)
    (folder / "cases.jsonl").write_text(jsonl_payload, encoding="utf-8")
    (folder / "freud-corpus.jsonl").write_text(jsonl_payload, encoding="utf-8")
    _build_sqlite(records, folder / "freud-library.sqlite")

    manifest = {
        "total_works": len(records),
        "total_chars": sum(r["char_count"] for r in records),
        "total_words": sum(r["word_count"] for r in records),
        "categories": {
            cat: sum(1 for r in records if r["category"] == cat)
            for cat in sorted({r["category"] for r in records})
        },
        "sources": manifest_sources,
    }
    (folder / "source.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Prepared {len(records)} Freud works ({manifest['total_words']:,} words) in {folder}")


if __name__ == "__main__":
    prepare()
