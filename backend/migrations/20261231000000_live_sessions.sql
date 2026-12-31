-- Режим «Первая консультация»: одна строка на сессию, тревога студента до и после (0..10).
CREATE TABLE live_sessions (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    patient_session_id INTEGER NOT NULL,
    anxiety_before INTEGER NOT NULL CHECK (anxiety_before BETWEEN 0 AND 10),
    anxiety_after INTEGER CHECK (anxiety_after BETWEEN 0 AND 10),
    started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at TEXT
);

CREATE INDEX idx_live_sessions_student ON live_sessions(student_id, started_at);
