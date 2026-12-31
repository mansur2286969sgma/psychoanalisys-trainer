use axum::{Json, http::StatusCode, response::IntoResponse};
use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("{0}")]
    BadRequest(String),
    #[error("{0}")]
    TooManyRequests(String),
    #[error("Требуется роль {0}")]
    Forbidden(&'static str),
    #[error("Требуется авторизация")]
    Unauthorized,
    #[error("Кейс не найден")]
    NotFound,
    #[error("{0}")]
    Generation(#[source] anyhow::Error),
    #[error("{0}")]
    Internal(#[from] anyhow::Error),
    #[error("Внутренняя ошибка сервера. Попробуйте ещё раз.")]
    Database(#[from] sqlx::Error),
    #[error("Внутренняя ошибка сервера. Попробуйте ещё раз.")]
    Json(#[from] serde_json::Error),
}

#[derive(Serialize)]
struct ErrorBody {
    error: String,
}

impl AppError {
    /// Текст для пользователя. Подробности серверных ошибок (адреса, SQL) остаются в журнале.
    pub fn public_message(&self) -> String {
        match self {
            Self::Internal(error) | Self::Generation(error) => tracing::error!("{error:#}"),
            Self::Database(error) => tracing::error!(%error, "Ошибка базы данных"),
            Self::Json(error) => tracing::error!(%error, "Ошибка обработки JSON"),
            _ => {}
        }
        self.to_string()
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> axum::response::Response {
        let status = match &self {
            Self::BadRequest(_) => StatusCode::BAD_REQUEST,
            Self::TooManyRequests(_) => StatusCode::TOO_MANY_REQUESTS,
            Self::Forbidden(_) => StatusCode::FORBIDDEN,
            Self::Unauthorized => StatusCode::UNAUTHORIZED,
            Self::NotFound => StatusCode::NOT_FOUND,
            Self::Generation(_) => StatusCode::SERVICE_UNAVAILABLE,
            Self::Internal(_) | Self::Database(_) | Self::Json(_) => {
                StatusCode::INTERNAL_SERVER_ERROR
            }
        };
        (
            status,
            Json(ErrorBody {
                error: self.public_message(),
            }),
        )
            .into_response()
    }
}
