FROM rust:1.90-slim-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY prompts ./prompts
COPY migrations ./migrations
ENV CARGO_BUILD_JOBS=1
RUN cargo build --locked --release
FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/target/release/psychoanalysis-trainer-backend /app/trainer
ENV BIND_ADDRESS=0.0.0.0:8081 DATABASE_URL=sqlite:///app/data/backend.sqlite?mode=rwc
RUN mkdir -p /app/data
CMD ["/app/trainer"]
