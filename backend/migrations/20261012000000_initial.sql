PRAGMA foreign_keys = ON;

CREATE TABLE concepts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    category TEXT NOT NULL
);

CREATE TABLE cases (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('beginner', 'intermediate', 'advanced')),
    patient_age INTEGER NOT NULL DEFAULT 0,
    patient_gender TEXT NOT NULL DEFAULT '',
    patient_occupation TEXT NOT NULL DEFAULT '',
    presenting_problem TEXT NOT NULL,
    background TEXT NOT NULL,
    hidden_conflict TEXT NOT NULL,
    patient_behavior_rules TEXT NOT NULL DEFAULT '[]',
    forbidden_revelations TEXT NOT NULL DEFAULT '[]',
    evidence TEXT NOT NULL DEFAULT '[]',
    possible_interpretations TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT 'manual',
    is_published INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE case_concepts (
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    concept_id TEXT NOT NULL REFERENCES concepts(id),
    PRIMARY KEY (case_id, concept_id)
);

CREATE TABLE answers (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL DEFAULT 'anonymous',
    hypothesis TEXT NOT NULL,
    evaluation TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_cases_published_created ON cases(is_published, created_at DESC);
CREATE INDEX idx_cases_source_published ON cases(source, is_published);
CREATE INDEX idx_answers_case_created ON answers(case_id, created_at DESC);

INSERT INTO concepts (id, name, description, category) VALUES
('unconscious', 'Бессознательное', 'Содержание психики, влияющее на поведение вне прямого осознания.', 'structure'),
('id', 'Id (Оно)', 'Инстинктивная часть личности, действующая по принципу удовольствия.', 'structure'),
('ego', 'Ego (Я)', 'Часть личности, соотносящая желания, нормы и требования реальности.', 'structure'),
('superego', 'Super-Ego (Сверх-Я)', 'Часть личности, связанная с усвоенными нормами и идеалами.', 'structure'),
('repression', 'Вытеснение', 'Защитный механизм, при котором неприемлемое содержание исключается из сознания.', 'defense_mechanism'),
('defenses', 'Защитные механизмы', 'Психические стратегии, снижающие тревогу.', 'defense_mechanism'),
('conflict', 'Бессознательный конфликт', 'Столкновение противоречивых желаний и импульсов.', 'process'),
('dreams', 'Сновидения', 'Материал для исследования переживаний и ассоциаций клиента.', 'process'),
('free-association', 'Свободные ассоциации', 'Метод исследования, в котором человек говорит о возникающих мыслях без отбора.', 'method'),
('transference', 'Перенос (трансфер)', 'Переживание отношений с терапевтом через призму значимых прошлых отношений.', 'process'),
('development', 'Психосексуальное развитие', 'Теоретическая модель этапов психического развития.', 'development'),
('interpretation', 'Психоаналитическая интерпретация', 'Осторожное исследование возможного смысла переживаний и поведения.', 'method');