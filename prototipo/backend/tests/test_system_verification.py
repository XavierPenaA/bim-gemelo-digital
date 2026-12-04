"""
End-to-End Verification Suite for the UCuenca BIM + IoT Digital Twin (Spec v1.4.0).
Validates:
1. Database layer: SQLite WAL + FK PRAGMAs, composite indexes, PostgreSQL engine construction.
2. Canonical Ingestion: zero duplicate 'value' rows, zero metadata pollution, rule evaluation.
3. Incremental Data Lakehouse: year/month Bronze partitioning and watermark idempotency.
4. Predictive Engine: multi-domain physical isolation, UTC-5 local calendar, Open-Meteo past_days=14,
   .joblib artifact caching (no registry spam), ground-truth evaluation, contextual residual anomalies.
5. FastAPI routes via TestClient (/api/analytics/evaluations, /api/analytics/bi-query, /api/admin/sensors masking).
"""

import os
import sys
import tempfile
import shutil
from datetime import datetime, timedelta

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from sqlalchemy import text
import database
import db_models
import unified_ingestion
import data_lake_manager
import weather_service
import analytics_engine


def test_sqlite_pragmas_indexes_and_postgres_engine():
    # 1. Verify production WAL + FK PRAGMAs and composite indexes
    with database.engine.connect() as conn:
        jm = conn.execute(text("PRAGMA journal_mode")).scalar()
        fk = conn.execute(text("PRAGMA foreign_keys")).scalar()
        assert str(jm).lower() == "wal", f"Expected WAL mode, got {jm}"
        assert fk == 1, f"Expected foreign_keys=1, got {fk}"

        idx_rows = conn.execute(text("SELECT name FROM sqlite_master WHERE type='index'")).fetchall()
        idx_names = {r[0] for r in idx_rows}
        for req in ("ix_telemetry_sensor_metric_ts", "uq_telemetry_agg_bucket", "uq_forecast_sensor_metric_ts"):
            assert req in idx_names, f"Missing composite index {req}"

    # 2. Verify PostgreSQL engine construction does not crash with SQLite connect_args
    pg_eng = database.create_configured_engine("postgresql://bim_user:pass@localhost:5432/bim_iot")
    assert pg_eng.dialect.name == "postgresql"
    pg_eng.dispose()
    print("[PASS] test_sqlite_pragmas_indexes_and_postgres_engine")


def test_weather_service_historical_and_future_utc():
    hist_dt = database.utc_now_naive().replace(minute=0, second=0, microsecond=0) - timedelta(days=3)
    fut_dt = database.utc_now_naive().replace(minute=0, second=0, microsecond=0) + timedelta(hours=6)
    wf_hist = weather_service.get_weather_features_for_datetime(hist_dt)
    wf_fut = weather_service.get_weather_features_for_datetime(fut_dt)
    for wf in (wf_hist, wf_fut):
        assert "outdoor_temp" in wf and "solar_radiation" in wf
        assert -10.0 <= wf["outdoor_temp"] <= 45.0
        assert wf["solar_radiation"] >= 0.0

    # Verify sub-hour linear interpolation eliminates hourly step jumps
    wf_h0 = weather_service.get_weather_features_for_datetime(fut_dt)
    wf_h1 = weather_service.get_weather_features_for_datetime(fut_dt + timedelta(hours=1))
    wf_half = weather_service.get_weather_features_for_datetime(fut_dt + timedelta(minutes=30))
    lo = min(wf_h0["outdoor_temp"], wf_h1["outdoor_temp"]) - 0.05
    hi = max(wf_h0["outdoor_temp"], wf_h1["outdoor_temp"]) + 0.05
    assert lo <= wf_half["outdoor_temp"] <= hi, f"Interpolation out of bounds: {wf_h0}, {wf_half}, {wf_h1}"
    print("[PASS] test_weather_service_historical_and_future_utc")


def test_isolated_ingestion_lakehouse_ml_and_anomalies():
    tmp_dir = tempfile.mkdtemp(prefix="bim_test_")
    orig_engine = database.engine
    orig_session = database.SessionLocal
    orig_ui_session = unified_ingestion.SessionLocal
    orig_ae_session = analytics_engine.SessionLocal
    orig_artifacts = analytics_engine.ARTIFACTS_DIR
    orig_lake = (
        data_lake_manager.DATA_LAKE_ROOT,
        data_lake_manager.BRONZE_DIR,
        data_lake_manager.SILVER_DIR,
        data_lake_manager.GOLD_DIR,
        data_lake_manager.LAKE_META_FILE,
    )

    try:
        test_db_path = os.path.join(tmp_dir, "test_bim.db")
        test_eng = database.create_configured_engine(f"sqlite:///{test_db_path}")
        TestSession = database.sessionmaker(autocommit=False, autoflush=False, bind=test_eng)
        db_models.Base.metadata.create_all(bind=test_eng)
        database.ensure_schema_and_indexes(test_eng)

        database.engine = test_eng
        database.SessionLocal = TestSession
        unified_ingestion.SessionLocal = TestSession
        analytics_engine.SessionLocal = TestSession
        analytics_engine.ARTIFACTS_DIR = os.path.join(tmp_dir, "ml_artifacts")
        os.makedirs(analytics_engine.ARTIFACTS_DIR, exist_ok=True)

        dl_root = os.path.join(tmp_dir, "data_lake")
        data_lake_manager.DATA_LAKE_ROOT = dl_root
        data_lake_manager.BRONZE_DIR = os.path.join(dl_root, "bronze")
        data_lake_manager.SILVER_DIR = os.path.join(dl_root, "silver")
        data_lake_manager.GOLD_DIR = os.path.join(dl_root, "gold")
        data_lake_manager.LAKE_META_FILE = os.path.join(dl_root, "_metadata.json")

        # Seed sensor + 72 fifteen-minute contiguous buckets (18 hours) for XGBoost (>=64) + past forecast evaluation
        base_dt = database.utc_now_naive().replace(minute=0, second=0, microsecond=0) - timedelta(hours=19)
        with TestSession() as db:
            db.add(db_models.Sensor(
                sensor_code="TEST-THERM",
                type="Clima",
                description="Test Thermal",
                unit="°C",
                json_path="temperature",
            ))
            db.add(db_models.Sensor(
                sensor_code="TEST-SOLAR",
                type="Solar",
                description="Test Solar",
                unit="W",
                json_path="total_power_w",
            ))
            db.commit()

        # Test canonical ingestion deduplication & metadata exclusion
        unified_ingestion._last_recorded_stamps.clear()
        res_ing = unified_ingestion.process_incoming_telemetry(
            sensor_identifier="TEST-THERM",
            raw_payload={
                "device_id": "TEST-THERM",
                "type": "Clima",
                "unit": "°C",
                "value": 22.5,
                "temperature": 22.5,
                "humidity": 54.0,
                "room_empty": False,
                "light_1_status": True,
                "timestamp": (base_dt + timedelta(hours=19)).isoformat(),
            },
            protocol="REST_PUSH",
        )
        assert res_ing["status"] == "success"
        assert res_ing["stored_metrics_count"] == 2, f"Expected only temperature & humidity, got {res_ing}"

        with TestSession() as db:
            keys = {r[0] for r in db.query(db_models.TelemetryRecord.metric_key).filter_by(sensor_code="TEST-THERM").all()}
            assert keys == {"temperature", "humidity"}, f"Unexpected keys persisted: {keys}"

            recs = []
            for i in range(72):
                ts_i = base_dt + timedelta(minutes=15 * i)
                recs.append(db_models.TelemetryRecord(
                    sensor_code="TEST-THERM", metric_key="temperature", value=20.0 + 0.05 * i, unit="°C", timestamp=ts_i
                ))
                recs.append(db_models.TelemetryRecord(
                    sensor_code="TEST-SOLAR", metric_key="total_power_w", value=15000.0 + 100.0 * i, unit="W", timestamp=ts_i
                ))
            db.bulk_save_objects(recs)

            # Seed an expired past forecast to test Ground-Truth MLForecastEvaluation
            past_fc_ts = base_dt + timedelta(minutes=15 * 40)
            db.add(db_models.TelemetryForecast(
                sensor_code="TEST-THERM",
                metric_key="temperature",
                forecast_timestamp=past_fc_ts,
                predicted_value=21.8,
                confidence_lower=20.8,
                confidence_upper=22.8,
                model_name="XGBOOST_WEATHER_AWARE_SOTA",
            ))
            db.commit()

            # Incremental Bronze sync
            sync1 = data_lake_manager.run_full_lake_sync(db)
            assert sync1["bronze_sync"]["total_records"] > 0
            sync2 = data_lake_manager.run_full_lake_sync(db)
            assert sync2["bronze_sync"]["total_records"] == 0, "Second incremental sync should export 0 old records"
            bronze_files = sync1["layers"]["bronze"]["files"]
            assert any("year=" in f and "month=" in f for f in bronze_files), f"Expected year/month partitioning: {bronze_files}"

        # Materialize Silver Parquet aggregates BEFORE pruning SQLite so old buckets survive ONLY in Parquet Silver
        with TestSession() as db:
            analytics_engine.backfill_all_telemetry_aggregates(db, cadence="15min")
            silver_sync = data_lake_manager.run_full_lake_sync(db)
            assert silver_sync["silver_15m_sync"]["total_buckets"] >= 72

        # Forecast XGBoost + caching + Hybrid Silver Parquet + Concept Drift + MLOps cycle check
        # Purge older SQL TelemetryAggregate & TelemetryRecord buckets so old history ONLY lives in Silver Parquet!
        cutoff_hot_dt = base_dt + timedelta(minutes=15 * 60)
        with TestSession() as db:
            db.query(db_models.TelemetryAggregate).filter(
                db_models.TelemetryAggregate.sensor_code == "TEST-THERM",
                db_models.TelemetryAggregate.metric_key == "temperature",
                db_models.TelemetryAggregate.bucket_start < cutoff_hot_dt,
            ).delete(synchronize_session=False)
            db.query(db_models.TelemetryRecord).filter(
                db_models.TelemetryRecord.sensor_code == "TEST-THERM",
                db_models.TelemetryRecord.metric_key == "temperature",
                db_models.TelemetryRecord.timestamp < cutoff_hot_dt,
            ).delete(synchronize_session=False)
            db.commit()

            hybrid_df = analytics_engine.sync_and_get_resampled_series(
                db, "TEST-THERM", "temperature", cadence="15min", lookback_days=90, hydrate_from_lake=True
            )
            assert hybrid_df.attrs["data_lineage"]["source"] == "LAKEHOUSE_SILVER+HOT_SQL", hybrid_df.attrs
            assert len(hybrid_df) >= 72, f"Expected >=72 merged Silver+Hot buckets, got {len(hybrid_df)}"

        fc1 = analytics_engine.generate_sensor_forecast("TEST-THERM", "temperature", horizon_hours=6, force_retrain=True)
        assert fc1["model_used"] == "XGBOOST_WEATHER_AWARE_SOTA"
        assert fc1["data_lineage"]["source"] == "LAKEHOUSE_SILVER+HOT_SQL"
        assert fc1["retrain_reason"] == "FORCED"
        assert fc1["evaluation_summary"]["evaluated_count"] >= 1, "Expected ground-truth evaluation to run"

        fc2 = analytics_engine.generate_sensor_forecast("TEST-THERM", "temperature", horizon_hours=6, force_retrain=False)
        assert fc2["model_used"] == "XGBOOST_WEATHER_AWARE_SOTA"
        assert fc2["retrain_reason"] == "CACHE_HIT"

        with TestSession() as db:
            active_cnt = db.query(db_models.MLModelRegistry).filter_by(
                sensor_code="TEST-THERM", metric_key="temperature", status="ACTIVE"
            ).count()
            assert active_cnt == 1, f"Expected 1 ACTIVE model due to artifact cache, got {active_cnt}"

            # Inject high-error post-training evaluations to trigger Concept Drift retraining before TTL expires
            future_eval_ts = database.utc_now_naive() + timedelta(seconds=2)
            drift_evals = [
                db_models.MLForecastEvaluation(
                    sensor_code="TEST-THERM",
                    metric_key="temperature",
                    target_timestamp=base_dt + timedelta(minutes=15 * (50 + k)),
                    predicted_value=20.0,
                    actual_value=26.5,
                    error_abs=6.5,
                    error_sq=42.25,
                    evaluated_at=future_eval_ts,
                )
                for k in range(5)
            ]
            db.bulk_save_objects(drift_evals)
            db.commit()

        fc_drift = analytics_engine.generate_sensor_forecast("TEST-THERM", "temperature", horizon_hours=6, force_retrain=False)
        assert fc_drift["retrain_reason"] == "CONCEPT_DRIFT", f"Expected CONCEPT_DRIFT retrain, got {fc_drift['retrain_reason']}"

        with TestSession() as db:
            cycle_res = analytics_engine.run_mlops_maintenance_cycle(db_session=db, cadence="15min")
            assert cycle_res["status"] == "success"
            assert cycle_res["pairs_evaluated"] >= 2

        # Solar domain check (must stay in thousands of Watts, never pulled to ~20C)
        fc_solar = analytics_engine.generate_sensor_forecast("TEST-SOLAR", "total_power_w", horizon_hours=6, force_retrain=True)
        assert fc_solar["domain_type"] == "ENERGY_SOLAR"
        assert fc_solar["forecast_points"][0]["predicted"] > 5000.0

        # Contextual Residual Anomaly injection check (latest bucket in timeline)
        with TestSession() as db:
            db.add(db_models.TelemetryRecord(
                sensor_code="TEST-THERM",
                metric_key="temperature",
                value=38.0,  # sharp sudden contextual spike
                unit="°C",
                timestamp=base_dt + timedelta(hours=19, minutes=15),
            ))
            db.commit()

        anom_res = analytics_engine.detect_sensor_preventive_anomalies("TEST-THERM", "temperature")
        anom_types = {a["type"] for a in anom_res.get("anomalies_detected", [])}
        assert "RESIDUAL_ANOMALY" in anom_types, f"Expected RESIDUAL_ANOMALY detected, got {anom_types}"
        print("[PASS] test_isolated_ingestion_lakehouse_ml_and_anomalies")
    finally:
        database.engine = orig_engine
        database.SessionLocal = orig_session
        unified_ingestion.SessionLocal = orig_ui_session
        analytics_engine.SessionLocal = orig_ae_session
        analytics_engine.ARTIFACTS_DIR = orig_artifacts
        (
            data_lake_manager.DATA_LAKE_ROOT,
            data_lake_manager.BRONZE_DIR,
            data_lake_manager.SILVER_DIR,
            data_lake_manager.GOLD_DIR,
            data_lake_manager.LAKE_META_FILE,
        ) = orig_lake
        test_eng.dispose()
        shutil.rmtree(tmp_dir, ignore_errors=True)


def test_fastapi_endpoints():
    from fastapi.testclient import TestClient
    import main

    client = TestClient(main.app)
    r_health = client.get("/")
    assert r_health.status_code == 200

    r_sensors = client.get("/api/admin/sensors")
    assert r_sensors.status_code == 200
    for s in r_sensors.json():
        assert s.get("password") is None, "Password must be masked in API response"

    r_analytics_s = client.get("/api/analytics/sensors")
    assert r_analytics_s.status_code == 200
    a_list = r_analytics_s.json()
    dht = next((x for x in a_list if x["sensor_code"] == "DHT11-AULA"), None)
    assert dht is not None and "metrics_detail" in dht
    assert not dht["metrics"][0].endswith("_status"), f"Continuous metrics should lead: {dht['metrics']}"

    r_hist_hum = client.get("/api/analytics/history/DHT11-AULA?metric_key=humidity&time_range=30d&resample=15m")
    assert r_hist_hum.status_code == 200
    assert r_hist_hum.json()["unit"] == "%", f"Expected '%' unit for humidity, got {r_hist_hum.json()['unit']}"

    r_bi = client.post("/api/analytics/bi-query", json={
        "sensor_codes": ["DHT11-AULA"],
        "metric_keys": ["temperature", "humidity"],
        "time_range": "30d",
        "aggregation": "15m",
    })
    assert r_bi.status_code == 200
    bi_json = r_bi.json()
    assert "DHT11-AULA · temperature" in bi_json["series"]
    assert "DHT11-AULA · humidity" in bi_json["series"]

    r_eval = client.get("/api/analytics/evaluations")
    assert r_eval.status_code == 200
    assert "summary" in r_eval.json()

    r_mlops = client.get("/api/analytics/mlops-status")
    assert r_mlops.status_code == 200
    mlops_json = r_mlops.json()
    assert mlops_json["policy"]["lakehouse_hybrid_enabled"] is True
    assert mlops_json["policy"]["concept_drift_rmse_ratio"] == 1.6
    assert mlops_json["policy"]["cache_ttl_seconds"] == 86400
    print("[PASS] test_fastapi_endpoints")


def test_historical_batch_1week_csv_and_forecast():
    """
    Verifica carga histórica offline de 1 semana (672 cubos a 15 min) vía /api/telemetry/import-file,
    idempotencia ante duplicados, indexación Lakehouse Bronce/Plata y entrenamiento XGBoost + Conformal 95%.
    """
    import glob
    import math
    from datetime import datetime, timedelta, timezone
    from fastapi.testclient import TestClient
    import analytics_engine
    import data_lake_manager
    import database
    import db_models
    import main

    sensor_code = "TEST-BATCH-1W"
    client = TestClient(main.app)

    # Construir CSV realista de 7 días (672 pasos cada 15 min)
    end_dt = datetime.now(timezone.utc).replace(tzinfo=None, minute=0, second=0, microsecond=0) - timedelta(hours=1)
    start_dt = end_dt - timedelta(days=7) + timedelta(minutes=15)
    csv_lines = ["timestamp,temperature,humidity"]
    for i in range(672):
        ts = start_dt + timedelta(minutes=15 * i)
        phase = ((ts.hour + ts.minute / 60.0 - 9.0) / 24.0) * 2.0 * math.pi
        temp = 19.5 + 3.2 * math.sin(phase) + 0.1 * ((i % 5) - 2)
        hum = 58.0 - 7.5 * math.sin(phase)
        csv_lines.append(f"{ts.isoformat()}Z,{temp:.3f},{hum:.2f}")
    csv_bytes = "\n".join(csv_lines).encode("utf-8")

    try:
        r1 = client.post(
            f"/api/telemetry/import-file/{sensor_code}?auto_sync_lake=true",
            files={"file": ("semana_aula.csv", csv_bytes, "text/csv")},
        )
        assert r1.status_code == 200, f"Batch upload failed: {r1.text}"
        d1 = r1.json()
        assert d1["records_inserted"] == 1344, f"Expected 1344 inserted, got {d1}"
        assert d1["duplicates_skipped"] == 0
        assert d1["duration_days"] >= 6.9, f"Expected >= 6.9 days, got {d1['duration_days']}"
        assert d1["lake_synced"] is True
        assert set(d1["metrics_discovered"]) == {"temperature", "humidity"}

        # Idempotencia al re-subir el mismo CSV
        r2 = client.post(
            f"/api/telemetry/import-file/{sensor_code}?auto_sync_lake=true",
            files={"file": ("semana_aula.csv", csv_bytes, "text/csv")},
        )
        assert r2.status_code == 200, f"Second upload failed: {r2.text}"
        d2 = r2.json()
        assert d2["records_inserted"] == 0, f"Expected 0 new records on re-upload, got {d2}"
        assert d2["duplicates_skipped"] == 1344

        # Entrenamiento y pronóstico sobre la semana cargada (debe escalar a XGBoost SOTA)
        r_fc = client.post(
            "/api/analytics/forecast",
            json={
                "sensor_code": sensor_code,
                "metric_key": "temperature",
                "horizon_hours": 6,
                "cadence": "15min",
                "use_weather": True,
            },
        )
        assert r_fc.status_code == 200, f"Forecast on 1W batch failed: {r_fc.text}"
        fc = r_fc.json()
        assert fc["model_used"] == "XGBOOST_WEATHER_AWARE_SOTA", f"Expected XGBoost, got {fc['model_used']}"
        assert fc["training_sample_count"] >= 600, f"Expected >=600 samples, got {fc['training_sample_count']}"
        assert len(fc["forecast_points"]) >= 24
        for pt in fc["forecast_points"]:
            assert pt["ci_lower"] <= pt["predicted"] <= pt["ci_upper"]
        assert fc["metrics"]["rmse"] is not None and math.isfinite(fc["metrics"]["rmse"])
        print("[PASS] test_historical_batch_1week_csv_and_forecast")
    finally:
        # Limpieza total para no contaminar la BD real ni el Data Lake productivo
        with database.SessionLocal() as db:
            db.query(db_models.TelemetryRecord).filter(db_models.TelemetryRecord.sensor_code == sensor_code).delete()
            db.query(db_models.TelemetryAggregate).filter(db_models.TelemetryAggregate.sensor_code == sensor_code).delete()
            db.query(db_models.TelemetryForecast).filter(db_models.TelemetryForecast.sensor_code == sensor_code).delete()
            db.query(db_models.MLForecastEvaluation).filter(db_models.MLForecastEvaluation.sensor_code == sensor_code).delete()
            db.query(db_models.MLModelRegistry).filter(db_models.MLModelRegistry.sensor_code == sensor_code).delete()
            db.query(db_models.PreventiveAnomaly).filter(db_models.PreventiveAnomaly.sensor_code == sensor_code).delete()
            db.query(db_models.Sensor).filter(db_models.Sensor.sensor_code == sensor_code).delete()
            db.commit()

        for layer_dir in (data_lake_manager.BRONZE_DIR, data_lake_manager.SILVER_DIR, data_lake_manager.GOLD_DIR):
            shutil.rmtree(os.path.join(layer_dir, f"sensor_code={sensor_code}"), ignore_errors=True)
        for art in glob.glob(os.path.join(analytics_engine.ARTIFACTS_DIR, f"{sensor_code}__*")):
            try:
                os.remove(art)
            except OSError:
                pass


if __name__ == "__main__":
    test_sqlite_pragmas_indexes_and_postgres_engine()
    test_weather_service_historical_and_future_utc()
    test_isolated_ingestion_lakehouse_ml_and_anomalies()
    test_fastapi_endpoints()
    test_historical_batch_1week_csv_and_forecast()
    print("\nALL SYSTEM VERIFICATION TESTS PASSED!")
