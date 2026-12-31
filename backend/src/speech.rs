//! Ответ пациента по предложениям: модель ещё пишет, а голос уже говорит.
use crate::patient_state::leaks;

/// Накапливает ответ модели и отдаёт законченные предложения, проверив их на утечку скрытого.
pub struct Speech<'a> {
    guarded: &'a [&'a str],
    /// Уже разобранное начало ответа модели; `said` короче, если приветствие выброшено.
    read: String,
    said: String,
    stopped: bool,
    may_greet: bool,
}

impl<'a> Speech<'a> {
    /// `may_greet` — это первая реплика: дальше здороваться поздно, и приветствия вырезаются.
    pub fn new(guarded: &'a [&'a str], may_greet: bool) -> Self {
        Self { guarded, read: String::new(), said: String::new(), stopped: false, may_greet }
    }

    /// Новые законченные предложения; `raw` — весь ответ модели, полученный к этому моменту.
    pub fn advance(&mut self, raw: &str) -> Vec<String> {
        match partial_reply(raw) {
            Some(text) => self.take(&text, false),
            None => Vec::new(),
        }
    }

    /// Итоговая реплика для базы и ещё не произнесённые предложения.
    pub fn finish(mut self, reply: &str, lang: &str) -> (String, Vec<String>) {
        let mut rest = self.take(reply, true);
        if self.said.is_empty() {
            let evasive = match lang {
                "en" => "I don't know... It's hard to put into words.",
                "kk" => "Білмеймін... Мұны сөзбен айту қиын.",
                _ => "Не знаю... Сложно объяснить.",
            };
            rest = vec![evasive.to_owned()];
            self.said = evasive.to_owned();
        }
        (self.said, rest)
    }

    fn take(&mut self, reply: &str, complete: bool) -> Vec<String> {
        let mut fresh = Vec::new();
        // Уже разобранное — всегда начало ответа; иначе модель начала заново, и продолжать нечего.
        let Some(mut rest) = reply.trim_start().strip_prefix(self.read.as_str()) else {
            return fresh;
        };
        while !self.stopped {
            let Some(end) = sentence_end(rest).or((complete && !rest.trim().is_empty()).then_some(rest.len())) else {
                break;
            };
            let mut sentence = rest[..end].trim().to_owned();
            if self.said.is_empty() && !self.may_greet {
                sentence = without_greeting(&sentence);
            }
            let candidate = format!("{} {sentence}", self.said).trim().to_owned();
            if leaks(&candidate, self.guarded) {
                self.stopped = true;
                break;
            }
            self.read.push_str(&rest[..end]);
            rest = &rest[end..];
            if !sentence.is_empty() {
                fresh.push(sentence);
                self.said = candidate;
            }
        }
        fresh
    }
}

/// Убирает приветствие в начале предложения: «Здравствуйте. », «Привет, я…».
fn without_greeting(sentence: &str) -> String {
    const GREETINGS: [&str; 10] = [
        "здравствуйте", "добрый день", "добрый вечер", "доброе утро", "привет",
        "hello", "hi", "good afternoon", "сәлеметсіз бе", "сәлем",
    ];
    let lower = sentence.to_lowercase();
    let Some(greeting) = GREETINGS.iter().find(|g| {
        lower.strip_prefix(**g).is_some_and(|rest| !rest.starts_with(char::is_alphabetic))
    }) else {
        return sentence.to_owned();
    };
    let rest: String = sentence.chars().skip(greeting.chars().count()).collect();
    let mut rest = rest.trim_start_matches(|c: char| !c.is_alphanumeric() && c != '«').chars();
    rest.next().map_or_else(String::new, |first| first.to_uppercase().chain(rest).collect())
}

/// Конец первого предложения: знак конца, за которым уже пришёл пробел.
fn sentence_end(text: &str) -> Option<usize> {
    let mut ended = false;
    for (i, c) in text.char_indices() {
        if ended && c.is_whitespace() {
            return Some(i);
        }
        ended = matches!(c, '.' | '!' | '?' | '…') || (ended && matches!(c, '»' | '"' | ')'));
    }
    None
}

/// Значение поля `reply` из ещё не законченного JSON.
fn partial_reply(raw: &str) -> Option<String> {
    let raw = raw.rsplit("</think>").next()?;
    let after_key = raw.split_once("\"reply\"")?.1.trim_start().strip_prefix(':')?;
    let value = after_key.trim_start().strip_prefix('"')?;
    let (mut end, mut escaped) = (value.len(), None);
    for (i, c) in value.char_indices() {
        match (escaped, c) {
            (Some(_), 'u') => {} // \uXXXX ждёт ещё четыре знака, см. ниже
            (Some(_), _) => escaped = None,
            (None, '\\') => escaped = Some(i),
            (None, '"') => {
                end = i;
                break;
            }
            _ => {}
        }
    }
    let mut value = &value[..end];
    // Последовательность вроде «\u04» могла прийти не целиком: отрезаем по последней косой черте.
    loop {
        match serde_json::from_str::<String>(&format!("\"{}\"", value.replace('\n', "\\n"))) {
            Ok(text) => return Some(text),
            Err(_) => value = &value[..value.rfind('\\')?],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sentences_are_spoken_before_the_answer_is_complete() {
        let full = r#"{"reply": "Мне тяжело... Я почти не сплю. Всё \"хорошо\"", "question_type": "open"}"#;
        let mut speech = Speech::new(&[], true);
        let mut said = Vec::new();
        let mut early = 0;
        for (i, _) in full.char_indices() {
            said.extend(speech.advance(&full[..i]));
            if i < full.find("Всё").unwrap() + 1 {
                early = said.len();
            }
        }
        assert_eq!(early, 2, "two sentences are ready while the third is being written");
        let (reply, rest) = speech.finish("Мне тяжело... Я почти не сплю. Всё \"хорошо\"", "ru");
        said.extend(rest);
        assert_eq!(said, ["Мне тяжело...", "Я почти не сплю.", "Всё \"хорошо\""]);
        assert_eq!(reply, "Мне тяжело... Я почти не сплю. Всё \"хорошо\"");
    }

    #[test]
    fn hidden_detail_is_never_spoken() {
        let guarded = ["злость на отца за переезд"];
        let mut speech = Speech::new(&guarded, true);
        let raw = r#"{"reply": "Мне трудно. Это злость на отца за переезд. Вот так. "#;
        assert_eq!(speech.advance(raw), ["Мне трудно."]);
        let (reply, rest) = speech.finish("Мне трудно. Это злость на отца за переезд. Вот так.", "ru");
        assert_eq!((reply.as_str(), rest.len()), ("Мне трудно.", 0));

        let (reply, rest) = Speech::new(&guarded, true).finish("Это злость на отца за переезд.", "ru");
        assert!(!reply.contains("отца") && rest.len() == 1, "an evasive line replaces a leak");
    }

    #[test]
    fn greetings_are_dropped_once_the_talk_is_going() {
        let mut speech = Speech::new(&[], false);
        let raw = r#"{"reply": "Здравствуйте. Да никак не сплю. "#;
        assert_eq!(speech.advance(raw), ["Да никак не сплю."]);
        let (reply, rest) = speech.finish("Здравствуйте. Да никак не сплю. Вчера в три встал.", "ru");
        assert_eq!((reply.as_str(), rest), ("Да никак не сплю. Вчера в три встал.", vec!["Вчера в три встал.".to_owned()]));
        assert_eq!(without_greeting("Привет, я опять не спал."), "Я опять не спал.");
        assert_eq!(without_greeting("Приветливо улыбнулся."), "Приветливо улыбнулся.");
        assert_eq!(without_greeting("Hi, it's me."), "It's me.");
        let (reply, _) = Speech::new(&[], true).finish("Здравствуйте. Можно войти?", "ru");
        assert_eq!(reply, "Здравствуйте. Можно войти?");
    }

    #[test]
    fn unfinished_escapes_and_plain_text_are_handled() {
        assert_eq!(partial_reply(r#"{"reply": "\u041d\u04"#).as_deref(), Some("Н"));
        assert_eq!(partial_reply(r#"{"reply": "Да\"#).as_deref(), Some("Да"));
        assert_eq!(partial_reply("Просто текст"), None);
        let (reply, rest) = Speech::new(&[], true).finish("Просто текст", "ru");
        assert_eq!((reply.as_str(), rest), ("Просто текст", vec!["Просто текст".to_owned()]));
    }
}
