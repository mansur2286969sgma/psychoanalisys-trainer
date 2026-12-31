use crate::{
    error::AppError,
    models::{Concept, Evaluation, Reasoning, RubricItem},
};
use std::collections::HashSet;

pub fn observations(description: &str) -> Vec<String> {
    description
        .split_inclusive(['.', '!', '?', '\n'])
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .collect()
}

const QUOTES: [(char, char); 3] = [('«', '»'), ('“', '”'), ('"', '"')];

/// Фрагменты в кавычках (от двух слов): так студент выдаёт текст за слова пациента.
pub fn quoted_fragments(text: &str) -> Vec<String> {
    let mut found = Vec::new();
    let mut rest = text;
    while let Some((start, open)) = rest
        .char_indices()
        .find(|(_, c)| QUOTES.iter().any(|q| q.0 == *c))
    {
        let close = QUOTES
            .iter()
            .find(|q| q.0 == open)
            .map(|q| q.1)
            .unwrap_or(open);
        let after = &rest[start + open.len_utf8()..];
        let Some(end) = after.find(close) else { break };
        let fragment = after[..end].trim();
        if fragment.split_whitespace().count() >= 2 {
            found.push(fragment.to_owned());
        }
        rest = &after[end + close.len_utf8()..];
    }
    found
}

fn normalize(text: &str) -> String {
    text.to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Цитаты из ответа студента, которых нет ни в описании кейса, ни в репликах пациента.
pub fn unverified_quotes(answer: &[&str], sources: &[&str]) -> Vec<String> {
    let haystack = sources
        .iter()
        .map(|s| normalize(s))
        .collect::<Vec<_>>()
        .join(" | ");
    answer
        .iter()
        .flat_map(|text| quoted_fragments(text))
        .filter(|q| !haystack.contains(&normalize(q)))
        .collect()
}

/// Штраф за выдуманные цитаты: до 20 баллов, с пояснением в обратной связи.
pub fn apply_quote_check(evaluation: &mut Evaluation, unverified: &[String], language: &str) {
    if unverified.is_empty() {
        return;
    }
    let penalty = (10 * unverified.len() as i64).min(20);
    match evaluation.rubric.iter_mut().find(|r| r.id == "hypothesis") {
        Some(item) => item.points = (item.points - penalty).max(0),
        None => evaluation.score -= penalty,
    }
    if !evaluation.rubric.is_empty() {
        evaluation.score = evaluation.rubric.iter().map(|r| r.points).sum();
    }
    evaluation.score = evaluation.score.clamp(0, 100);
    let list = unverified
        .iter()
        .map(|q| format!("«{q}»"))
        .collect::<Vec<_>>()
        .join(", ");
    let note = match language {
        "en" => format!(
            "Quotes not found in the case or the patient's words: {list}. Cite only what was actually said."
        ),
        "kk" => format!(
            "Кейсте немесе пациент сөзінде жоқ дәйексөздер: {list}. Тек айтылған сөзге сүйеніңіз."
        ),
        _ => format!(
            "Цитаты не найдены ни в кейсе, ни в словах пациента: {list}. Опирайтесь только на то, что реально прозвучало."
        ),
    };
    evaluation.feedback = format!("{} {note}", evaluation.feedback.trim_end());
}

fn has_text(value: &str) -> bool {
    value.chars().filter(|ch| ch.is_alphabetic()).count() >= 10
}

pub fn validate_reasoning(reasoning: &Reasoning, public_len: usize) -> Result<(), AppError> {
    if reasoning.concept_ids.len() > 12
        || reasoning.observation_indices.len() > public_len
        || reasoning.alternative.chars().count() > 10000
        || reasoning.question.chars().count() > 10000
        || reasoning.confidence.is_some_and(|c| c > 100)
        || reasoning.dialogue_quotes.len() > 10
        || reasoning.dialogue_quotes.iter().any(|q| q.trim().is_empty() || q.chars().count() > 2000)
        || reasoning
            .observation_indices
            .iter()
            .any(|&i| i >= public_len)
        || reasoning.concept_ids.iter().collect::<HashSet<_>>().len() != reasoning.concept_ids.len()
        || reasoning
            .observation_indices
            .iter()
            .collect::<HashSet<_>>()
            .len()
            != reasoning.observation_indices.len()
    {
        return Err(AppError::BadRequest("Некорректная структура ответа".into()));
    }
    Ok(())
}

pub fn assess(
    hypothesis: &str,
    reasoning: Reasoning,
    expected: &[Concept],
    public: &[String],
    language: &str,
) -> Result<Evaluation, AppError> {
    validate_reasoning(&reasoning, public.len())?;
    let identified: Vec<_> = expected
        .iter()
        .filter(|c| reasoning.concept_ids.contains(&c.id))
        .collect();
    let wrong = reasoning
        .concept_ids
        .iter()
        .filter(|id| !expected.iter().any(|c| &c.id == *id))
        .count();
    let concept_score = (40 * identified.len())
        .checked_div(expected.len() + wrong)
        .unwrap_or(0) as i64;
    let rubric = vec![
        RubricItem {
            id: "concepts".into(),
            points: concept_score,
            maximum: 40,
        },
        RubricItem {
            id: "hypothesis".into(),
            points: if has_text(hypothesis) { 20 } else { 0 },
            maximum: 20,
        },
        RubricItem {
            id: "observations".into(),
            points: if reasoning.observation_indices.is_empty()
                && reasoning.dialogue_quotes.is_empty()
            {
                0
            } else if public.len() > 6 && reasoning.observation_indices.len() * 2 > public.len() {
                10
            } else {
                20
            },
            maximum: 20,
        },
        RubricItem {
            id: "alternative".into(),
            points: if has_text(&reasoning.alternative) {
                10
            } else {
                0
            },
            maximum: 10,
        },
        RubricItem {
            id: "question".into(),
            points: if has_text(&reasoning.question) { 10 } else { 0 },
            maximum: 10,
        },
    ];
    let feedback = match language {
        "en" => {
            "Structure check: concept selection is compared with the teacher's concept labels; other points reflect completed fields and quotations selected from the case. This does not assess meaning, relevance, negation or clinical accuracy. The teacher can review the reasoning and set a final score."
        }
        "kk" => {
            "Құрылымды тексеру: таңдалған ұғымдар оқытушы белгілеген ұғымдармен салыстырылады; басқа ұпайлар толтырылған өрістер мен кейстен таңдалған дәйексөздерді көрсетеді. Мағына, сәйкестік, терістеу және клиникалық дұрыстық бағаланбайды. Оқытушы пайымдауды тексеріп, қорытынды баға қоя алады."
        }
        _ => {
            "Проверка структуры: выбор концепций сопоставлен с разметкой преподавателя; остальные баллы отражают заполнение полей и выбор цитат из кейса. Смысл, уместность аргументов, отрицания и клиническая точность не оцениваются. Преподаватель может проверить рассуждение и выставить итоговый балл."
        }
    };
    let question = match language {
        "en" => {
            "How does the quoted observation support your hypothesis, and what would distinguish it from the alternative?"
        }
        "kk" => "Таңдалған бақылау болжамыңызды қалай қолдайды және оны баламадан не ажыратады?",
        _ => {
            "Как выбранное наблюдение поддерживает вашу гипотезу и что поможет отличить её от альтернативы?"
        }
    };
    Ok(Evaluation {
        assessment_mode: "learning".into(),
        method: Some("structured-v1".into()),
        score: rubric.iter().map(|r| r.points).sum(),
        rubric,
        identified_concepts: identified.iter().map(|c| c.name.clone()).collect(),
        missed_concepts: expected
            .iter()
            .filter(|c| !reasoning.concept_ids.contains(&c.id))
            .map(|c| c.name.clone())
            .collect(),
        supporting_evidence: reasoning
            .observation_indices
            .iter()
            .map(|&i| public[i].clone())
            .chain(reasoning.dialogue_quotes.iter().map(|q| format!("Пациент: {q}")))
            .collect(),
        feedback: feedback.into(),
        next_question: question.into(),
        reasoning: Some(reasoning),
        teacher_review: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn expected() -> Vec<Concept> {
        vec![Concept {
            id: "dreams".into(),
            name: "Сновидения".into(),
            description: "".into(),
            category: "".into(),
        }]
    }
    fn sample() -> Reasoning {
        Reasoning {
            concept_ids: vec!["dreams".into()],
            observation_indices: vec![0],
            alternative: "Возможно влияние недавних впечатлений".into(),
            question: "Какие ассоциации возникают к образу сна?".into(),
            confidence: Some(70),
            dialogue_quotes: vec![],
        }
    }
    #[test]
    fn score_has_visible_breakdown_and_is_not_semantic() {
        let result = assess(
            "Рабочая гипотеза о сновидении",
            sample(),
            &expected(),
            &["Текст сна.".into()],
            "ru",
        )
        .unwrap();
        assert_eq!(result.score, 100);
        assert_eq!(result.rubric.len(), 5);
        let mut value = sample();
        value.concept_ids.push("ego".into());
        assert!(
            assess(
                "Рабочая гипотеза о сновидении",
                value,
                &expected(),
                &["Текст сна.".into()],
                "ru"
            )
            .unwrap()
            .score
                < 100
        );
    }
    #[test]
    fn forged_or_duplicate_observations_are_rejected() {
        for indices in [vec![1], vec![0, 0]] {
            let mut value = sample();
            value.observation_indices = indices;
            assert!(assess("Гипотеза", value, &expected(), &["Текст.".into()], "ru").is_err());
        }
    }
    #[test]
    fn observation_segmentation_preserves_case_text() {
        assert_eq!(
            observations("Один факт. Другой факт!"),
            vec!["Один факт.", "Другой факт!"]
        );
    }

    #[test]
    fn invented_quotes_are_caught_and_penalized() {
        let sources = [
            "Пациент говорит: я опять опоздал на работу.",
            "Мне снилась мама, но я не помню деталей.",
        ];
        let answer =
            ["Он сказал «опять опоздал на работу» и «ненавижу своего отца», а ещё \"да\"."];
        assert_eq!(
            unverified_quotes(&answer, &sources),
            vec!["ненавижу своего отца"]
        );
        assert_eq!(
            quoted_fragments("“Мне снилась мама” и «без конца"),
            vec!["Мне снилась мама"]
        );

        let public = observations("Один факт. Другой факт!");
        let mut eval = assess(
            "Достаточно длинная гипотеза",
            sample(),
            &expected(),
            &public,
            "ru",
        )
        .unwrap();
        let before = eval.score;
        apply_quote_check(&mut eval, &["выдумка студента".into()], "ru");
        assert_eq!(eval.score, before - 10);
        assert!(eval.feedback.contains("«выдумка студента»"));
    }

    #[test]
    fn confidence_above_100_is_rejected() {
        let mut value = sample();
        value.confidence = Some(101);
        assert!(validate_reasoning(&value, 2).is_err());
        value.confidence = Some(100);
        assert!(validate_reasoning(&value, 2).is_ok());
    }

    #[test]
    fn dialogue_quote_counts_as_observation() {
        let mut value = sample();
        value.observation_indices.clear();
        value.dialogue_quotes = vec!["Я всегда боюсь подвести отца.".into()];
        let public = observations("Один факт. Другой факт!");
        let eval = assess("Достаточно длинная гипотеза", value, &expected(), &public, "ru").unwrap();
        let item = eval.rubric.iter().find(|r| r.id == "observations").unwrap();
        assert_eq!(item.points, 20);
        assert_eq!(eval.supporting_evidence, ["Пациент: Я всегда боюсь подвести отца."]);
    }
}
