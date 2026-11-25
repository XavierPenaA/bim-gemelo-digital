"""
Módulo Data Lakehouse de Series de Tiempo (Spec v1.4.0)
Gemelo Digital BIM + IoT - Universidad de Cuenca

Implementa la Arquitectura Medallón Incremental (Bronze -> Silver -> Gold) con Apache Parquet:
- Capa Bronce: Ingesta incremental por watermark (`id > last_exported_id`) particionada por
  `sensor_code=XXX/year=YYYY/month=MM/part.parquet` con compresión Snappy.
- Capa Plata: Series temporales curadas, deduplicadas y remuestreadas en cubos regulares (15min, 1h).
- Capa Oro: Feature Store bioclimático y espacial optimizado para entrenamiento de XGBoost / Ridge.
- Auditoría de compresión real medida directamente desde los row-groups Parquet sin constantes ficticias.
"""

import glob
import json
import os
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

from database import DEFAULT_SQLITE_PATH, DATABASE_URL, utc_now_naive
from db_models import TelemetryAggregate, TelemetryRecord

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_LAKE_ROOT = os.path.join(BACKEND_DIR, "data_lake")
BRONZE_DIR = os.path.join(DATA_LAKE_ROOT, "bronze")
SILVER_DIR = os.path.join(DATA_LAKE_ROOT, "silver")
GOLD_DIR = os.path.join(DATA_LAKE_ROOT, "gold")
LAKE_META_FILE = os.path.join(DATA_LAKE_ROOT, "_metadata.json")


def ensure_lake_directories() -> None:
    """Crea la estructura de carpetas de la Arquitectura Medallón si no existen."""
    for d in [BRONZE_DIR, SILVER_DIR, GOLD_DIR]:
        os.makedirs(d, exist_ok=True)


def _load_lake_meta() -> Dict[str, Any]:
    ensure_lake_directories()
    if os.path.exists(LAKE_META_FILE):
        try:
            with open(LAKE_META_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"bronze_watermarks": {}}


def _save_lake_meta(meta: Dict[str, Any]) -> None:
    ensure_lake_directories()
    tmp_path = LAKE_META_FILE + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    os.replace(tmp_path, LAKE_META_FILE)


# =====================================================================
# 1. CAPA BRONCE INCREMENTAL (Particionado sensor_code/year/month)
# =====================================================================

def export_telemetry_to_bronze(db, sensor_code: Optional[str] = None) -> Dict[str, Any]:
    """
    Exporta incrementalmente telemetría cruda nueva desde `telemetry_records` hacia
    archivos Apache Parquet Snappy particionados por `sensor_code/year/month`.
    Solo lee registros con `id > last_exported_id` en streaming batches.
    """
    ensure_lake_directories()
    meta = _load_lake_meta()
    watermarks: Dict[str, int] = meta.setdefault("bronze_watermarks", {})

    if sensor_code:
        target_sensors = [sensor_code]
    else:
        target_sensors = [r[0] for r in db.query(TelemetryRecord.sensor_code).distinct().all()]

    if not target_sensors:
        return {"status": "no_data", "records_exported": 0, "total_records": 0, "total_bytes": 0}

    total_new_records = 0
    total_bytes_written = 0
    exported_sensors = []

    for s_code in target_sensors:
        last_id = int(watermarks.get(s_code, 0))
        q = (
            db.query(TelemetryRecord)
            .filter(TelemetryRecord.sensor_code == s_code, TelemetryRecord.id > last_id)
            .order_by(TelemetryRecord.id.asc())
            .yield_per(5000)
        )

        batch_rows = []
        max_id_seen = last_id
        for r in q:
            batch_rows.append({
                "id": int(r.id),
                "sensor_code": r.sensor_code,
                "metric_key": r.metric_key,
                "value": float(r.value),
                "unit": r.unit or "",
                "timestamp": r.timestamp,
            })
            if r.id > max_id_seen:
                max_id_seen = int(r.id)

        if not batch_rows:
            continue

        df = pd.DataFrame(batch_rows)
        df["timestamp"] = pd.to_datetime(df["timestamp"])
        df["_year"] = df["timestamp"].dt.year
        df["_month"] = df["timestamp"].dt.month

        sensor_bytes = 0
        for (yr, mo), part_df in df.groupby(["_year", "_month"]):
            part_dir = os.path.join(BRONZE_DIR, f"sensor_code={s_code}", f"year={int(yr)}", f"month={int(mo):02d}")
            os.makedirs(part_dir, exist_ok=True)
            parquet_file = os.path.join(part_dir, "part.parquet")

            clean_part = part_df.drop(columns=["_year", "_month"]).copy()
            if os.path.exists(parquet_file):
                try:
                    existing_df = pd.read_parquet(parquet_file)
                    clean_part = pd.concat([existing_df, clean_part], ignore_index=True)
                    clean_part = clean_part.drop_duplicates(subset=["id"], keep="last")
                except Exception:
                    pass

            clean_part = clean_part.sort_values("timestamp").reset_index(drop=True)
            table = pa.Table.from_pandas(clean_part, preserve_index=False)
            pq.write_table(table, parquet_file, compression="snappy")
            sensor_bytes += os.path.getsize(parquet_file)

        watermarks[s_code] = max_id_seen
        total_new_records += len(df)
        total_bytes_written += sensor_bytes
        exported_sensors.append({
            "sensor_code": s_code,
            "new_rows": len(df),
            "watermark_id": max_id_seen,
            "size_kb": round(sensor_bytes / 1024, 2),
        })

    _save_lake_meta(meta)

    return {
        "status": "success" if total_new_records > 0 else "up_to_date",
        "layer": "BRONZE",
        "total_records": total_new_records,
        "records_exported": total_new_records,
        "total_bytes": total_bytes_written,
        "total_size_mb": round(total_bytes_written / (1024 * 1024), 3),
        "sensors": exported_sensors,
        "updated_at": utc_now_naive().isoformat() + "Z",
    }


# =====================================================================
# 2. CAPA PLATA (Curated Regular Series & Aggregates)
# =====================================================================

def export_aggregates_to_silver(db, sensor_code: Optional[str] = None, cadence: str = "15min") -> Dict[str, Any]:
    """
    Exporta cubos regulares desde `telemetry_aggregates` hacia la Capa Plata del Data Lake.
    Particionado por `sensor_code` y `metric_key`.
    """
    ensure_lake_directories()

    query = db.query(TelemetryAggregate).filter(TelemetryAggregate.bucket_interval == cadence)
    if sensor_code:
        query = query.filter(TelemetryAggregate.sensor_code == sensor_code)

    aggs = query.order_by(TelemetryAggregate.bucket_start.asc()).all()
    if not aggs:
        return {"status": "no_data", "total_buckets": 0, "buckets_exported": 0, "total_bytes": 0}

    df = pd.DataFrame([{
        "id": a.id,
        "sensor_code": a.sensor_code,
        "metric_key": a.metric_key,
        "bucket_interval": a.bucket_interval,
        "bucket_start": a.bucket_start,
        "avg_value": a.avg_value,
        "min_value": a.min_value,
        "max_value": a.max_value,
        "std_value": a.std_value or 0.0,
        "sample_count": a.sample_count,
    } for a in aggs])

    total_bytes = 0
    exported_silver = []

    for (s_code, m_key), group in df.groupby(["sensor_code", "metric_key"]):
        silver_dest_dir = os.path.join(SILVER_DIR, f"sensor_code={s_code}", f"metric_key={m_key}")
        os.makedirs(silver_dest_dir, exist_ok=True)
        parquet_file = os.path.join(silver_dest_dir, f"aggregates_{cadence}.parquet")

        clean_grp = group.copy()
        clean_grp["bucket_start"] = pd.to_datetime(clean_grp["bucket_start"])
        if os.path.exists(parquet_file):
            try:
                existing_df = pd.read_parquet(parquet_file)
                if not existing_df.empty:
                    existing_df["bucket_start"] = pd.to_datetime(existing_df["bucket_start"])
                    clean_grp = pd.concat([existing_df, clean_grp], ignore_index=True)
            except Exception as read_err:
                print(f"[DATA LAKE] Nota fusionando Capa Plata ({s_code}/{m_key}): {read_err}")

        clean_grp = clean_grp.drop_duplicates(subset=["bucket_start"], keep="last").sort_values("bucket_start").reset_index(drop=True)
        table = pa.Table.from_pandas(clean_grp, preserve_index=False)
        pq.write_table(table, parquet_file, compression="snappy")

        file_size = os.path.getsize(parquet_file)
        total_bytes += file_size
        exported_silver.append({
            "sensor_code": s_code,
            "metric_key": m_key,
            "cadence": cadence,
            "buckets": len(clean_grp),
            "size_kb": round(file_size / 1024, 2),
        })

    return {
        "status": "success",
        "layer": "SILVER",
        "total_buckets": len(df),
        "total_bytes": total_bytes,
        "total_size_mb": round(total_bytes / (1024 * 1024), 3),
        "partitions": exported_silver,
        "updated_at": utc_now_naive().isoformat() + "Z",
    }


# =====================================================================
# 3. CAPA ORO (Feature Store para Modelos ML)
# =====================================================================

def export_feature_store_to_gold(
    sensor_code: str,
    metric_key: str,
    feature_df: pd.DataFrame,
    cadence: str = "15min",
) -> str:
    """
    Persiste el DataFrame con características calculadas en la Capa Oro del Data Lake.
    """
    ensure_lake_directories()
    gold_dest_dir = os.path.join(GOLD_DIR, f"sensor_code={sensor_code}")
    os.makedirs(gold_dest_dir, exist_ok=True)

    parquet_file = os.path.join(gold_dest_dir, f"{metric_key}_features_{cadence}.parquet")
    table = pa.Table.from_pandas(feature_df, preserve_index=True)
    pq.write_table(table, parquet_file, compression="snappy")
    return parquet_file


# =====================================================================
# 4. LECTURA DIRECTA DE ALTA VELOCIDAD DESDE EL LAKEHOUSE
# =====================================================================

def load_from_lake(
    layer: str,
    sensor_code: str,
    metric_key: Optional[str] = None,
    cadence: str = "15min",
) -> Optional[pd.DataFrame]:
    """
    Carga un conjunto de datos directamente desde el Data Lake Parquet.
    """
    layer = layer.upper()
    if layer == "BRONZE":
        sensor_dir = os.path.join(BRONZE_DIR, f"sensor_code={sensor_code}")
        parts = sorted(glob.glob(os.path.join(sensor_dir, "**", "*.parquet"), recursive=True))
        if not parts:
            return None
        try:
            frames = [pd.read_parquet(p) for p in parts]
            df = pd.concat(frames, ignore_index=True)
            if "timestamp" in df.columns:
                df = df.sort_values("timestamp").reset_index(drop=True)
            return df
        except Exception as e:
            print(f"[DATA LAKE] Error leyendo Bronce ({sensor_code}): {e}")
            return None

    key = metric_key or "value"
    if layer == "SILVER":
        path = os.path.join(SILVER_DIR, f"sensor_code={sensor_code}", f"metric_key={key}", f"aggregates_{cadence}.parquet")
    elif layer == "GOLD":
        path = os.path.join(GOLD_DIR, f"sensor_code={sensor_code}", f"{key}_features_{cadence}.parquet")
        if not os.path.exists(path):
            path = os.path.join(GOLD_DIR, f"sensor_code={sensor_code}", f"{key}_features.parquet")
    else:
        return None

    if not os.path.exists(path):
        return None

    try:
        df = pd.read_parquet(path)
        if layer == "SILVER" and "bucket_start" in df.columns:
            df["bucket_start"] = pd.to_datetime(df["bucket_start"])
            df = df.sort_values("bucket_start").reset_index(drop=True)
        return df
    except Exception as e:
        print(f"[DATA LAKE] Error leyendo Parquet ({path}): {e}")
        return None


# =====================================================================
# 5. DIAGNÓSTICO Y RESUMEN REAL DE ALMACENAMIENTO DEL LAKEHOUSE
# =====================================================================

def get_lake_summary() -> Dict[str, Any]:
    """
    Genera un informe auditado del Data Lakehouse comparando bytes reales en disco
    frente al tamaño descomprimido reportado por los metadatos Parquet (row groups).
    """
    ensure_lake_directories()

    def inspect_dir(target_dir: str) -> Dict[str, Any]:
        files = sorted(glob.glob(os.path.join(target_dir, "**", "*.parquet"), recursive=True))
        total_bytes = sum(os.path.getsize(f) for f in files) if files else 0
        total_rows = 0
        uncompressed_bytes = 0
        for f in files:
            try:
                meta = pq.read_metadata(f)
                total_rows += meta.num_rows
                for rg_idx in range(meta.num_row_groups):
                    uncompressed_bytes += meta.row_group(rg_idx).total_byte_size
            except Exception:
                pass
        return {
            "files_count": len(files),
            "total_bytes": total_bytes,
            "uncompressed_bytes": uncompressed_bytes,
            "size_kb": round(total_bytes / 1024, 2),
            "size_mb": round(total_bytes / (1024 * 1024), 3),
            "total_rows": total_rows,
            "files": [os.path.relpath(f, DATA_LAKE_ROOT).replace("\\", "/") for f in files],
        }

    bronze_info = inspect_dir(BRONZE_DIR)
    silver_info = inspect_dir(SILVER_DIR)
    gold_info = inspect_dir(GOLD_DIR)

    total_lake_bytes = bronze_info["total_bytes"] + silver_info["total_bytes"] + gold_info["total_bytes"]
    total_uncompressed = (
        bronze_info["uncompressed_bytes"]
        + silver_info["uncompressed_bytes"]
        + gold_info["uncompressed_bytes"]
    )
    total_lake_rows = bronze_info["total_rows"] + silver_info["total_rows"] + gold_info["total_rows"]
    total_files = bronze_info["files_count"] + silver_info["files_count"] + gold_info["files_count"]

    sqlite_db_size_mb = 0.0
    if DATABASE_URL.startswith("sqlite") and os.path.exists(DEFAULT_SQLITE_PATH):
        sqlite_db_size_mb = round(os.path.getsize(DEFAULT_SQLITE_PATH) / (1024 * 1024), 2)

    if bronze_info["uncompressed_bytes"] > 0 and bronze_info["total_bytes"] > 0:
        bronze_compression_pct = round((1.0 - (bronze_info["total_bytes"] / bronze_info["uncompressed_bytes"])) * 100, 1)
    else:
        bronze_compression_pct = 0.0

    vs_sqlite_savings_pct = 0.0
    if DATABASE_URL.startswith("sqlite") and os.path.exists(DEFAULT_SQLITE_PATH):
        sqlite_bytes = os.path.getsize(DEFAULT_SQLITE_PATH)
        if sqlite_bytes > 0 and bronze_info["total_bytes"] > 0:
            vs_sqlite_savings_pct = round((1.0 - (bronze_info["total_bytes"] / sqlite_bytes)) * 100, 1)

    return {
        "status": "HEALTHY",
        "format": "Apache Parquet (Snappy Compression)",
        "lake_root": DATA_LAKE_ROOT,
        "total_files": total_files,
        "total_rows": total_lake_rows,
        "total_records_indexed": total_lake_rows,
        "lake_total_mb": round(total_lake_bytes / (1024 * 1024), 3),
        "total_lake_size_mb": round(total_lake_bytes / (1024 * 1024), 3),
        "uncompressed_mb": round(total_uncompressed / (1024 * 1024), 3),
        "sqlite_db_size_mb": sqlite_db_size_mb,
        "bronze_compression_pct": max(0.0, bronze_compression_pct),
        "vs_sqlite_savings_pct": max(0.0, vs_sqlite_savings_pct),
        "compression_savings_pct": max(0.0, vs_sqlite_savings_pct or bronze_compression_pct),
        "compression_ratio_pct": max(0.0, bronze_compression_pct),
        "layers": {
            "bronze": bronze_info,
            "silver": silver_info,
            "gold": gold_info,
        },
        "audited_at": utc_now_naive().isoformat() + "Z",
    }


# =====================================================================
# 6. PIPELINE UNIFICADO DE SINCRONIZACIÓN (Full Lakehouse Sync)
# =====================================================================

def run_full_lake_sync(db) -> Dict[str, Any]:
    """
    Ejecuta el pipeline completo de sincronización de la Arquitectura Medallón:
    1. Sincroniza Capa Bronce incrementalmente (registros crudos nuevos a Parquet).
    2. Sincroniza Capa Plata (cubos regulares 15min y 1h a Parquet).
    """
    t0 = time.time()
    bronze_res = export_telemetry_to_bronze(db)
    silver_15m = export_aggregates_to_silver(db, cadence="15min")
    silver_1h = export_aggregates_to_silver(db, cadence="1h")
    elapsed = round(time.time() - t0, 3)

    summary = get_lake_summary()
    summary["sync_execution_seconds"] = elapsed
    summary["bronze_sync"] = bronze_res
    summary["silver_15m_sync"] = silver_15m
    summary["silver_1h_sync"] = silver_1h

    return summary
