//! Deterministic terminology coverage for offline case feedback, not clinical grading.
use crate::models::Evaluation;

pub fn evaluate(prompt: &str) -> Evaluation {
    let hypothesis = prompt
        .split_once("Гипотеза студента: ")
        .map_or("", |(_, s)| s);
    let hypothesis = hypothesis.to_lowercase();
    let expected = prompt
        .lines()
        .find_map(|line| line.strip_prefix("Учебные концепции: "))
        .unwrap_or("")
        .split(", ")
        .filter(|s| !s.trim().is_empty())
        .collect::<Vec<_>>();
    let aliases: &[(&str, &[&str])] = &[
        ("Бессознательное", &["бессознател", "unconscious", "бейсан"]),
        ("Id (Оно)", &["оно", "id", "ол"]),
        ("Ego (Я)", &["эго", "ego", "мен"]),
        (
            "Super-Ego (Сверх-Я)",
            &["сверх", "superego", "super-ego", "жоғарғы мен"],
        ),
        ("Вытеснение", &["вытеснен", "repression", "ығыстыр"]),
        (
            "Защитные механизмы",
            &["защит", "defence", "defense", "қорғаныс"],
        ),
        (
            "Бессознательный конфликт",
            &["конфликт", "conflict", "қақтығыс"],
        ),
        ("Сновидения", &["сновид", "dream", "түс"]),
        (
            "Свободные ассоциации",
            &["ассоциац", "association", "ассоциация"],
        ),
        (
            "Перенос (трансфер)",
            &["перенос", "трансфер", "transference", "тасымалда"],
        ),
        (
            "Психосексуальное развитие",
            &["психосексуал", "psychosexual", "психосексуалдық"],
        ),
        (
            "Психоаналитическая интерпретация",
            &["интерпретац", "interpretation", "түсіндір"],
        ),
    ];
    let (identified, missed): (Vec<_>, Vec<_>) = expected.into_iter().partition(|name| {
        let Some((_, terms)) = aliases.iter().find(|(key, _)| key == name) else {
            return hypothesis.contains(&name.to_lowercase());
        };
        terms.iter().any(|term| {
            if term.chars().count() <= 3 {
                hypothesis
                    .split(|ch: char| !ch.is_alphabetic())
                    .any(|word| word == *term)
            } else {
                hypothesis.contains(term)
            }
        })
    });
    let total = identified.len() + missed.len();
    let score = (100 * identified.len()).checked_div(total).unwrap_or(0) as i64;
    let (feedback, question) = if prompt.lines().any(|s| s == "Language: en") {
        (
            "Offline term coverage: the score counts mentions of the case's concepts. Meaning, negation and reasoning quality are not assessed. Use the expert system for a fact-based rule explanation.",
            "Which case observation supports your hypothesis, and which alternative would you check?",
        )
    } else if prompt.lines().any(|s| s == "Language: kk") {
        (
            "Офлайн терминдерді қамту: ұпай кейс ұғымдарының аталуын есептейді. Мағына, терістеу және пайымдау сапасы бағаланбайды. Фактілерге негізделген түсіндіру үшін сараптамалық жүйені қолданыңыз.",
            "Кейстегі қандай бақылау болжамыңызды қолдайды және қандай баламаны тексерер едіңіз?",
        )
    } else {
        (
            "Офлайн-проверка терминов: балл отражает упоминание концепций кейса. Смысл, отрицания и качество рассуждения не оцениваются. Разбор правил по фактам доступен в экспертной системе.",
            "Какое наблюдение из кейса поддерживает гипотезу и какую альтернативу вы проверите?",
        )
    };
    Evaluation {
        assessment_mode: "learning".into(),
        method: Some("terms-v1".into()),
        rubric: vec![],
        reasoning: None,
        teacher_review: None,
        identified_concepts: identified.into_iter().map(str::to_owned).collect(),
        missed_concepts: missed.into_iter().map(str::to_owned).collect(),
        supporting_evidence: vec![],
        feedback: feedback.into(),
        score,
        next_question: question.into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scores_depend_on_expected_terms_in_all_languages() {
        for text in [
            "Возможен перенос",
            "Possible transference",
            "Тасымалдау болуы мүмкін",
        ] {
            let value = evaluate(&format!(
                "Учебные концепции: Перенос (трансфер)\nГипотеза студента: {text}"
            ));
            assert_eq!(value.score, 100);
        }
        assert_eq!(
            evaluate("Учебные концепции: Перенос (трансфер)\nГипотеза студента: unrelated").score,
            0
        );
    }
}
