//! Лимит запросов к ИИ: не больше N запросов за окно на ключ (действие + пользователь).
//! Хранится в памяти процесса: для одного сервера этого достаточно.
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

#[derive(Default)]
pub struct RateLimiter {
    hits: Mutex<HashMap<String, Vec<Instant>>>,
}

impl RateLimiter {
    pub fn allow(&self, key: &str, limit: usize, window: Duration) -> bool {
        self.allow_at(key, limit, window, Instant::now())
    }

    fn allow_at(&self, key: &str, limit: usize, window: Duration, now: Instant) -> bool {
        let mut hits = self.hits.lock().unwrap_or_else(|e| e.into_inner());
        // Временные демо-аккаунты не должны копиться в памяти вечно.
        if hits.len() > 1000 {
            hits.retain(|_, times| times.last().is_some_and(|t| now.duration_since(*t) < window));
        }
        let recent = hits.entry(key.to_owned()).or_default();
        recent.retain(|t| now.duration_since(*t) < window);
        if recent.len() >= limit {
            return false;
        }
        recent.push(now);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_after_limit_and_recovers_after_window() {
        let limiter = RateLimiter::default();
        let window = Duration::from_secs(60);
        let start = Instant::now();
        assert!(limiter.allow_at("chat:a", 2, window, start));
        assert!(limiter.allow_at("chat:a", 2, window, start));
        assert!(!limiter.allow_at("chat:a", 2, window, start));
        assert!(limiter.allow_at("chat:b", 2, window, start), "keys are independent");
        assert!(limiter.allow_at("chat:a", 2, window, start + window));
    }
}
