ALTER TABLE cases ADD COLUMN owner_student_id TEXT;
CREATE INDEX idx_cases_owner ON cases(owner_student_id);
