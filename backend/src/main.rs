use std::{env, net::SocketAddr, sync::Arc};

use anyhow::Context;
use psychoanalysis_trainer_backend::{ai::provider_from_env, api, db};
use sqlx::sqlite::SqlitePoolOptions;
use tokio::net::TcpListener;
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::from_filename(".env.auth").ok();
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let database_url =
        env::var("DATABASE_URL").unwrap_or_else(|_| "sqlite://backend.sqlite?mode=rwc".into());
    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await
        .with_context(|| format!("Не удалось подключиться к SQLite: {database_url}"))?;
    db::migrate(&pool).await?;

    let provider: Arc<dyn psychoanalysis_trainer_backend::ai::AiProvider> = provider_from_env()?;
    let service_token = env::var("BACKEND_SERVICE_TOKEN")
        .context("Задайте BACKEND_SERVICE_TOKEN: общий серверный секрет Next.js и Rust")?;
    anyhow::ensure!(
        service_token.len() >= 32,
        "BACKEND_SERVICE_TOKEN должен содержать не менее 32 символов"
    );
    let app = api::router(pool, provider, service_token).layer(TraceLayer::new_for_http());
    let address: SocketAddr = env::var("BIND_ADDRESS")
        .unwrap_or_else(|_| "127.0.0.1:8081".into())
        .parse()
        .context("Некорректный BIND_ADDRESS")?;
    let listener = TcpListener::bind(address).await?;
    tracing::info!(%address, "Rust API запущен");
    axum::serve(listener, app).await?;
    Ok(())
}
