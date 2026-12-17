ALTER TABLE patient_messages
    ADD COLUMN session_id INTEGER NOT NULL DEFAULT 1;

CREATE TABLE patient_state (
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    trust INTEGER NOT NULL DEFAULT 1 CHECK (trust BETWEEN 0 AND 4),
    resistance INTEGER NOT NULL DEFAULT 2 CHECK (resistance BETWEEN 0 AND 4),
    current_session_id INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (case_id, student_id)
);
