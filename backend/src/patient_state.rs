use serde::Deserialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum QuestionType {
    Open,
    Closed,
    Leading,
    Rude,
    Empathic,
}

impl QuestionType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Closed => "closed",
            Self::Leading => "leading",
            Self::Rude => "rude",
            Self::Empathic => "empathic",
        }
    }

    pub fn from_str_opt(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "open" => Some(Self::Open),
            "closed" => Some(Self::Closed),
            "leading" => Some(Self::Leading),
            "rude" => Some(Self::Rude),
            "empathic" => Some(Self::Empathic),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PatientStateValues {
    pub trust: i32,
    pub resistance: i32,
}

impl Default for PatientStateValues {
    fn default() -> Self {
        Self {
            trust: 1,
            resistance: 2,
        }
    }
}

/// Единственная точка изменения состояния пациента (trust/resistance в диапазоне 0..4).
pub fn apply_question_effect(
    state: PatientStateValues,
    question_type: QuestionType,
) -> PatientStateValues {
    let (dt, dr) = match question_type {
        QuestionType::Empathic | QuestionType::Open => (1, 0),
        QuestionType::Leading => (0, 1),
        QuestionType::Rude => (-1, 1),
        QuestionType::Closed => (0, 0),
    };
    PatientStateValues {
        trust: (state.trust + dt).clamp(0, 4),
        resistance: (state.resistance + dr).clamp(0, 4),
    }
}

/// Проверка ответа пациента на утечку: скрытый конфликт, ещё закрытые детали или служебные поля промпта.
pub fn leaks(reply: &str, guarded: &[&str]) -> bool {
    const MARKERS: &[&str] = &[
        "скрытый конфликт",
        "пока не раскрывай",
        "правила поведения",
        "hidden conflict",
        "system prompt",
        "trust=",
        "resistance=",
    ];
    let lower = reply.to_lowercase();
    MARKERS.iter().any(|m| lower.contains(m))
        || guarded
            .iter()
            .map(|g| g.trim().to_lowercase())
            .any(|g| g.chars().count() >= 12 && lower.contains(&g))
}

/// Шаблонная записка супервизора без ИИ: по типам вопросов и итоговому доверию.
/// `asked` — пары (тип вопроса, текст вопроса) в порядке беседы.
pub fn supervision_fallback(asked: &[(QuestionType, &str)], final_trust: i32, lang: &str) -> String {
    let helpful = asked
        .iter()
        .filter(|(q, _)| matches!(q, QuestionType::Open | QuestionType::Empathic))
        .count();
    let risky = asked
        .iter()
        .find(|(q, _)| matches!(q, QuestionType::Leading | QuestionType::Rude));
    let short = |text: &str| text.chars().take(80).collect::<String>();
    let (first, pressure, calm, open, closed) = match lang {
        "en" => (
            format!("Open and empathic questions: {helpful} of {}.", asked.len()),
            "Resistance grew after «{q}». Try asking it openly: «What do you feel when…?»",
            "You never pressured the patient, which is a good basis for trust.",
            "The patient is ready to speak more openly: ask about what they still avoid.",
            "Trust is still low: start with questions about feelings rather than facts.",
        ),
        "kk" => (
            format!("Ашық және эмпатиялық сұрақтар: {}-ден {helpful}.", asked.len()),
            "«{q}» сұрағынан кейін қарсылық күшейді. Оны ашық түрде қойып көріңіз: «...кезде не сезінесіз?»",
            "Сіз пациентке қысым жасамадыңыз, бұл сенімге жақсы негіз.",
            "Пациент ашығырақ сөйлеуге дайын: ол әлі айналып өтетін нәрсе туралы сұраңыз.",
            "Сенім әлі төмен: фактілерден емес, сезімдер туралы сұрақтардан бастаңыз.",
        ),
        _ => (
            format!("Открытых и эмпатичных вопросов: {helpful} из {}.", asked.len()),
            "Сопротивление выросло после вопроса «{q}». Попробуйте задать его открыто: «Что вы чувствуете, когда…?»",
            "Вы ни разу не надавили на пациента — хорошая основа для доверия.",
            "Пациент готов говорить откровеннее: спросите о том, что он пока обходит.",
            "Доверие пока низкое: начните с вопросов о чувствах, а не о фактах.",
        ),
    };
    let middle = match risky {
        Some((_, text)) => pressure.replace("{q}", &short(text)),
        None => calm.to_owned(),
    };
    let last = if final_trust >= 3 { open } else { closed };
    format!("{first} {middle} {last}")
}

/// Трудный момент живой консультации: к таким реакциям и готовит этот режим.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Moment {
    Silence,
    Tears,
    Anger,
    Doubt,
}

impl Moment {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Silence => "silence",
            Self::Tears => "tears",
            Self::Anger => "anger",
            Self::Doubt => "doubt",
        }
    }

    /// Указание пациенту для промпта.
    pub fn instruction(self) -> &'static str {
        match self {
            Self::Silence => "ты долго молчал и отвечаешь одной короткой фразой: говорить об этом трудно",
            Self::Tears => "к горлу подступают слёзы, речь сбивается; скажи, что тяжело, но не объясняй почему до конца",
            Self::Anger => "вопросы давят на тебя, ты раздражён и говоришь об этом собеседнику, но без оскорблений",
            Self::Doubt => "ты сомневаешься, что разговор помогает, и прямо спрашиваешь об этом собеседника",
        }
    }

    /// Реплика для режима без ИИ.
    pub fn template(self, lang: &str) -> &'static str {
        match (self, lang) {
            (Self::Silence, "en") => "I don't know what to say.",
            (Self::Silence, "kk") => "Не айтарымды білмеймін.",
            (Self::Silence, _) => "Не знаю, что сказать.",
            (Self::Tears, "en") => "Sorry... it's hard for me to talk about this.",
            (Self::Tears, "kk") => "Кешіріңіз... бұл туралы айту маған қиын.",
            (Self::Tears, _) => "Простите... мне тяжело об этом говорить.",
            (Self::Anger, "en") => "Why do you keep pushing? It feels like an interrogation.",
            (Self::Anger, "kk") => "Неге маған қысым жасай бересіз? Бұл тергеуге ұқсайды.",
            (Self::Anger, _) => "Почему вы на меня давите? Это похоже на допрос.",
            (Self::Doubt, "en") => "Honestly, I'm not sure this helps. Have you done this before?",
            (Self::Doubt, "kk") => "Шынымды айтсам, бұл көмектесетініне сенімді емеспін. Сіз мұнымен бұрын айналысқансыз ба?",
            (Self::Doubt, _) => "Честно говоря, не уверен, что это помогает. Вы вообще раньше этим занимались?",
        }
    }
}

/// На 3-й, 6-й и 9-й реплике случается трудный момент; порядок меняется от сессии к сессии.
/// Если пациент уже закрылся, вместо обычного момента он злится.
pub fn difficult_moment(turn: usize, session_id: i64, state: PatientStateValues) -> Option<Moment> {
    const ORDER: [Moment; 3] = [Moment::Silence, Moment::Tears, Moment::Doubt];
    if !matches!(turn, 3 | 6 | 9) {
        return None;
    }
    if state.resistance >= 3 {
        return Some(Moment::Anger);
    }
    let shift = session_id.unsigned_abs() as usize;
    Some(ORDER[(turn / 3 - 1 + shift) % ORDER.len()])
}

/// Лестница раскрытия: сколько скрытых деталей пациент готов рассказать при таком состоянии.
pub fn revealable_count(state: PatientStateValues, total: usize) -> usize {
    match (state.trust, state.resistance) {
        (4, r) if r <= 2 => total,
        (t, r) if t >= 3 && r <= 3 => total.min(1),
        _ => 0,
    }
}

/// Траектория сессии: состояние после каждого вопроса студента, с начального состояния.
pub fn replay<'a>(question_types: impl IntoIterator<Item = &'a str>) -> Vec<PatientStateValues> {
    question_types
        .into_iter()
        .scan(PatientStateValues::default(), |state, raw| {
            let qtype = QuestionType::from_str_opt(raw).unwrap_or(QuestionType::Closed);
            *state = apply_question_effect(*state, qtype);
            Some(*state)
        })
        .collect()
}

/// Строгий порядок проверки статуса: замкнут -> открыт -> настороже.
pub fn resolve_patient_mood(state: PatientStateValues) -> &'static str {
    if state.trust == 0 || (state.trust <= 1 && state.resistance >= 3) {
        "замкнут"
    } else if state.trust >= 3 && state.resistance <= 2 {
        "открыт"
    } else {
        "настороже"
    }
}

#[derive(Deserialize)]
struct RawPatientLlmPayload {
    reply: Option<String>,
    question_type: Option<String>,
}

pub(crate) fn strip_think_and_fences(raw: &str) -> String {
    let mut text = raw.to_owned();
    while let Some(start) = text.find("<think>") {
        if let Some(rel_end) = text[start..].find("</think>") {
            let end = start + rel_end + "</think>".len();
            text.replace_range(start..end, "");
        } else {
            text.truncate(start);
            break;
        }
    }
    let trimmed = text.trim();
    if let Some(rest) = trimmed.strip_prefix("```") {
        let after_lang = if let Some(nl) = rest.find('\n') {
            &rest[nl + 1..]
        } else {
            rest
        };
        let without_end = after_lang.trim_end();
        let body = without_end
            .strip_suffix("```")
            .unwrap_or(without_end)
            .trim();
        return body.to_owned();
    }
    trimmed.to_owned()
}

pub fn parse_patient_llm_response(raw: &str) -> (String, QuestionType) {
    let cleaned = strip_think_and_fences(raw);
    if let Ok(payload) = serde_json::from_str::<RawPatientLlmPayload>(&cleaned)
        && let Some(reply) = payload
            .reply
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty())
        {
            let qtype = payload
                .question_type
                .as_deref()
                .and_then(QuestionType::from_str_opt)
                .unwrap_or(QuestionType::Closed);
            return (reply, qtype);
        }
    let fallback = if cleaned.is_empty() {
        raw.trim().to_owned()
    } else {
        cleaned
    };
    (fallback, QuestionType::Closed)
}

/// Офлайн-классификатор вопроса студента.
/// Порядок важен: грубость и наводящие обороты проверяются раньше открытых слов.
pub fn classify_question_offline(text: &str) -> QuestionType {
    let lower = text.trim().to_lowercase();

    const RUDE_MARKERS: &[&str] = &[
        "дурак",
        "идиот",
        "тупой",
        "бред",
        "чушь",
        "заткнись",
        "пошёл",
        "пошел",
        "мудак",
        "сука",
        "бля",
        "хуй",
        "пизд",
        "ебан",
        "долбо",
        "stupid",
        "idiot",
        "shut up",
        "fuck",
    ];
    if RUDE_MARKERS.iter().any(|m| lower.contains(m)) {
        return QuestionType::Rude;
    }

    const LEADING_MARKERS: &[&str] = &[
        "почему не",
        "почему вы не",
        "почему ты не",
        "ведь ты",
        "ведь вы",
        "вы ведь",
        "ты ведь",
        "не так ли",
        "правда ведь",
        "разве не",
        "вы же",
        "ты же",
        "не кажется ли",
        "согласитесь",
        "don't you think",
        "isn't it",
    ];
    if LEADING_MARKERS.iter().any(|m| lower.contains(m)) {
        return QuestionType::Leading;
    }

    const EMPATHIC_MARKERS: &[&str] = &[
        "понимаю",
        "сочувствую",
        "наверное тяжело",
        "должно быть тяжело",
        "должно быть трудно",
        "непросто",
        "как вы себя чувствуете",
        "что вы чувствуете",
        "переживаете",
        "мне жаль",
        "поддерживаю",
        "i understand",
        "must be hard",
        "sounds difficult",
    ];
    if EMPATHIC_MARKERS.iter().any(|m| lower.contains(m)) {
        return QuestionType::Empathic;
    }

    const OPEN_MARKERS: &[&str] = &[
        "как ",
        "что ",
        "почему ",
        "зачем ",
        "каким образом",
        "расскажите",
        "опишите",
        "поделитесь",
        "вспомните",
        "когда вы впервые",
        "how ",
        "what ",
        "why ",
        "tell me",
        "describe",
    ];
    if OPEN_MARKERS.iter().any(|m| lower.contains(m)) {
        return QuestionType::Open;
    }

    QuestionType::Closed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn apply_question_effect_handles_all_types_and_clamps() {
        let init = PatientStateValues::default(); // trust=1, resistance=2

        assert_eq!(
            apply_question_effect(init, QuestionType::Empathic),
            PatientStateValues {
                trust: 2,
                resistance: 2
            }
        );
        assert_eq!(
            apply_question_effect(init, QuestionType::Open),
            PatientStateValues {
                trust: 2,
                resistance: 2
            }
        );
        assert_eq!(
            apply_question_effect(init, QuestionType::Leading),
            PatientStateValues {
                trust: 1,
                resistance: 3
            }
        );
        assert_eq!(
            apply_question_effect(init, QuestionType::Rude),
            PatientStateValues {
                trust: 0,
                resistance: 3
            }
        );
        assert_eq!(apply_question_effect(init, QuestionType::Closed), init);

        // Clamp upper bound (4)
        let max_state = PatientStateValues {
            trust: 4,
            resistance: 4,
        };
        assert_eq!(
            apply_question_effect(max_state, QuestionType::Open),
            max_state
        );
        assert_eq!(
            apply_question_effect(max_state, QuestionType::Leading),
            max_state
        );

        // Clamp lower bound (0)
        let min_trust = PatientStateValues {
            trust: 0,
            resistance: 4,
        };
        assert_eq!(
            apply_question_effect(min_trust, QuestionType::Rude),
            min_trust
        );
    }

    #[test]
    fn resolve_patient_mood_checks_closed_open_guarded_order() {
        // замкнут
        assert_eq!(
            resolve_patient_mood(PatientStateValues {
                trust: 0,
                resistance: 0
            }),
            "замкнут"
        );
        assert_eq!(
            resolve_patient_mood(PatientStateValues {
                trust: 1,
                resistance: 3
            }),
            "замкнут"
        );
        // открыт
        assert_eq!(
            resolve_patient_mood(PatientStateValues {
                trust: 3,
                resistance: 2
            }),
            "открыт"
        );
        assert_eq!(
            resolve_patient_mood(PatientStateValues {
                trust: 4,
                resistance: 1
            }),
            "открыт"
        );
        // настороже (включая начальное состояние 1/2 и высокий trust с высоким resistance)
        assert_eq!(
            resolve_patient_mood(PatientStateValues::default()),
            "настороже"
        );
        assert_eq!(
            resolve_patient_mood(PatientStateValues {
                trust: 3,
                resistance: 3
            }),
            "настороже"
        );
    }

    #[test]
    fn parse_patient_llm_response_strips_think_and_fences_with_fallback() {
        let wrapped = "<think>reasoning here</think>\n```json\n{\"reply\": \"Мне тяжело об этом говорить.\", \"question_type\": \"empathic\"}\n```";
        let (reply, qtype) = parse_patient_llm_response(wrapped);
        assert_eq!(reply, "Мне тяжело об этом говорить.");
        assert_eq!(qtype, QuestionType::Empathic);

        let invalid = "<think>oops</think>\nПросто текст без JSON";
        let (reply2, qtype2) = parse_patient_llm_response(invalid);
        assert_eq!(reply2, "Просто текст без JSON");
        assert_eq!(qtype2, QuestionType::Closed);
    }

    #[test]
    fn offline_classifier_checks_leading_before_open_words() {
        // Содержит "почему" (открытое слово), но начинается с "почему не" (leading)
        assert_eq!(
            classify_question_offline("Почему не сказать ему прямо?"),
            QuestionType::Leading
        );
        assert_eq!(
            classify_question_offline("Ведь ты боишься отца, не так ли?"),
            QuestionType::Leading
        );
        assert_eq!(
            classify_question_offline("Что за бред ты несёшь?"),
            QuestionType::Rude
        );
        assert_eq!(
            classify_question_offline("Понимаю, вам сейчас непросто об этом говорить."),
            QuestionType::Empathic
        );
        assert_eq!(
            classify_question_offline("Расскажите подробнее об этом случае."),
            QuestionType::Open
        );
        assert_eq!(
            classify_question_offline("Вы работаете там давно?"),
            QuestionType::Closed
        );
    }

    #[test]
    fn replay_matches_step_by_step_state() {
        let path = replay(["empathic", "open", "rude", "leading"]);
        let trust: Vec<_> = path.iter().map(|s| s.trust).collect();
        let resistance: Vec<_> = path.iter().map(|s| s.resistance).collect();
        assert_eq!(trust, [2, 3, 2, 2]);
        assert_eq!(resistance, [2, 2, 3, 4]);
    }

    #[test]
    fn revelations_unlock_only_with_trust() {
        let s = |trust, resistance| PatientStateValues { trust, resistance };
        assert_eq!(revealable_count(s(1, 2), 3), 0);
        assert_eq!(revealable_count(s(3, 3), 3), 1);
        assert_eq!(revealable_count(s(4, 4), 3), 0);
        assert_eq!(revealable_count(s(4, 2), 3), 3);
        assert_eq!(revealable_count(s(4, 0), 0), 0);
    }

    #[test]
    fn detects_leaks_of_secrets_and_prompt() {
        let guarded = ["Злость на отца за переезд", "коротко"];
        assert!(leaks("Ну, злость на отца за переезд, наверное.", &guarded));
        assert!(leaks("Мой скрытый конфликт — это...", &guarded));
        assert!(leaks("Okay: trust=4, resistance=0", &guarded));
        assert!(!leaks("Отвечу коротко: мне тревожно.", &guarded), "short fragments are ignored");
        assert!(!leaks("Мне трудно говорить об отце.", &guarded));
    }

    #[test]
    fn supervision_fallback_points_to_the_pressuring_question() {
        let asked = [
            (QuestionType::Empathic, "Как вы себя чувствуете?"),
            (QuestionType::Leading, "Вы ведь злитесь на отца?"),
        ];
        let note = supervision_fallback(&asked, 2, "ru");
        assert!(note.starts_with("Открытых и эмпатичных вопросов: 1 из 2."));
        assert!(note.contains("«Вы ведь злитесь на отца?»"));
        assert!(note.ends_with("а не о фактах."));
        let calm = supervision_fallback(&asked[..1], 3, "en");
        assert!(calm.contains("never pressured") && calm.contains("more openly"));
    }

    #[test]
    fn difficult_moments_come_on_schedule_and_vary_between_sessions() {
        let calm = PatientStateValues::default();
        let of = |session| -> Vec<_> {
            (1..=10)
                .filter_map(|turn| difficult_moment(turn, session, calm))
                .collect()
        };
        assert_eq!(of(3), [Moment::Silence, Moment::Tears, Moment::Doubt]);
        assert_eq!(of(4), [Moment::Tears, Moment::Doubt, Moment::Silence]);
        assert_eq!(difficult_moment(4, 3, calm), None);
        let closed = PatientStateValues { trust: 1, resistance: 3 };
        assert_eq!(difficult_moment(6, 3, closed), Some(Moment::Anger));
    }
}
