CREATE TABLE patient_messages (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('student', 'patient')),
    text TEXT NOT NULL,
    question_type TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_patient_messages_case_student
    ON patient_messages(case_id, student_id, created_at);
