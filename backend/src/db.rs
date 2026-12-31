use sqlx::{
    SqlitePool,
    migrate::{Migration, Migrator},
};

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

pub async fn migrate(pool: &SqlitePool) -> anyhow::Result<()> {
    accept_other_line_endings(pool).await?;
    MIGRATOR.run(pool).await?;
    Ok(())
}

/// Git на Windows меняет переносы строк (LF ↔ CRLF), и sqlx считает уже применённую миграцию
/// изменённой. Если отличаются только переносы, обновляем контрольную сумму в базе.
async fn accept_other_line_endings(pool: &SqlitePool) -> anyhow::Result<()> {
    let known: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='_sqlx_migrations'",
    )
    .fetch_one(pool)
    .await?;
    if known == 0 {
        return Ok(());
    }
    let applied: Vec<(i64, Vec<u8>)> =
        sqlx::query_as("SELECT version, checksum FROM _sqlx_migrations")
            .fetch_all(pool)
            .await?;
    for (version, checksum) in applied {
        let Some(migration) = MIGRATOR.iter().find(|m| m.version == version) else {
            continue;
        };
        if migration.checksum.as_ref() == checksum.as_slice() {
            continue;
        }
        let lf = migration.sql.replace("\r\n", "\n");
        let crlf = lf.replace('\n', "\r\n");
        let same_text = [lf, crlf].into_iter().any(|sql| {
            let variant = Migration::new(
                migration.version,
                migration.description.clone(),
                migration.migration_type,
                sql.into(),
                migration.no_tx,
            );
            variant.checksum.as_ref() == checksum.as_slice()
        });
        if same_text {
            sqlx::query("UPDATE _sqlx_migrations SET checksum=? WHERE version=?")
                .bind(migration.checksum.as_ref())
                .bind(version)
                .execute(pool)
                .await?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;

    async fn migrated_pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        migrate(&pool).await.unwrap();
        pool
    }

    async fn set_checksum(pool: &SqlitePool, sql: String) {
        let first = MIGRATOR.iter().next().unwrap();
        let other = Migration::new(
            first.version,
            first.description.clone(),
            first.migration_type,
            sql.into(),
            first.no_tx,
        );
        sqlx::query("UPDATE _sqlx_migrations SET checksum=? WHERE version=?")
            .bind(other.checksum.as_ref())
            .bind(first.version)
            .execute(pool)
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn line_endings_do_not_break_an_existing_database() {
        let pool = migrated_pool().await;
        let lf = MIGRATOR.iter().next().unwrap().sql.replace("\r\n", "\n");
        set_checksum(&pool, lf.replace('\n', "\r\n")).await;
        migrate(&pool).await.unwrap();
        set_checksum(&pool, lf).await;
        migrate(&pool).await.unwrap();
    }

    #[tokio::test]
    async fn a_really_changed_migration_is_still_rejected() {
        let pool = migrated_pool().await;
        set_checksum(&pool, "SELECT 1;".into()).await;
        assert!(migrate(&pool).await.is_err());
    }
}
