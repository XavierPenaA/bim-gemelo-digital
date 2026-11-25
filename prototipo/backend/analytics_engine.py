"""
Motor Analítico Predictivo, Preventivo y Prescriptivo SOTA (Spec v1.6.0)
Gemelo Digital BIM + IoT - Universidad de Cuenca

Características científicas implementadas:
1. Pipeline Híbrido Lakehouse + OLTP (Capa Plata Apache Parquet + Delta SQL `telemetry_aggregates`).
2. Ingeniería de características dependiente del dominio físico:
   - THERMAL_COMFORT | ENERGY_SOLAR | OCCUPANCY_IAQ | GENERIC_MEP
   - Ventanas móviles escaladas a la cadencia real (3h = 12 pasos a 15min, 3 pasos a 1h)
   - Calendario lectivo local de la Universidad de Cuenca (UTC-5, 07:00-19:00)
   - Covariables meteorológicas reales históricas + futuras interpoladas (Open-Meteo `past_days=14`)
3. Caching de modelos en `.joblib` + MLOps Champion/Challenger (`ml_models_registry`) con doble
   velocidad: auditoría Lakehouse/Drift cada 60 min y reentrenamiento por TTL 24 h,
   crecimiento muestral >15% o Concept Drift (>1.6x RMSE).
4. Validación cruzada temporal (`TimeSeriesSplit` para XGBoost, `RidgeCV` para muestras limitadas)
   e intervalos de incertidumbre calibrados mediante Split/OOF Conformal Prediction al 95%.
5. Auditoría continua contra verdad-terreno (`ml_forecast_evaluations`) y ciclo MLOps automático.
6. Detección de anomalías contextuales por residuos del modelo (`RESIDUAL_ANOMALY`),
   picos Z-Score (`OUTLIER_SPIKE`), deriva OLS (`TREND_DRIFT`) y desgaste CBM (`WEAR_ACCUMULATED`).
"""

import math
import os
import time
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.linear_model import RidgeCV
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.model_selection import TimeSeriesSplit
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from database import SessionLocal, utc_now_naive
from db_models import (
    MLForecastEvaluation,
    MLModelRegistry,
    PreventiveAnomaly,
    RuleAutomation,
    Sensor,
    TelemetryAggregate,
    TelemetryForecast,
    TelemetryRecord,
)
from weather_service import DEFAULT_LONGITUDE, get_weather_features_for_datetime

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
ARTIFACTS_DIR = os.path.join(BACKEND_DIR, "ml_artifacts")
os.makedirs(ARTIFACTS_DIR, exist_ok=True)
MODEL_CACHE_TTL_SECONDS = int(os.getenv("MODEL_RETRAIN_TTL_SECONDS", "86400"))  # 24 horas (ciclo diurno completo)
MODEL_SCHEMA_VERSION = "1.6"
CONCEPT_DRIFT_RATIO = 1.6  # Reentrenamiento anticipado si RMSE en vivo > 1.6x RMSE de validación
CONCEPT_DRIFT_MIN_EVALS = 4

_mlops_state: Dict[str, Any] = {
    "scheduler_enabled": True,
    "scheduler_interval_seconds": int(os.getenv("MLOPS_SYNC_INTERVAL_SECONDS", "3600")),
    "cycles_completed": 0,
    "last_cycle_at": None,
    "last_cycle_duration_seconds": None,
    "last_bronze_new_rows": 0,
    "last_silver_buckets": 0,
    "last_pairs_evaluated": 0,
    "last_retrained_models": [],
    "drift_retrains_total": 0,
    "last_error": None,
}


def _is_boolean_metric_key(metric_key: str) -> bool:
    mk = (metric_key or "").lower()
    return mk.endswith("_status") or mk in ("main_state", "servo_open", "room_empty")


def get_sensor_profile(sensor: Optional[Sensor]) -> Dict[str, Any]:
    """Extrae el perfil analítico configurable del sensor con valores por defecto."""
    defaults = {
        "z_threshold": 3.0,
        "drift_window_hours": 48,
        "drift_tolerance_pct": 15.0,
        "cbm_limit_hours": None,
        "correlate_weather": None,
        "cadence": "15min",
        "dynamics": "CYCLIC_CONTINUOUS",
    }
    if not sensor or not sensor.metric_profile:
        return defaults
    prof = dict(sensor.metric_profile)
    for k, v in defaults.items():
        prof.setdefault(k, v)
    return prof


def infer_metric_domain(metric_key: str, sensor_type: str = "") -> str:
    """Clasifica la variable en uno de 4 dominios físicos para modelado y cotas."""
    mk = (metric_key or "").lower()
    st = (sensor_type or "").lower()

    if any(t in mk for t in ("temp", "hum", "rh", "dew", "heat_index")):
        return "THERMAL_COMFORT"
    if any(t in mk for t in ("power", "kw", "kwh", "energy", "volt", "curr", "amp", "watt", "solar", "irrad")):
        return "ENERGY_SOLAR"
    if any(t in mk for t in ("occ", "people", "person", "aforo", "co2", "voc", "pm2", "pm10", "lux", "light_level")):
        return "OCCUPANCY_IAQ"
    if any(t in st for t in ("solar", "eléctr", "electr", "red")):
        return "ENERGY_SOLAR"
    if any(t in st for t in ("ocup", "iaq", "ilumin")):
        return "OCCUPANCY_IAQ"
    if any(t in st for t in ("clima", "hvac")):
        return "THERMAL_COMFORT"
    return "GENERIC_MEP"


def clamp_to_physical_bounds(val: float, domain_type: str, metric_key: str) -> float:
    """Impone restricciones físicas básicas para evitar valores imposibles en inferencia."""
    mk = (metric_key or "").lower()
    if any(k in mk for k in ("hum", "rh", "soc", "battery", "open_pct")):
        return max(0.0, min(100.0, val))
    if "co2" in mk:
        return max(380.0, val)
    if domain_type in ("ENERGY_SOLAR", "OCCUPANCY_IAQ") or any(k in mk for k in ("occ", "people", "lux", "power", "watt", "kw", "vib")):
        return max(0.0, val)
    return val


def _artifact_filepath(sensor_code: str, metric_key: str, cadence: str) -> str:
    safe_s = "".join(c if c.isalnum() or c in "-_" else "_" for c in sensor_code)
    safe_m = "".join(c if c.isalnum() or c in "-_" else "_" for c in metric_key)
    return os.path.join(ARTIFACTS_DIR, f"{safe_s}__{safe_m}__{cadence}.joblib")


# =====================================================================
# 1. REMUESTREO TEMPORAL INCREMENTAL (Upsert sin caché congelada)
# =====================================================================

def _load_silver_lake_series(
    sensor_code: str,
    metric_key: str,
    cadence: str = "15min",
) -> pd.DataFrame:
    """Carga histórico curado desde la Capa Plata Apache Parquet si existe."""
    try:
        from data_lake_manager import load_from_lake
        silver_df = load_from_lake("SILVER", sensor_code, metric_key, cadence=cadence)
        if silver_df is None or silver_df.empty or "bucket_start" not in silver_df.columns:
            return pd.DataFrame(columns=["value", "min", "max", "std", "count"])

        cold_df = pd.DataFrame({
            "timestamp": pd.to_datetime(silver_df["bucket_start"]),
            "value": pd.to_numeric(silver_df["avg_value"], errors="coerce"),
            "min": pd.to_numeric(silver_df["min_value"], errors="coerce"),
            "max": pd.to_numeric(silver_df["max_value"], errors="coerce"),
            "std": pd.to_numeric(silver_df.get("std_value", 0.0), errors="coerce").fillna(0.0),
            "count": pd.to_numeric(silver_df.get("sample_count", 1), errors="coerce").fillna(1).astype(int),
        }).dropna(subset=["timestamp", "value"])
        cold_df.set_index("timestamp", inplace=True)
        cold_df.sort_index(inplace=True)
        cold_df = cold_df[~cold_df.index.duplicated(keep="last")]
        return cold_df
    except Exception as lake_err:
        print(f"[LAKEHOUSE LOADER] Nota leyendo Capa Plata ({sensor_code}/{metric_key}): {lake_err}")
        return pd.DataFrame(columns=["value", "min", "max", "std", "count"])


def sync_and_get_resampled_series(
    db,
    sensor_code: str,
    metric_key: str = "value",
    cadence: str = "15min",
    lookback_days: int = 90,
    hydrate_from_lake: bool = True,
) -> pd.DataFrame:
    """
    Obtiene una serie temporal híbrida en cuadrícula regular (15min o 1h):
    1. Sincroniza por upsert el delta reciente desde `telemetry_records` hacia `telemetry_aggregates`.
    2. Cuando `hydrate_from_lake=True`, fusiona el histórico profundo de Capa Plata Parquet
       con los cubos calientes de SQL (`keep='last'` prioriza lo más fresco), registrando el
       linaje en `df.attrs['data_lineage']`.
    """
    now = utc_now_naive()
    since_dt = now - timedelta(days=lookback_days)
    pandas_rule = "15min" if cadence in ("15min", "15m") else "1h"
    bucket_td = timedelta(minutes=15 if pandas_rule == "15min" else 60)

    # Último timestamp crudo registrado en OLTP
    latest_raw = (
        db.query(TelemetryRecord.timestamp)
        .filter(TelemetryRecord.sensor_code == sensor_code, TelemetryRecord.metric_key == metric_key)
        .order_by(TelemetryRecord.timestamp.desc())
        .first()
    )

    hot_df = pd.DataFrame(columns=["value", "min", "max", "std", "count"])
    if latest_raw:
        max_raw_ts = latest_raw[0]
        # Si todos los datos son más viejos que lookback_days, desplazar la ventana al final histórico real
        effective_since = since_dt
        if max_raw_ts < since_dt:
            effective_since = max_raw_ts - timedelta(days=lookback_days)

        existing_aggs = (
            db.query(TelemetryAggregate)
            .filter(
                TelemetryAggregate.sensor_code == sensor_code,
                TelemetryAggregate.metric_key == metric_key,
                TelemetryAggregate.bucket_interval == cadence,
                TelemetryAggregate.bucket_start >= effective_since,
            )
            .order_by(TelemetryAggregate.bucket_start.asc())
            .all()
        )

        # Si hay pocos cubos en la ventana solicitada, ampliar a 90 días
        if len(existing_aggs) < 30 and lookback_days < 90:
            extended_since = max_raw_ts - timedelta(days=90)
            extended_aggs = (
                db.query(TelemetryAggregate)
                .filter(
                    TelemetryAggregate.sensor_code == sensor_code,
                    TelemetryAggregate.metric_key == metric_key,
                    TelemetryAggregate.bucket_interval == cadence,
                    TelemetryAggregate.bucket_start >= extended_since,
                )
                .order_by(TelemetryAggregate.bucket_start.asc())
                .all()
            )
            if len(extended_aggs) > len(existing_aggs):
                existing_aggs = extended_aggs
                effective_since = extended_since

        # Si ya tenemos >= 6 cubos y ningún dato crudo es posterior al último cubo cerrado, retornar rápido
        needs_sync = True
        sync_from = effective_since
        if len(existing_aggs) >= 6:
            last_bucket = existing_aggs[-1].bucket_start
            if max_raw_ts < last_bucket + timedelta(seconds=5):
                cnt_in_last = (
                    db.query(TelemetryRecord.id)
                    .filter(
                        TelemetryRecord.sensor_code == sensor_code,
                        TelemetryRecord.metric_key == metric_key,
                        TelemetryRecord.timestamp >= last_bucket,
                    )
                    .count()
                )
                if cnt_in_last <= existing_aggs[-1].sample_count:
                    needs_sync = False
            if needs_sync:
                sync_from = last_bucket - bucket_td

        resampled_part = pd.DataFrame(columns=["value", "min", "max", "std", "count"])
        if needs_sync:
            raw_records = (
                db.query(TelemetryRecord.timestamp, TelemetryRecord.value)
                .filter(
                    TelemetryRecord.sensor_code == sensor_code,
                    TelemetryRecord.metric_key == metric_key,
                    TelemetryRecord.timestamp >= sync_from,
                )
                .order_by(TelemetryRecord.timestamp.asc())
                .all()
            )
            if not raw_records and not existing_aggs:
                raw_records = (
                    db.query(TelemetryRecord.timestamp, TelemetryRecord.value)
                    .filter(TelemetryRecord.sensor_code == sensor_code, TelemetryRecord.metric_key == metric_key)
                    .order_by(TelemetryRecord.timestamp.desc())
                    .limit(1000)
                    .all()
                )
                raw_records.reverse()

            if raw_records:
                raw_df = pd.DataFrame(raw_records, columns=["timestamp", "value"])
                raw_df["timestamp"] = pd.to_datetime(raw_df["timestamp"])
                raw_df["value"] = raw_df["value"].astype(float)
                raw_df.set_index("timestamp", inplace=True)
                raw_df.sort_index(inplace=True)

                resampled_part = (
                    raw_df["value"]
                    .resample(pandas_rule)
                    .agg(value="mean", min="min", max="max", std="std", count="count")
                    .dropna(subset=["value"])
                )
                resampled_part["std"] = resampled_part["std"].fillna(0.0)

                if len(resampled_part) > 0:
                    bucket_ts_list = [ts.to_pydatetime() for ts in resampled_part.index]
                    existing_map = {
                        a.bucket_start: a
                        for a in db.query(TelemetryAggregate)
                        .filter(
                            TelemetryAggregate.sensor_code == sensor_code,
                            TelemetryAggregate.metric_key == metric_key,
                            TelemetryAggregate.bucket_interval == cadence,
                            TelemetryAggregate.bucket_start.in_(bucket_ts_list),
                        )
                        .all()
                    }

                    to_insert = []
                    for ts, row in resampled_part.iterrows():
                        ts_dt = ts.to_pydatetime()
                        if ts_dt in existing_map:
                            obj = existing_map[ts_dt]
                            obj.avg_value = float(row["value"])
                            obj.min_value = float(row["min"])
                            obj.max_value = float(row["max"])
                            obj.std_value = float(row["std"])
                            obj.sample_count = int(row["count"])
                        else:
                            to_insert.append(
                                TelemetryAggregate(
                                    sensor_code=sensor_code,
                                    metric_key=metric_key,
                                    bucket_interval=cadence,
                                    bucket_start=ts_dt,
                                    avg_value=float(row["value"]),
                                    min_value=float(row["min"]),
                                    max_value=float(row["max"]),
                                    std_value=float(row["std"]),
                                    sample_count=int(row["count"]),
                                )
                            )
                    try:
                        if to_insert:
                            db.bulk_save_objects(to_insert)
                        db.commit()
                    except Exception as e:
                        db.rollback()
                        print(f"[ANALYTICS ENGINE] Nota upsert agregados: {e}")

                existing_aggs = (
                    db.query(TelemetryAggregate)
                    .filter(
                        TelemetryAggregate.sensor_code == sensor_code,
                        TelemetryAggregate.metric_key == metric_key,
                        TelemetryAggregate.bucket_interval == cadence,
                        TelemetryAggregate.bucket_start >= effective_since,
                    )
                    .order_by(TelemetryAggregate.bucket_start.asc())
                    .all()
                )

        if existing_aggs:
            hot_df = pd.DataFrame([{
                "timestamp": a.bucket_start,
                "value": float(a.avg_value),
                "min": float(a.min_value),
                "max": float(a.max_value),
                "std": float(a.std_value or 0.0),
                "count": int(a.sample_count),
            } for a in existing_aggs])
            hot_df["timestamp"] = pd.to_datetime(hot_df["timestamp"])
            hot_df.set_index("timestamp", inplace=True)
            hot_df.sort_index(inplace=True)
        elif len(resampled_part) > 0:
            hot_df = resampled_part

    cold_df = _load_silver_lake_series(sensor_code, metric_key, cadence=cadence) if hydrate_from_lake else pd.DataFrame(columns=["value", "min", "max", "std", "count"])
    silver_buckets = len(cold_df)
    hot_buckets = len(hot_df)

    if silver_buckets > 0 and hot_buckets > 0:
        merged = pd.concat([cold_df, hot_df])
        merged = merged[~merged.index.duplicated(keep="last")].sort_index()
        lineage_source = "LAKEHOUSE_SILVER+HOT_SQL"
    elif silver_buckets > 0:
        merged = cold_df
        lineage_source = "LAKEHOUSE_SILVER_ONLY"
    elif hot_buckets > 0:
        merged = hot_df
        lineage_source = "HOT_SQL_ONLY"
    else:
        merged = pd.DataFrame(columns=["value", "min", "max", "std", "count"])
        lineage_source = "EMPTY"

    if len(merged) > 0:
        silver_horizon_days = max(lookback_days, 180)
        cutoff = merged.index[-1] - timedelta(days=silver_horizon_days)
        merged = merged[merged.index >= cutoff]

    merged.attrs["data_lineage"] = {
        "source": lineage_source,
        "silver_buckets": int(silver_buckets),
        "hot_buckets": int(hot_buckets),
        "total_buckets": int(len(merged)),
    }
    return merged


# =====================================================================
# 2. INGENIERÍA DE CARACTERÍSTICAS FÍSICAS Y CALENDARIO LOCAL (UTC-5)
# =====================================================================

def _local_calendar_components(utc_dt_index: pd.DatetimeIndex, longitude: Optional[float] = None):
    lon = float(longitude) if longitude is not None else DEFAULT_LONGITUDE
    offset_h = round(lon / 15.0)
    local_idx = utc_dt_index + pd.Timedelta(hours=offset_h)
    hours = local_idx.hour + local_idx.minute / 60.0
    weekdays = local_idx.weekday
    return hours, weekdays, offset_h


def build_feature_matrix(
    df: pd.DataFrame,
    domain_type: str = "THERMAL_COMFORT",
    metric_key: str = "value",
    cadence: str = "15min",
    use_weather: bool = True,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> Tuple[pd.DataFrame, pd.Series, List[str]]:
    """
    Construye matriz X e y respetando continuidad temporal por segmentos (evita retardos
    artificiales entre saltos multi-día) y hora local (Cuenca UTC-5).
    """
    if len(df) < 4:
        return pd.DataFrame(), pd.Series(dtype=float), []

    step_minutes = 15 if cadence in ("15min", "15m") else 60
    steps_per_hour = 60 // step_minutes
    win_3h = 3 * steps_per_hour

    def _assemble_with_gap(max_gap: pd.Timedelta) -> Tuple[pd.DataFrame, List[str]]:
        data = df.copy()
        seg_id = (data.index.to_series().diff() > max_gap).fillna(False).cumsum()

        grp = data.groupby(seg_id)["value"]
        data["lag_1"] = grp.shift(1)
        data["lag_2"] = grp.shift(2)
        data["trend_diff"] = data["lag_1"] - data["lag_2"]
        data["rolling_mean_3h"] = grp.transform(lambda s: s.shift(1).rolling(window=win_3h, min_periods=1).mean())
        data["rolling_std_3h"] = grp.transform(lambda s: s.shift(1).rolling(window=win_3h, min_periods=1).std()).fillna(0.0)

        f_cols = ["lag_1", "lag_2", "trend_diff", "rolling_mean_3h", "rolling_std_3h"]

        if len(data) >= 36 and steps_per_hour > 1:
            data["lag_1h"] = grp.shift(steps_per_hour)
            if data["lag_1h"].notna().sum() >= 12:
                f_cols.append("lag_1h")
        return data, f_cols

    strict_gap = pd.Timedelta(minutes=step_minutes * 2.5)
    data, feature_cols = _assemble_with_gap(strict_gap)
    if data[feature_cols + ["value"]].dropna().shape[0] < 6:
        # En historiales fragmentados, permitir lags dentro de la misma sesión/día (<= 6h), nunca entre días distintos
        data, feature_cols = _assemble_with_gap(pd.Timedelta(hours=6))

    hours, weekdays, _offset_h = _local_calendar_components(data.index, longitude=longitude)
    unique_hours = len(np.unique(np.floor(hours).astype(int)))
    data["is_class_hours"] = ((hours >= 7.0) & (hours <= 19.0) & (weekdays < 5)).astype(float)
    feature_cols.append("is_class_hours")

    # Armónicos diurnos solo cuando hay cobertura horaria mínima (>= 6 horas distintas) para evitar ondas espurias
    if unique_hours >= 6:
        data["sin_hour"] = np.sin(2.0 * np.pi * hours / 24.0)
        data["cos_hour"] = np.cos(2.0 * np.pi * hours / 24.0)
        feature_cols.extend(["sin_hour", "cos_hour"])

    # Armónicos semanales solo cuando hay cobertura >= 7 días distintos (evita sobreajuste a días aislados)
    unique_days = len(np.unique(pd.DatetimeIndex(data.index).date))
    if unique_days >= 7:
        data["sin_dow"] = np.sin(2.0 * np.pi * weekdays / 7.0)
        data["cos_dow"] = np.cos(2.0 * np.pi * weekdays / 7.0)
        data["is_weekday"] = (weekdays < 5).astype(float)
        feature_cols.extend(["sin_dow", "cos_dow", "is_weekday"])

    mk_low = (metric_key or "").lower()
    if use_weather:
        weather_rows = [
            get_weather_features_for_datetime(ts.to_pydatetime(), latitude=latitude, longitude=longitude)
            for ts in data.index
        ]
        if domain_type == "THERMAL_COMFORT":
            data["outdoor_temp"] = [w["outdoor_temp"] for w in weather_rows]
            data["solar_radiation"] = [w["solar_radiation"] / 1000.0 for w in weather_rows]
            data["outdoor_humidity"] = [w["outdoor_humidity"] for w in weather_rows]
            feature_cols.extend(["outdoor_temp", "solar_radiation", "outdoor_humidity"])
            if "temp" in mk_low:
                data["thermal_jump"] = data["outdoor_temp"] - data["lag_1"]
                feature_cols.append("thermal_jump")
        elif domain_type == "ENERGY_SOLAR":
            data["solar_radiation"] = [w["solar_radiation"] / 1000.0 for w in weather_rows]
            data["cloud_cover"] = [w["cloud_cover"] / 100.0 for w in weather_rows]
            data["outdoor_temp"] = [w["outdoor_temp"] for w in weather_rows]
            feature_cols.extend(["solar_radiation", "cloud_cover", "outdoor_temp"])
        elif domain_type == "OCCUPANCY_IAQ":
            data["outdoor_temp"] = [w["outdoor_temp"] for w in weather_rows]
            data["precipitation_probability"] = [w["precipitation_probability"] / 100.0 for w in weather_rows]
            feature_cols.extend(["outdoor_temp", "precipitation_probability"])
        else:
            data["outdoor_temp"] = [w["outdoor_temp"] for w in weather_rows]
            data["solar_radiation"] = [w["solar_radiation"] / 1000.0 for w in weather_rows]
            feature_cols.extend(["outdoor_temp", "solar_radiation"])

    clean_data = data.dropna(subset=feature_cols + ["value"])
    return clean_data[feature_cols], clean_data["value"], feature_cols


def _build_step_feature_dict(
    future_dt: datetime,
    lag1: float,
    lag2: float,
    history_buffer: List[float],
    steps_per_hour: int,
    domain_type: str,
    metric_key: str,
    use_weather: bool,
    feature_names: List[str],
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> Dict[str, float]:
    lon = float(longitude) if longitude is not None else DEFAULT_LONGITUDE
    offset_h = round(lon / 15.0)
    local_dt = future_dt + timedelta(hours=offset_h)
    h_f = local_dt.hour + local_dt.minute / 60.0
    dow = local_dt.weekday()
    win_3h = 3 * steps_per_hour

    recent_win = history_buffer[-win_3h:] if history_buffer else [lag1]
    lag_1h_val = history_buffer[-steps_per_hour] if len(history_buffer) >= steps_per_hour else lag1

    feat = {
        "lag_1": lag1,
        "lag_2": lag2,
        "trend_diff": lag1 - lag2,
        "rolling_mean_3h": float(np.mean(recent_win)),
        "rolling_std_3h": float(np.std(recent_win)) if len(recent_win) >= 2 else 0.0,
        "lag_1h": lag_1h_val,
        "sin_hour": math.sin(2.0 * math.pi * h_f / 24.0),
        "cos_hour": math.cos(2.0 * math.pi * h_f / 24.0),
        "sin_dow": math.sin(2.0 * math.pi * dow / 7.0),
        "cos_dow": math.cos(2.0 * math.pi * dow / 7.0),
        "is_weekday": 1.0 if dow < 5 else 0.0,
        "is_class_hours": 1.0 if (7.0 <= h_f <= 19.0 and dow < 5) else 0.0,
    }

    if use_weather:
        wf = get_weather_features_for_datetime(future_dt, latitude=latitude, longitude=longitude)
        feat["outdoor_temp"] = wf["outdoor_temp"]
        feat["solar_radiation"] = wf["solar_radiation"] / 1000.0
        feat["outdoor_humidity"] = wf["outdoor_humidity"]
        feat["thermal_jump"] = wf["outdoor_temp"] - lag1
        feat["cloud_cover"] = wf["cloud_cover"] / 100.0
        feat["precipitation_probability"] = wf["precipitation_probability"] / 100.0

    return {k: float(feat.get(k, 0.0)) for k in feature_names}


# =====================================================================
# 3. ENTRENADOR CON CONFORMAL PREDICTION & CACHING DE ARTEFACTOS
# =====================================================================

def _compute_smape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    denom = np.abs(y_true) + np.abs(y_pred)
    mask = denom > 1e-6
    if not np.any(mask):
        return 0.0
    return float(200.0 * np.mean(np.abs(y_true[mask] - y_pred[mask]) / denom[mask]))


def _conformal_quantile(abs_residuals: List[float], alpha: float = 0.05) -> float:
    if not abs_residuals:
        return 0.5
    sorted_r = np.sort(np.asarray(abs_residuals, dtype=float))
    n = len(sorted_r)
    q_level = math.ceil((n + 1) * (1.0 - alpha)) / n
    q_level = min(1.0, max(0.0, q_level))
    idx = min(n - 1, max(0, int(math.ceil(q_level * n)) - 1))
    return float(sorted_r[idx])


def train_and_validate_forecaster(
    X: pd.DataFrame,
    y: pd.Series,
    feature_names: List[str],
) -> Tuple[Any, str, Dict[str, Any], float, float, Dict[str, float]]:
    """
    Entrena y valida un modelo predictivo devolviendo:
    (modelo, nombre_algoritmo, metricas, sigma_res, q_95_conformal, feature_importances)
    """
    n_samples = len(y)
    y_std_global = float(np.std(y)) if n_samples > 1 else 1.0
    min_floor = max(0.05, 0.02 * max(1.0, abs(float(np.mean(y))) if n_samples > 0 else 1.0))

    if n_samples >= 64:
        n_splits = min(4, max(2, n_samples // 16))
        tscv = TimeSeriesSplit(n_splits=n_splits)

        val_rmses, val_maes, val_smapes = [], [], []
        oof_true_all: List[float] = []
        oof_pred_all: List[float] = []
        oof_residuals: List[float] = []
        oof_abs_residuals: List[float] = []

        for train_idx, test_idx in tscv.split(X):
            X_tr, X_te = X.iloc[train_idx], X.iloc[test_idx]
            y_tr, y_te = y.iloc[train_idx], y.iloc[test_idx]

            fold_model = xgb.XGBRegressor(
                n_estimators=70,
                max_depth=3,
                learning_rate=0.05,
                min_child_weight=4,
                subsample=0.85,
                colsample_bytree=0.85,
                reg_alpha=0.2,
                reg_lambda=2.5,
                objective="reg:squarederror",
                random_state=42,
            )
            fold_model.fit(X_tr, y_tr)
            preds = fold_model.predict(X_te)

            val_rmses.append(float(root_mean_squared_error(y_te, preds)))
            val_maes.append(float(mean_absolute_error(y_te, preds)))
            val_smapes.append(_compute_smape(y_te.to_numpy(), preds))
            y_te_arr = y_te.to_numpy()
            oof_true_all.extend(y_te_arr.tolist())
            oof_pred_all.extend(preds.tolist())
            res = y_te_arr - preds
            oof_residuals.extend(res.tolist())
            oof_abs_residuals.extend(np.abs(res).tolist())

        final_model = xgb.XGBRegressor(
            n_estimators=70,
            max_depth=3,
            learning_rate=0.05,
            min_child_weight=4,
            subsample=0.85,
            colsample_bytree=0.85,
            reg_alpha=0.2,
            reg_lambda=2.5,
            objective="reg:squarederror",
            random_state=42,
        )
        final_model.fit(X, y)

        raw_imp = getattr(final_model, "feature_importances_", None)
        feat_imp = {}
        if raw_imp is not None and np.sum(raw_imp) > 0:
            norm_imp = raw_imp / np.sum(raw_imp)
            feat_imp = {
                fn: round(float(val), 4)
                for fn, val in sorted(zip(feature_names, norm_imp), key=lambda p: p[1], reverse=True)
            }

        sigma_res = max(min_floor, float(np.std(oof_residuals)) if oof_residuals else y_std_global * 0.25)
        q_95 = max(min_floor * 1.96, _conformal_quantile(oof_abs_residuals, alpha=0.05))
        r2_pooled: Optional[float] = None
        if len(oof_true_all) >= 10 and np.std(oof_true_all) >= 0.15:
            raw_r2 = float(r2_score(oof_true_all, oof_pred_all))
            if raw_r2 >= 0.0:
                r2_pooled = round(min(1.0, raw_r2), 3)

        metrics = {
            "rmse": round(float(np.mean(val_rmses)), 3),
            "mae": round(float(np.mean(val_maes)), 3),
            "r2": r2_pooled,
            "smape_pct": round(float(np.mean(val_smapes)), 2),
            "conformal_q95": round(q_95, 3),
            "cv_folds": n_splits,
            "training_samples": n_samples,
        }
        return final_model, "XGBOOST_WEATHER_AWARE_SOTA", metrics, sigma_res, q_95, feat_imp

    elif n_samples >= 6:
        pipe = Pipeline([
            ("scaler", StandardScaler()),
            ("ridge", RidgeCV(alphas=(0.5, 2.0, 5.0, 15.0, 40.0))),
        ])
        # Walk-forward OOF para medir generalización real sin inflar residuos ni R²
        oof_true, oof_pred, oof_res, oof_abs = [], [], [], []
        start_idx = min(n_samples - 2, max(4, n_samples // 2))
        for idx in range(start_idx, n_samples):
            pipe.fit(X.iloc[:idx], y.iloc[:idx])
            p_i = float(pipe.predict(X.iloc[idx : idx + 1])[0])
            y_i = float(y.iloc[idx])
            r_i = y_i - p_i
            oof_true.append(y_i)
            oof_pred.append(p_i)
            oof_res.append(r_i)
            oof_abs.append(abs(r_i))

        pipe.fit(X, y)
        preds = pipe.predict(X)
        if not oof_res:
            oof_true = y.to_numpy().tolist()
            oof_pred = preds.tolist()
            oof_res = (y.to_numpy() - preds).tolist()
            oof_abs = np.abs(oof_res).tolist()

        coefs = np.abs(pipe.named_steps["ridge"].coef_)
        total_c = float(np.sum(coefs))
        feat_imp = {}
        if total_c > 0:
            feat_imp = {
                fn: round(float(val / total_c), 4)
                for fn, val in sorted(zip(feature_names, coefs), key=lambda p: p[1], reverse=True)
            }

        sigma_res = max(min_floor, float(np.std(oof_res)))
        q_95 = max(min_floor * 1.96, _conformal_quantile(oof_abs, alpha=0.05))
        r2_val: Optional[float] = None
        if len(oof_true) >= 8 and np.std(oof_true) >= 0.15:
            raw_r2 = float(r2_score(oof_true, oof_pred))
            if raw_r2 >= 0.0:
                r2_val = round(min(1.0, raw_r2), 3)

        metrics = {
            "rmse": round(float(root_mean_squared_error(oof_true, oof_pred)), 3),
            "mae": round(float(mean_absolute_error(oof_true, oof_pred)), 3),
            "r2": r2_val,
            "smape_pct": round(_compute_smape(np.asarray(oof_true), np.asarray(oof_pred)), 2),
            "conformal_q95": round(q_95, 3),
            "alpha_selected": float(pipe.named_steps["ridge"].alpha_),
            "cv_folds": 1,
            "training_samples": n_samples,
        }
        return pipe, "RIDGE_CV_REGULARIZED", metrics, sigma_res, q_95, feat_imp

    metrics = {
        "rmse": 0.5,
        "mae": 0.4,
        "r2": None,
        "conformal_q95": 0.98,
        "cv_folds": 0,
        "training_samples": n_samples,
    }
    return None, "COLD_START_SEASONAL_NAIVE", metrics, max(0.25, min_floor), max(0.5, min_floor * 1.96), {}


def _detect_concept_drift(
    db,
    sensor_code: str,
    metric_key: str,
    reg: MLModelRegistry,
) -> Dict[str, Any]:
    """
    Evalúa degradación real en producción (*Concept Drift*) comparando el RMSE de las
    evaluaciones ground-truth posteriores al entrenamiento contra el RMSE de validación.
    """
    q = db.query(MLForecastEvaluation).filter(
        MLForecastEvaluation.sensor_code == sensor_code,
        MLForecastEvaluation.metric_key == metric_key,
    )
    if reg.trained_at is not None:
        q = q.filter(MLForecastEvaluation.evaluated_at >= reg.trained_at)

    recent = q.order_by(MLForecastEvaluation.evaluated_at.desc()).limit(24).all()
    if len(recent) < CONCEPT_DRIFT_MIN_EVALS:
        return {"drift_detected": False, "eval_count": len(recent)}

    live_rmse = math.sqrt(sum(e.error_sq for e in recent) / len(recent))
    baseline_rmse = max(0.25, float((reg.metrics or {}).get("rmse") or 0.5))
    drift_ratio = live_rmse / baseline_rmse
    return {
        "drift_detected": drift_ratio > CONCEPT_DRIFT_RATIO,
        "eval_count": len(recent),
        "live_rmse": round(live_rmse, 3),
        "baseline_rmse": round(baseline_rmse, 3),
        "drift_ratio": round(drift_ratio, 2),
    }


def get_or_train_forecaster(
    db,
    sensor_code: str,
    metric_key: str,
    cadence: str,
    resampled_df: pd.DataFrame,
    X: pd.DataFrame,
    y: pd.Series,
    feature_names: List[str],
    domain_type: str,
    use_weather: bool,
    force_retrain: bool = False,
    data_lineage: Optional[Dict[str, Any]] = None,
) -> Tuple[Any, str, Dict[str, Any], float, float, Dict[str, float], List[str], str]:
    """
    Recupera un artefacto .joblib vigente (TTL 24h, crecimiento muestral <=15% y sin
    Concept Drift) o entrena uno nuevo archivando el campeón anterior en `ml_models_registry`.
    """
    now = utc_now_naive()
    n_samples = len(y)
    retrain_reason = "FORCED" if force_retrain else "INITIAL_TRAIN"

    if not force_retrain:
        active_regs = (
            db.query(MLModelRegistry)
            .filter(
                MLModelRegistry.sensor_code == sensor_code,
                MLModelRegistry.metric_key == metric_key,
                MLModelRegistry.status == "ACTIVE",
            )
            .order_by(MLModelRegistry.trained_at.desc())
            .all()
        )
        for reg in active_regs:
            hp = reg.hyperparameters or {}
            if (
                hp.get("cadence") != cadence
                or bool(hp.get("use_weather")) != bool(use_weather)
                or hp.get("schema_version") != MODEL_SCHEMA_VERSION
            ):
                retrain_reason = "SCHEMA_OR_CONFIG_CHANGE"
                continue

            drift_info = _detect_concept_drift(db, sensor_code, metric_key, reg)
            if drift_info.get("drift_detected"):
                retrain_reason = "CONCEPT_DRIFT"
                _mlops_state["drift_retrains_total"] = int(_mlops_state.get("drift_retrains_total", 0)) + 1
                break

            age_sec = (now - reg.trained_at).total_seconds() if reg.trained_at else MODEL_CACHE_TTL_SECONDS + 1
            prev_n = reg.sample_count or 0
            growth_ok = (prev_n == 0 and n_samples < 6) or (prev_n > 0 and n_samples <= prev_n * 1.15)
            art_path = reg.artifact_path

            if not growth_ok:
                retrain_reason = "DATA_GROWTH_15PCT"
                break
            if age_sec >= MODEL_CACHE_TTL_SECONDS:
                retrain_reason = "TTL_EXPIRED"
                break

            if art_path and os.path.exists(art_path):
                try:
                    bundle = joblib.load(art_path)
                    if bundle.get("schema_version") != MODEL_SCHEMA_VERSION:
                        retrain_reason = "SCHEMA_OR_CONFIG_CHANGE"
                        continue
                    return (
                        bundle["model"],
                        bundle["model_type"],
                        bundle["metrics"],
                        bundle["sigma_res"],
                        bundle["q_95"],
                        bundle.get("feature_importances", {}),
                        bundle.get("feature_names", feature_names),
                        "CACHE_HIT",
                    )
                except Exception as load_err:
                    print(f"[MLOPS] Error cargando artefacto {art_path}: {load_err}")
                    retrain_reason = "ARTIFACT_CORRUPT"

    model, model_type, metrics, sigma_res, q_95, feat_imp = train_and_validate_forecaster(X, y, feature_names)
    art_path = _artifact_filepath(sensor_code, metric_key, cadence)

    if model is not None:
        try:
            joblib.dump(
                {
                    "schema_version": MODEL_SCHEMA_VERSION,
                    "model": model,
                    "model_type": model_type,
                    "metrics": metrics,
                    "sigma_res": sigma_res,
                    "q_95": q_95,
                    "feature_importances": feat_imp,
                    "feature_names": feature_names,
                    "domain_type": domain_type,
                    "retrain_reason": retrain_reason,
                },
                art_path,
            )
        except Exception as save_err:
            print(f"[MLOPS] No se pudo guardar artefacto .joblib: {save_err}")
            art_path = None
    else:
        art_path = None

    try:
        # Archivar únicamente modelos activos previos del mismo sensor/métrica/cadencia
        prev_actives = (
            db.query(MLModelRegistry)
            .filter(
                MLModelRegistry.sensor_code == sensor_code,
                MLModelRegistry.metric_key == metric_key,
                MLModelRegistry.status == "ACTIVE",
            )
            .all()
        )
        for pa in prev_actives:
            if (pa.hyperparameters or {}).get("cadence") == cadence:
                pa.status = "ARCHIVED"

        model_reg = MLModelRegistry(
            model_name=f"{sensor_code}_{metric_key}_{model_type}",
            sensor_code=sensor_code,
            metric_key=metric_key,
            algorithm=model_type,
            hyperparameters={
                "cadence": cadence,
                "use_weather": use_weather,
                "domain": domain_type,
                "schema_version": MODEL_SCHEMA_VERSION,
                "retrain_reason": retrain_reason,
                "data_source": (data_lineage or {}).get("source", "HOT_SQL_ONLY"),
            },
            features_list=feature_names,
            metrics=metrics,
            artifact_path=art_path,
            training_start=resampled_df.index[0].to_pydatetime() if len(resampled_df) > 0 else now,
            training_end=resampled_df.index[-1].to_pydatetime() if len(resampled_df) > 0 else now,
            sample_count=n_samples,
            status="ACTIVE",
            trained_at=now,
        )
        db.add(model_reg)
        db.commit()
    except Exception as reg_err:
        db.rollback()
        print(f"[MLOPS] Error registrando modelo en BD: {reg_err}")

    return model, model_type, metrics, sigma_res, q_95, feat_imp, feature_names, retrain_reason


# =====================================================================
# 4. AUDITORÍA GROUND-TRUTH (Evaluación Continua de Pronósticos Pasados)
# =====================================================================

def evaluate_past_forecasts_against_truth(
    db,
    sensor_code: str,
    metric_key: str,
    resampled_df: pd.DataFrame,
    step_minutes: int = 15,
) -> Dict[str, Any]:
    """
    Contrasta pronósticos previos almacenados en `telemetry_forecasts` cuyo horizonte ya
    transcurrió contra la lectura real agregada en `resampled_df`, poblando `ml_forecast_evaluations`.
    """
    if len(resampled_df) == 0:
        return {"evaluated_count": 0, "live_mae": None, "live_rmse": None}

    last_obs_dt = resampled_df.index[-1].to_pydatetime()
    evaluated_ids = {
        r[0]
        for r in db.query(MLForecastEvaluation.forecast_id)
        .filter(
            MLForecastEvaluation.sensor_code == sensor_code,
            MLForecastEvaluation.metric_key == metric_key,
            MLForecastEvaluation.forecast_id.isnot(None),
        )
        .all()
    }

    pending = (
        db.query(TelemetryForecast)
        .filter(
            TelemetryForecast.sensor_code == sensor_code,
            TelemetryForecast.metric_key == metric_key,
            TelemetryForecast.forecast_timestamp <= last_obs_dt,
        )
        .order_by(TelemetryForecast.forecast_timestamp.desc())
        .limit(100)
        .all()
    )

    tol = pd.Timedelta(minutes=max(15, step_minutes))
    new_evals = []
    now = utc_now_naive()

    for fc in pending:
        if fc.id in evaluated_ids:
            continue
        target_ts = pd.Timestamp(fc.forecast_timestamp)
        idx_arr = resampled_df.index.get_indexer([target_ts], method="nearest", tolerance=tol)
        if idx_arr[0] == -1:
            continue
        actual = float(resampled_df["value"].iloc[idx_arr[0]])
        err = actual - float(fc.predicted_value)
        new_evals.append(
            MLForecastEvaluation(
                forecast_id=fc.id,
                sensor_code=sensor_code,
                metric_key=metric_key,
                target_timestamp=fc.forecast_timestamp,
                predicted_value=float(fc.predicted_value),
                actual_value=actual,
                error_abs=abs(err),
                error_sq=err * err,
                evaluated_at=now,
            )
        )

    if new_evals:
        try:
            db.bulk_save_objects(new_evals)
            db.commit()
        except Exception as e:
            db.rollback()
            print(f"[ANALYTICS ENGINE] Error guardando evaluaciones ground-truth: {e}")

    recent_evals = (
        db.query(MLForecastEvaluation)
        .filter(
            MLForecastEvaluation.sensor_code == sensor_code,
            MLForecastEvaluation.metric_key == metric_key,
        )
        .order_by(MLForecastEvaluation.evaluated_at.desc())
        .limit(50)
        .all()
    )
    if not recent_evals:
        return {"evaluated_count": 0, "live_mae": None, "live_rmse": None}

    live_mae = round(sum(e.error_abs for e in recent_evals) / len(recent_evals), 3)
    live_rmse = round((sum(e.error_sq for e in recent_evals) / len(recent_evals)) ** 0.5, 3)
    return {
        "evaluated_count": len(recent_evals),
        "live_mae": live_mae,
        "live_rmse": live_rmse,
    }


# =====================================================================
# 5. GENERADOR PRINCIPAL DE PRONÓSTICOS MULTI-HORIZONTE
# =====================================================================

def generate_sensor_forecast(
    sensor_code: str,
    metric_key: str = "value",
    horizon_hours: int = 6,
    include_weather_exogenous: Optional[bool] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    preferred_cadence: Optional[str] = None,
    force_retrain: bool = False,
) -> Dict[str, Any]:
    """
    Pipeline predictivo completo:
    1. Upsert y lectura de serie temporal uniforme (15min o 1h).
    2. Construcción de matriz física dependiente del dominio + calendario local UTC-5 + Open-Meteo real.
    3. Carga de artefacto .joblib vigente o entrenamiento XGBoost/RidgeCV con conformal quantiles.
    4. Evaluación ground-truth de pronósticos pasados ya observados.
    5. Proyección recursiva multi-paso con cotas físicas y bandas Conformal AR(1) al 95%.
    6. Evaluación prescriptiva contra reglas activas en `rule_automations`.
    """
    now = utc_now_naive()
    cadence = preferred_cadence or ("15min" if horizon_hours <= 6 else "1h")
    step_minutes = 15 if cadence in ("15min", "15m") else 60
    steps_per_hour = 60 // step_minutes
    total_steps = int(math.ceil(horizon_hours * 60 / step_minutes))

    with SessionLocal() as db:
        sensor = db.query(Sensor).filter(Sensor.sensor_code == sensor_code).first()
        profile = get_sensor_profile(sensor)
        domain_type = infer_metric_domain(metric_key, sensor.type if sensor else "")

        if include_weather_exogenous is not None:
            use_weather = bool(include_weather_exogenous)
        elif profile.get("correlate_weather") is not None:
            use_weather = bool(profile["correlate_weather"])
        else:
            use_weather = domain_type in ("THERMAL_COMFORT", "ENERGY_SOLAR", "OCCUPANCY_IAQ")

        resampled_df = sync_and_get_resampled_series(
            db=db,
            sensor_code=sensor_code,
            metric_key=metric_key,
            cadence=cadence,
            lookback_days=90,
            hydrate_from_lake=True,
        )
        data_lineage = getattr(
            resampled_df,
            "attrs",
            {},
        ).get(
            "data_lineage",
            {"source": "HOT_SQL_ONLY", "silver_buckets": 0, "hot_buckets": len(resampled_df), "total_buckets": len(resampled_df)},
        )

        X, y, feature_names = build_feature_matrix(
            resampled_df,
            domain_type=domain_type,
            metric_key=metric_key,
            cadence=cadence,
            use_weather=use_weather,
            latitude=latitude,
            longitude=longitude,
        )

        if len(X) > 0:
            try:
                from data_lake_manager import export_feature_store_to_gold
                gold_df = X.copy()
                gold_df["target_value"] = y
                export_feature_store_to_gold(sensor_code, metric_key, gold_df, cadence=cadence)
            except Exception as e:
                print(f"[ANALYTICS ENGINE] Nota guardando en Capa Oro Data Lake: {e}")

        eval_summary = evaluate_past_forecasts_against_truth(
            db=db,
            sensor_code=sensor_code,
            metric_key=metric_key,
            resampled_df=resampled_df,
            step_minutes=step_minutes,
        )

        model, model_type, metrics, sigma_res, q_95, feat_imp, active_features, retrain_reason = get_or_train_forecaster(
            db=db,
            sensor_code=sensor_code,
            metric_key=metric_key,
            cadence=cadence,
            resampled_df=resampled_df,
            X=X,
            y=y,
            feature_names=feature_names,
            domain_type=domain_type,
            use_weather=use_weather,
            force_retrain=force_retrain,
            data_lineage=data_lineage,
        )

        # Determinar ancla inicial coherente con el dominio físico
        if len(resampled_df) > 0:
            last_observed_val = float(resampled_df["value"].iloc[-1])
            last_observed_time = resampled_df.index[-1].to_pydatetime()
            lag2_val = float(resampled_df["value"].iloc[-2]) if len(resampled_df) >= 2 else last_observed_val
            history_seed = [float(v) for v in resampled_df["value"].tail(max(12, 3 * steps_per_hour)).tolist()]
        else:
            last_rec = (
                db.query(TelemetryRecord)
                .filter(TelemetryRecord.sensor_code == sensor_code, TelemetryRecord.metric_key == metric_key)
                .order_by(TelemetryRecord.timestamp.desc())
                .first()
            )
            last_observed_val = float(last_rec.value) if last_rec else (21.0 if domain_type == "THERMAL_COMFORT" else 0.0)
            last_observed_time = last_rec.timestamp if last_rec else now
            lag2_val = last_observed_val
            history_seed = [last_observed_val, last_observed_val]

        hours_since_last = (now - last_observed_time).total_seconds() / 3600.0
        # Solo aplicar ancla bioclimática exterior cuando se trata de temperatura interior desfasada
        if hours_since_last > 3.0 and domain_type == "THERMAL_COMFORT" and "temp" in metric_key.lower():
            cur_wf = get_weather_features_for_datetime(now, latitude=latitude, longitude=longitude)
            lon = float(longitude) if longitude is not None else DEFAULT_LONGITUDE
            local_h = (now.hour + now.minute / 60.0 + round(lon / 15.0)) % 24.0
            circadian_adj = 2.0 * math.sin((local_h - 9.0) * math.pi / 12.0)
            current_val = round((last_observed_val * 0.4) + ((cur_wf["outdoor_temp"] + 2.5 + circadian_adj) * 0.6), 2)
            lag2_val = current_val
            history_seed.append(current_val)
        else:
            current_val = round(last_observed_val, 2)

        # Proyección Recursiva Multi-Paso con amortiguamiento de inercia física
        forecast_points = []
        lag1 = current_val
        lag2 = lag2_val
        rolling_vals = list(history_seed)
        anchor_base = now.replace(second=0, microsecond=0)
        rho = 0.75  # factor de amortiguamiento AR(1) para bandas conformales
        lon_val = float(longitude) if longitude is not None else DEFAULT_LONGITUDE
        now_local_h = (anchor_base.hour + anchor_base.minute / 60.0 + round(lon_val / 15.0)) % 24.0

        for step in range(1, total_steps + 1):
            future_dt = anchor_base + timedelta(minutes=step * step_minutes)

            if model is not None and active_features:
                feat_dict = _build_step_feature_dict(
                    future_dt=future_dt,
                    lag1=lag1,
                    lag2=lag2,
                    history_buffer=rolling_vals,
                    steps_per_hour=steps_per_hour,
                    domain_type=domain_type,
                    metric_key=metric_key,
                    use_weather=use_weather,
                    feature_names=active_features,
                    latitude=latitude,
                    longitude=longitude,
                )
                x_step = pd.DataFrame([[feat_dict[k] for k in active_features]], columns=active_features)
                pred_raw = float(model.predict(x_step)[0])
                # Filtro inercial suave para evitar oscilaciones autorregresivas en horizontes largos
                if domain_type in ("THERMAL_COMFORT", "OCCUPANCY_IAQ"):
                    inertia = 0.35 if step == 1 else 0.22
                    pred_raw = (1.0 - inertia) * pred_raw + inertia * lag1
                projected = clamp_to_physical_bounds(pred_raw, domain_type, metric_key)
                prev_lag1 = lag1
                lag1 = projected
                # Amortiguar velocidad discreta entre pasos para prevenir ciclos límite
                lag2 = projected - 0.55 * (projected - prev_lag1)
                rolling_vals.append(projected)
            else:
                # Cold-start: curva circadiana suave anclada exactamente en `current_val` para step=0
                local_h = (future_dt.hour + future_dt.minute / 60.0 + round(lon_val / 15.0)) % 24.0
                if domain_type == "THERMAL_COMFORT":
                    amp = 1.5 if "temp" in metric_key.lower() else 3.0
                    delta = amp * (
                        math.sin((local_h - 9.0) * math.pi / 12.0)
                        - math.sin((now_local_h - 9.0) * math.pi / 12.0)
                    )
                    projected = current_val + delta
                else:
                    projected = current_val
                projected = clamp_to_physical_bounds(projected, domain_type, metric_key)

            acc_factor = math.sqrt(sum((rho ** (2 * k)) for k in range(step)))
            half_ci = q_95 * acc_factor
            ci_low = clamp_to_physical_bounds(projected - half_ci, domain_type, metric_key)
            ci_high = clamp_to_physical_bounds(projected + half_ci, domain_type, metric_key)

            iso_stamp = future_dt.strftime("%Y-%m-%dT%H:%M:00Z")
            forecast_points.append({
                "timestamp": iso_stamp,
                "predicted": round(float(projected), 2),
                "ci_lower": round(float(ci_low), 2),
                "ci_upper": round(float(ci_high), 2),
            })

        # Prescripción contra reglas del usuario
        suggested_actions = []
        rules = db.query(RuleAutomation).filter(
            RuleAutomation.enabled == True,
            RuleAutomation.trigger_sensor_code == sensor_code,
            (RuleAutomation.metric_key == metric_key) | (RuleAutomation.metric_key == "*"),
        ).all()

        for pt in forecast_points:
            pred_val = pt["predicted"]
            for r in rules:
                op = r.operator or ">"
                thresh = r.threshold_value
                triggered = False
                if op == ">":
                    triggered = pred_val > thresh
                elif op == "<":
                    triggered = pred_val < thresh
                elif op == ">=":
                    triggered = pred_val >= thresh
                elif op == "<=":
                    triggered = pred_val <= thresh
                elif op == "==":
                    triggered = abs(pred_val - thresh) < 1e-4

                if triggered and not any(a["rule_id"] == str(r.id) for a in suggested_actions):
                    suggested_actions.append({
                        "rule_id": str(r.id),
                        "rule_name": r.name,
                        "severity": r.alert_severity or "AVISO",
                        "trigger_condition": f"Proyección alcanzará {pred_val:.2f} ({op} umbral {thresh}) a las {pt['timestamp'][11:16]} UTC",
                        "recommended_action": f"Ejecutar acción preventiva configurada: {r.command_method or 'Comando'} hacia {r.target_device_id or 'actuador'}",
                        "target_device": r.target_device_id,
                        "downlink_method": r.command_method,
                        "downlink_params": r.command_params,
                    })

        # Upsert limpio en TelemetryForecast (sin duplicar filas para el mismo timestamp futuro)
        try:
            fc_dts = [datetime.fromisoformat(pt["timestamp"].replace("Z", "")) for pt in forecast_points]
            existing_fc_map = {
                f.forecast_timestamp: f
                for f in db.query(TelemetryForecast)
                .filter(
                    TelemetryForecast.sensor_code == sensor_code,
                    TelemetryForecast.metric_key == metric_key,
                    TelemetryForecast.forecast_timestamp.in_(fc_dts),
                )
                .all()
            }
            new_fc_objs = []
            for pt, fc_dt in zip(forecast_points, fc_dts):
                if fc_dt in existing_fc_map:
                    fc_obj = existing_fc_map[fc_dt]
                    fc_obj.predicted_value = pt["predicted"]
                    fc_obj.confidence_lower = pt["ci_lower"]
                    fc_obj.confidence_upper = pt["ci_upper"]
                    fc_obj.model_name = model_type
                    fc_obj.generated_at = now
                else:
                    new_fc_objs.append(
                        TelemetryForecast(
                            sensor_code=sensor_code,
                            metric_key=metric_key,
                            forecast_timestamp=fc_dt,
                            predicted_value=pt["predicted"],
                            confidence_lower=pt["ci_lower"],
                            confidence_upper=pt["ci_upper"],
                            model_name=model_type,
                            generated_at=now,
                        )
                    )
            if new_fc_objs:
                db.bulk_save_objects(new_fc_objs)
            db.commit()
        except Exception as e:
            db.rollback()
            print(f"[ANALYTICS ENGINE] Nota registrando forecast en BD: {e}")

        peak_val = max(p["predicted"] for p in forecast_points) if forecast_points else current_val
        peak_time = next(p["timestamp"] for p in forecast_points if p["predicted"] == peak_val) if forecast_points else None

        return {
            "sensor_code": sensor_code,
            "metric_key": metric_key,
            "model_used": model_type,
            "cadence": cadence,
            "domain_type": domain_type,
            "weather_correlation_active": use_weather,
            "anchor_timestamp": now.isoformat() + "Z",
            "retrain_reason": retrain_reason,
            "data_lineage": data_lineage,
            "training_sample_count": metrics.get("training_samples", 0),
            "metrics": metrics,
            "feature_importances": feat_imp,
            "evaluation_summary": eval_summary,
            "forecast_points": forecast_points,
            "exogenous_summary": {
                "predicted_peak_value": round(peak_val, 2),
                "peak_timestamp": peak_time,
                "sigma_residuals": round(sigma_res, 3),
                "conformal_q95": round(q_95, 3),
            },
            "suggested_actions": suggested_actions,
        }


# =====================================================================
# 6. DETECCIÓN DE ANOMALÍAS CONTEXTUALES Y MANTENIMIENTO PREVENTIVO
# =====================================================================

def detect_sensor_preventive_anomalies(
    sensor_code: str,
    metric_key: str = "value",
    window_hours: Optional[int] = None,
    z_threshold: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Evalúa 4 familias complementarias de anomalías preventivas:
    1. RESIDUAL_ANOMALY: Desviación contextual respecto a la predicción ML del gemelo digital.
    2. OUTLIER_SPIKE: Picos instantáneos por Z-Score en ventana reciente.
    3. TREND_DRIFT: Deriva sostenida de calibración / envolvente mediante OLS.
    4. WEAR_ACCUMULATED: Mantenimiento basado en condición (CBM) por horas de uso.
    """
    now = utc_now_naive()

    with SessionLocal() as db:
        sensor = db.query(Sensor).filter(Sensor.sensor_code == sensor_code).first()
        profile = get_sensor_profile(sensor)

        eff_window = window_hours or profile.get("drift_window_hours", 48)
        eff_z_thresh = z_threshold or profile.get("z_threshold", 3.0)
        eff_drift_pct = profile.get("drift_tolerance_pct", 15.0)
        eff_cbm_limit = profile.get("cbm_limit_hours")
        domain_type = infer_metric_domain(metric_key, sensor.type if sensor else "")

        since_dt = now - timedelta(hours=eff_window)

        records = (
            db.query(TelemetryRecord)
            .filter(
                TelemetryRecord.sensor_code == sensor_code,
                TelemetryRecord.metric_key == metric_key,
                TelemetryRecord.timestamp >= since_dt,
            )
            .order_by(TelemetryRecord.timestamp.asc())
            .all()
        )

        if len(records) < 5:
            records = (
                db.query(TelemetryRecord)
                .filter(TelemetryRecord.sensor_code == sensor_code, TelemetryRecord.metric_key == metric_key)
                .order_by(TelemetryRecord.timestamp.desc())
                .limit(200)
                .all()
            )
            records.reverse()

        if len(records) < 5:
            return {
                "sensor_code": sensor_code,
                "metric_key": metric_key,
                "status": "insufficient_data",
                "configuration": {
                    "z_threshold": eff_z_thresh,
                    "drift_window_hours": eff_window,
                    "drift_tolerance_pct": eff_drift_pct,
                    "cbm_limit_hours": eff_cbm_limit,
                },
                "sample_count": len(records),
                "anomalies_detected": [],
                "anomalies": [],
            }

        values = np.array([r.value for r in records], dtype=float)
        mean_val = float(np.mean(values))
        std_val = float(np.std(values))
        last_val = float(values[-1])
        detected = []

        # 1. Anomalía Contextual por Residuos del Modelo ML (RESIDUAL_ANOMALY)
        art_path = _artifact_filepath(sensor_code, metric_key, "15min")
        if not os.path.exists(art_path):
            art_path = _artifact_filepath(sensor_code, metric_key, "1h")
        if os.path.exists(art_path):
            try:
                bundle = joblib.load(art_path)
                ml_model = bundle.get("model")
                ml_feats = bundle.get("feature_names", [])
                ml_sigma = max(0.1, float(bundle.get("sigma_res", 0.5)))
                cadence_used = "1h" if "__1h.joblib" in art_path else "15min"
                step_min_used = 60 if cadence_used == "1h" else 15
                resampled_df = sync_and_get_resampled_series(db, sensor_code, metric_key, cadence=cadence_used, lookback_days=7)
                if ml_model is not None and ml_feats and len(resampled_df) >= 4:
                    use_w = any(f in ml_feats for f in ("outdoor_temp", "solar_radiation", "cloud_cover", "precipitation_probability"))
                    X_all, y_all, _ = build_feature_matrix(
                        resampled_df, domain_type=domain_type, metric_key=metric_key, cadence=cadence_used, use_weather=use_w
                    )
                    if len(X_all) > 0 and X_all.index[-1] == resampled_df.index[-1] and all(f in X_all.columns for f in ml_feats):
                        x_last = X_all[ml_feats].iloc[[-1]]
                        y_obs = float(y_all.iloc[-1])
                    else:
                        # Si la última lectura llegó tras un hueco temporal, construir su vector directamente sobre el último instante
                        last_ts = resampled_df.index[-1].to_pydatetime()
                        vals_series = [float(v) for v in resampled_df["value"].tolist()]
                        lag1_v = vals_series[-2] if len(vals_series) >= 2 else vals_series[-1]
                        lag2_v = vals_series[-3] if len(vals_series) >= 3 else lag1_v
                        f_dict = _build_step_feature_dict(
                            future_dt=last_ts,
                            lag1=lag1_v,
                            lag2=lag2_v,
                            history_buffer=vals_series[:-1],
                            steps_per_hour=60 // step_min_used,
                            domain_type=domain_type,
                            metric_key=metric_key,
                            use_weather=use_w,
                            feature_names=ml_feats,
                        )
                        x_last = pd.DataFrame([[f_dict[k] for k in ml_feats]], columns=ml_feats)
                        y_obs = vals_series[-1]

                    y_hat = float(ml_model.predict(x_last)[0])
                    z_res = abs(y_obs - y_hat) / ml_sigma
                    if z_res >= eff_z_thresh:
                        detected.append({
                            "type": "RESIDUAL_ANOMALY",
                            "score": round(z_res, 2),
                            "severity": "CRÍTICO" if z_res >= (eff_z_thresh + 1.5) else "AVISO",
                            "description": (
                                f"Anomalía contextual en {sensor_code} ({metric_key}): "
                                f"Lectura {y_obs:.2f} difiere del esperado ML ({y_hat:.2f}) en {z_res:.2f}σ (umbral {eff_z_thresh:.1f}σ)."
                            ),
                        })
            except Exception as res_err:
                print(f"[ANOMALY RESIDUAL] Nota evaluando residuo ML: {res_err}")

        # 2. Picos por Z-Score
        if std_val > 1e-4:
            z_score = abs(last_val - mean_val) / std_val
            if z_score >= eff_z_thresh:
                detected.append({
                    "type": "OUTLIER_SPIKE",
                    "score": round(z_score, 2),
                    "severity": "CRÍTICO" if z_score >= (eff_z_thresh + 1.0) else "AVISO",
                    "description": (
                        f"Pico anómalo en {sensor_code} ({metric_key}): "
                        f"Valor actual {last_val:.2f} desvía {z_score:.2f}σ de la media ({mean_val:.2f}). "
                        f"Umbral configurado: {eff_z_thresh:.1f}σ."
                    ),
                })

        # 3. Deriva de Tendencia por OLS
        if len(values) >= 10:
            x_idx = np.arange(len(values))
            slope, _ = np.polyfit(x_idx, values, 1)
            total_drift = slope * len(values)
            val_range = float(np.max(values) - np.min(values))
            tolerance_mag = max(1.0, (eff_drift_pct / 100.0) * (val_range if val_range > 0 else abs(mean_val)))

            if abs(total_drift) > tolerance_mag:
                direction = "positiva" if slope > 0 else "negativa"
                detected.append({
                    "type": "TREND_DRIFT",
                    "score": round(abs(total_drift), 2),
                    "severity": "AVISO",
                    "description": (
                        f"Deriva {direction} sostenida en {sensor_code} ({metric_key}): "
                        f"Desplazamiento de {total_drift:+.2f} unidades en {eff_window}h. "
                        f"Tolerancia configurada: {eff_drift_pct}% ({tolerance_mag:.2f})."
                    ),
                })

        # 4. Mantenimiento Basado en Condición (CBM)
        if eff_cbm_limit is not None and eff_cbm_limit > 0:
            active_ratio = float(np.mean(values > 0.5))
            estimated_active_hours = active_ratio * eff_window
            ratio_limit = estimated_active_hours / eff_cbm_limit
            if ratio_limit >= 0.8:
                detected.append({
                    "type": "WEAR_ACCUMULATED",
                    "score": round(ratio_limit, 2),
                    "severity": "CRÍTICO" if ratio_limit >= 1.0 else "AVISO",
                    "description": (
                        f"Alerta de desgaste CBM en {sensor_code} ({metric_key}): "
                        f"Uso acumulado estimado {estimated_active_hours:.1f}h supera el 80% del límite configurado ({eff_cbm_limit}h)."
                    ),
                })

        for anom in detected:
            existing = (
                db.query(PreventiveAnomaly)
                .filter(
                    PreventiveAnomaly.sensor_code == sensor_code,
                    PreventiveAnomaly.metric_key == metric_key,
                    PreventiveAnomaly.anomaly_type == anom["type"],
                    PreventiveAnomaly.status == "PENDIENTE",
                )
                .first()
            )
            if not existing:
                db.add(
                    PreventiveAnomaly(
                        sensor_code=sensor_code,
                        metric_key=metric_key,
                        anomaly_score=anom["score"],
                        anomaly_type=anom["type"],
                        severity=anom["severity"],
                        description=anom["description"],
                        detected_at=now,
                        status="PENDIENTE",
                    )
                )
        db.commit()

        return {
            "sensor_code": sensor_code,
            "metric_key": metric_key,
            "configuration": {
                "z_threshold": eff_z_thresh,
                "drift_window_hours": eff_window,
                "drift_tolerance_pct": eff_drift_pct,
                "cbm_limit_hours": eff_cbm_limit,
            },
            "samples_analyzed": len(values),
            "mean": round(mean_val, 2),
            "std": round(std_val, 2),
            "current_value": round(last_val, 2),
            "anomalies_detected": detected,
        }


# =====================================================================
# 7. UTILIDAD DE MIGRACIÓN Y AGREGACIÓN HISTÓRICA MASIVA
# =====================================================================

def backfill_all_telemetry_aggregates(db, cadence: str = "15min") -> Dict[str, Any]:
    """
    Recorre todos los pares (sensor_code, metric_key) en `telemetry_records`
    y regenera sus cubos regulares en `telemetry_aggregates`.
    """
    pairs = db.query(TelemetryRecord.sensor_code, TelemetryRecord.metric_key).distinct().all()

    total_buckets_created = 0
    sensors_processed = []

    for sensor_code, metric_key in pairs:
        res = sync_and_get_resampled_series(
            db=db,
            sensor_code=sensor_code,
            metric_key=metric_key,
            cadence=cadence,
            lookback_days=60,
        )
        total_buckets_created += len(res)
        sensors_processed.append(f"{sensor_code}:{metric_key} ({len(res)} buckets)")

    return {
        "status": "success",
        "cadence": cadence,
        "total_pairs": len(pairs),
        "sensors_processed": len(pairs),
        "total_buckets_created": total_buckets_created,
        "total_buckets_indexed": total_buckets_created,
        "processed": sensors_processed,
    }


# =====================================================================
# 8. CICLO CERRADO MLOPS EN SEGUNDO PLANO (LAKEHOUSE + DRIFT)
# =====================================================================

def run_mlops_maintenance_cycle(
    db_session=None,
    cadence: str = "15min",
    force_retrain: bool = False,
) -> Dict[str, Any]:
    """
    Ejecuta un ciclo completo de mantenimiento MLOps en segundo plano:
    1. Sincronización incremental Lakehouse Medallón (SQL -> Bronce & Plata Parquet).
    2. Hidratación híbrida (Plata Parquet + SQL delta) de todas las series continuas activas.
    3. Auditoría ground-truth (`evaluate_past_forecasts_against_truth`).
    4. Refresco de Feature Store en Capa Oro y reentrenamiento proactivo por TTL (24h),
       crecimiento de datos (>15%) o Concept Drift (>1.6x RMSE).
    """
    import time as _time
    t0 = _time.time()
    owns_session = db_session is None
    db = db_session if db_session is not None else SessionLocal()

    retrained_models: List[Dict[str, Any]] = []
    evaluated_pairs = 0
    bronze_new = 0
    silver_buckets = 0

    try:
        from data_lake_manager import export_feature_store_to_gold, run_full_lake_sync

        lake_res = run_full_lake_sync(db)
        bronze_new = int((lake_res.get("bronze_sync") or {}).get("total_records", 0))
        silver_buckets = int((lake_res.get("layers", {}).get("silver") or {}).get("total_rows", 0))

        disabled_codes = {
            s.sensor_code
            for s in db.query(Sensor).all()
            if (s.status or "ACTIVO").upper() in ("DESHABILITADO", "INACTIVO", "OFFLINE")
        }
        sensors_map = {s.sensor_code: s for s in db.query(Sensor).all()}

        raw_pairs = db.query(TelemetryRecord.sensor_code, TelemetryRecord.metric_key).distinct().all()
        agg_pairs = db.query(TelemetryAggregate.sensor_code, TelemetryAggregate.metric_key).distinct().all()
        candidate_pairs = sorted(set(raw_pairs) | set(agg_pairs))
        step_minutes = 15 if cadence in ("15min", "15m") else 60

        for sensor_code, metric_key in candidate_pairs:
            if sensor_code in disabled_codes or _is_boolean_metric_key(metric_key):
                continue

            sensor = sensors_map.get(sensor_code)
            profile = get_sensor_profile(sensor)
            domain_type = infer_metric_domain(metric_key, sensor.type if sensor else "")
            if profile.get("correlate_weather") is not None:
                use_weather = bool(profile["correlate_weather"])
            else:
                use_weather = domain_type in ("THERMAL_COMFORT", "ENERGY_SOLAR", "OCCUPANCY_IAQ")

            resampled_df = sync_and_get_resampled_series(
                db=db,
                sensor_code=sensor_code,
                metric_key=metric_key,
                cadence=cadence,
                lookback_days=90,
                hydrate_from_lake=True,
            )
            if len(resampled_df) == 0:
                continue

            evaluated_pairs += 1
            data_lineage = getattr(resampled_df, "attrs", {}).get("data_lineage")
            evaluate_past_forecasts_against_truth(
                db=db,
                sensor_code=sensor_code,
                metric_key=metric_key,
                resampled_df=resampled_df,
                step_minutes=step_minutes,
            )

            X, y, feature_names = build_feature_matrix(
                resampled_df,
                domain_type=domain_type,
                metric_key=metric_key,
                cadence=cadence,
                use_weather=use_weather,
            )
            if len(X) > 0:
                try:
                    gold_df = X.copy()
                    gold_df["target_value"] = y
                    export_feature_store_to_gold(sensor_code, metric_key, gold_df, cadence=cadence)
                except Exception:
                    pass

            _m, m_type, _met, _sig, _q, _imp, _feats, reason = get_or_train_forecaster(
                db=db,
                sensor_code=sensor_code,
                metric_key=metric_key,
                cadence=cadence,
                resampled_df=resampled_df,
                X=X,
                y=y,
                feature_names=feature_names,
                domain_type=domain_type,
                use_weather=use_weather,
                force_retrain=force_retrain,
                data_lineage=data_lineage,
            )
            if reason != "CACHE_HIT":
                retrained_models.append({
                    "sensor_code": sensor_code,
                    "metric_key": metric_key,
                    "model_type": m_type,
                    "reason": reason,
                    "source": (data_lineage or {}).get("source", "HOT_SQL_ONLY"),
                })

        elapsed = round(_time.time() - t0, 3)
        _mlops_state["cycles_completed"] = int(_mlops_state.get("cycles_completed", 0)) + 1
        _mlops_state["last_cycle_at"] = utc_now_naive().isoformat() + "Z"
        _mlops_state["last_cycle_duration_seconds"] = elapsed
        _mlops_state["last_bronze_new_rows"] = bronze_new
        _mlops_state["last_silver_buckets"] = silver_buckets
        _mlops_state["last_pairs_evaluated"] = evaluated_pairs
        _mlops_state["last_retrained_models"] = retrained_models
        _mlops_state["last_error"] = None

        return {
            "status": "success",
            "cycle_duration_seconds": elapsed,
            "bronze_new_rows": bronze_new,
            "silver_total_buckets": silver_buckets,
            "pairs_evaluated": evaluated_pairs,
            "retrained_count": len(retrained_models),
            "retrained_models": retrained_models,
            "executed_at": _mlops_state["last_cycle_at"],
        }
    except Exception as exc:
        _mlops_state["last_error"] = str(exc)
        print(f"[MLOPS SCHEDULER] Error en ciclo MLOps: {exc}")
        return {"status": "error", "detail": str(exc)}
    finally:
        if owns_session:
            db.close()


def get_mlops_status(db_session=None) -> Dict[str, Any]:
    """Retorna el estado observable del scheduler MLOps y las políticas activas."""
    owns_session = db_session is None
    db = db_session if db_session is not None else SessionLocal()
    try:
        active_models_count = db.query(MLModelRegistry).filter(MLModelRegistry.status == "ACTIVE").count()
        total_evals_count = db.query(MLForecastEvaluation).count()
        return {
            **_mlops_state,
            "policy": {
                "cache_ttl_seconds": MODEL_CACHE_TTL_SECONDS,
                "data_growth_threshold_pct": 15,
                "concept_drift_rmse_ratio": CONCEPT_DRIFT_RATIO,
                "concept_drift_min_evals": CONCEPT_DRIFT_MIN_EVALS,
                "lakehouse_hybrid_enabled": True,
                "schema_version": MODEL_SCHEMA_VERSION,
            },
            "active_models_count": active_models_count,
            "ground_truth_evaluations_count": total_evals_count,
        }
    finally:
        if owns_session:
            db.close()
