import os
from datetime import datetime, timezone
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SQLITE_PATH = os.path.join(BACKEND_DIR, "bim_iot.db")
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_SQLITE_PATH}")


def utc_now_naive() -> datetime:
    """Return current UTC timestamp as naive datetime for uniform SQLite/PostgreSQL persistence."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def create_configured_engine(db_url: str):
    """Build a dialect-aware SQLAlchemy engine supporting both WAL SQLite and pooled PostgreSQL."""
    if db_url.startswith("sqlite"):
        eng = create_engine(
            db_url,
            connect_args={"check_same_thread": False, "timeout": 30},
            pool_pre_ping=True,
        )

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragmas(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA busy_timeout=10000;")
            cursor.close()

        return eng

    return create_engine(
        db_url,
        pool_size=10,
        max_overflow=20,
        pool_pre_ping=True,
    )


engine = create_configured_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_schema_and_indexes(target_engine=None) -> None:
    """Idempotently migrate additive columns and composite time-series indexes."""
    eng = target_engine or engine
    inspector = inspect(eng)

    if inspector.has_table("ml_models_registry"):
        cols = {c["name"] for c in inspector.get_columns("ml_models_registry")}
        if "artifact_path" not in cols:
            with eng.begin() as conn:
                conn.execute(text("ALTER TABLE ml_models_registry ADD COLUMN artifact_path VARCHAR"))

    index_statements = [
        "CREATE INDEX IF NOT EXISTS ix_telemetry_sensor_metric_ts ON telemetry_records (sensor_code, metric_key, timestamp)",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_telemetry_agg_bucket ON telemetry_aggregates (sensor_code, metric_key, bucket_interval, bucket_start)",
        "CREATE INDEX IF NOT EXISTS ix_agg_lookup ON telemetry_aggregates (sensor_code, metric_key, bucket_interval, bucket_start)",
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_forecast_sensor_metric_ts ON telemetry_forecasts (sensor_code, metric_key, forecast_timestamp)",
        "CREATE INDEX IF NOT EXISTS ix_forecast_lookup ON telemetry_forecasts (sensor_code, metric_key, forecast_timestamp)",
    ]
    with eng.begin() as conn:
        for stmt in index_statements:
            conn.execute(text(stmt))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
