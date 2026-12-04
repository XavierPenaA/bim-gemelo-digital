import asyncio
import os
import shutil
import time
import uuid
import json
import re
import socket
import urllib.request
import subprocess
from contextlib import asynccontextmanager
from datetime import datetime, timezone, timedelta
from typing import Set, Any, List, Optional, Dict

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Depends, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func
from sqlalchemy.orm import Session

import schemas
from mqtt_client import TelemetryMQTTClient, latest_metrics_state, test_mqtt_connection
from thingsboard_client import thingsboard_mgr
from simulator import IoTSimulator
from database import engine, Base, get_db, ensure_schema_and_indexes, utc_now_naive
import db_models
from parse_ifc_helper import get_available_ifc_models, extract_ifc_spatial_elements, parse_dynamic_ifc_model

# Inicializar Base de Datos (PostgreSQL / WAL SQLite) e índices compuestos
Base.metadata.create_all(bind=engine)
ensure_schema_and_indexes(engine)

iot_sim = IoTSimulator()

# Gestor de conexiones activas por WebSocket
class ConnectionManager:
    def __init__(self):
        self.active_connections: Set[WebSocket] = set()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.discard(websocket)

    async def broadcast(self, message: dict):
        for connection in list(self.active_connections):
            try:
                await connection.send_json(message)
            except Exception:
                self.disconnect(connection)


manager = ConnectionManager()
latest_telemetry = {}

async def broadcast_mqtt_data(data):
    global latest_telemetry
    latest_telemetry = data
    if manager.active_connections:
        await manager.broadcast(data)

mqtt_client = TelemetryMQTTClient(broadcast_callback=broadcast_mqtt_data)

# Tarea asíncrona de fondo para polling HTTP y simulación de sensores
async def telemetry_background_loop():
    global latest_telemetry
    while True:
        try:
            db = next(get_db())
            sensors = db.query(db_models.Sensor).all()
            now = datetime.now(timezone.utc)
            hour_float = now.hour + now.minute / 60.0 + now.second / 3600.0

            for s in sensors:
                current_status = (s.status or "ACTIVO").upper()
                if current_status in ["DESHABILITADO", "INACTIVO", "OFFLINE"]:
                    latest_metrics_state[s.sensor_code] = {
                        "name": s.description or s.sensor_code,
                        "type": s.type,
                        "value": None,
                        "unit": s.unit or "",
                        "status": "DESHABILITADO",
                        "yield": 0,
                        "disabled": True
                    }
                    continue

                if current_status == "MANTENIMIENTO":
                    latest_metrics_state[s.sensor_code] = {
                        "name": s.description or s.sensor_code,
                        "type": s.type,
                        "value": "--",
                        "unit": s.unit or "",
                        "status": "MANTENIMIENTO",
                        "yield": 0,
                        "disabled": False
                    }
                    continue

                # 1. Simulación automática para sensores configurados como SIMULATED o sin telemetría física aún
                if s.protocol == "SIMULATED" or (s.protocol == "MQTT" and s.sensor_code not in latest_metrics_state):
                    val, default_unit, daily_yield = iot_sim.simulate_value(s.type, str(s.id), hour_float)
                    latest_metrics_state[s.sensor_code] = {
                        "name": s.description or s.sensor_code,
                        "type": s.type,
                        "value": val,
                        "unit": s.unit or default_unit,
                        "status": "ACTIVO",
                        "yield": daily_yield
                    }

                # 2. Polling HTTP para sensores que consultan una API externa periódicamente
                elif s.protocol == "HTTP_POLL" and s.endpoint:
                    try:
                        def fetch_url(url):
                            req = urllib.request.Request(url, headers={'User-Agent': 'BIM-DigitalTwin/1.0'})
                            with urllib.request.urlopen(req, timeout=3) as resp:
                                return json.loads(resp.read().decode())

                        loop = asyncio.get_event_loop()
                        resp_json = await loop.run_in_executor(None, fetch_url, s.endpoint)
                        from unified_ingestion import process_incoming_telemetry
                        process_incoming_telemetry(
                            sensor_identifier=s.sensor_code,
                            raw_payload=resp_json,
                            protocol="HTTP_POLL",
                            mqtt_publisher=mqtt_client.publish_command if mqtt_client else None,
                            broadcast_callback=broadcast_mqtt_data,
                            loop=loop
                        )
                    except Exception as poll_err:
                        pass

                # 3. Integración Dinámica con ThingsBoard (TLS / JWT / Device Token / Variable Selection)
                elif s.protocol == "THINGSBOARD" and s.endpoint and s.device_id:
                    try:
                        loop = asyncio.get_event_loop()
                        def fetch_tb():
                            token = thingsboard_mgr.ensure_valid_token(s.endpoint, s.username_or_token or "", s.password)
                            keys_to_fetch = s.selected_keys or ([s.json_path] if s.json_path else ["temperature"])
                            return thingsboard_mgr.get_latest_telemetry(s.endpoint, token, s.device_id, keys_to_fetch)

                        tb_res = await loop.run_in_executor(None, fetch_tb)
                        vals = tb_res.get("values", {})
                        if vals:
                            from unified_ingestion import process_incoming_telemetry
                            process_incoming_telemetry(
                                sensor_identifier=s.sensor_code,
                                raw_payload=vals,
                                protocol="THINGSBOARD",
                                mqtt_publisher=mqtt_client.publish_command if mqtt_client else None,
                                broadcast_callback=broadcast_mqtt_data,
                                loop=loop
                            )
                    except Exception as tb_err:
                        if s.sensor_code not in latest_metrics_state:
                            latest_metrics_state[s.sensor_code] = {
                                "name": s.description or s.sensor_code,
                                "type": s.type,
                                "value": "--",
                                "unit": s.unit or "",
                                "status": "OFFLINE",
                                "yield": 0,
                                "protocol": "THINGSBOARD"
                            }

            data = {
                "timestamp": now.isoformat(),
                "simulated_hour": round(hour_float, 2),
                "metrics": dict(latest_metrics_state)
            }
            latest_telemetry = data
            if manager.active_connections:
                await manager.broadcast(data)
            db.close()
        except Exception as e:
            print(f"Error en telemetry loop: {e}")

        await asyncio.sleep(2.0)


async def mlops_background_loop():
    """
    Worker autónomo que cierra el ciclo Data Lakehouse + MLOps sin bloquear FastAPI:
    sincroniza Parquet (Bronce/Plata/Oro), audita verdad-terreno y reentrena modelos
    cuando expira el TTL, crecen >15% los datos o aparece Concept Drift.
    """
    interval_sec = max(120, int(os.getenv("MLOPS_SYNC_INTERVAL_SECONDS", "3600")))
    await asyncio.sleep(30)
    while True:
        try:
            from analytics_engine import run_mlops_maintenance_cycle
            await asyncio.to_thread(run_mlops_maintenance_cycle)
        except Exception as e:
            print(f"[MLOPS BACKGROUND] Nota en ciclo automático: {e}")
        await asyncio.sleep(interval_sec)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Iniciar MQTT principal
    mqtt_client.start()
    
    # Suscribir tópicos de sensores MQTT existentes en base de datos (y brokers seguros secundarios)
    try:
        db = next(get_db())
        sensors = db.query(db_models.Sensor).all()
        for s in sensors:
            if s.protocol == "MQTT":
                if s.endpoint and s.endpoint != "broker.hivemq.com" or s.use_tls or s.username_or_token:
                    mqtt_client.connect_custom_broker(
                        s.endpoint, 
                        s.port or 1883, 
                        bool(s.use_tls), 
                        s.username_or_token, 
                        s.password, 
                        s.topic_or_path or ""
                    )
                elif s.topic_or_path:
                    mqtt_client.subscribe_topic(s.topic_or_path)
        db.close()
    except Exception as e:
        print("Error registrando tópicos iniciales:", e)

    # Iniciar loop de telemetría de fondo y ciclo automático MLOps/Lakehouse
    bg_task = asyncio.create_task(telemetry_background_loop())
    mlops_task = None
    if os.getenv("DISABLE_BACKGROUND_MLOPS", "0") != "1":
        mlops_task = asyncio.create_task(mlops_background_loop())
    
    yield
    
    bg_task.cancel()
    if mlops_task:
        mlops_task.cancel()
    mqtt_client.stop()


app = FastAPI(
    title="Gemelo Digital BIM + IoT Backend",
    version="0.2.0",
    lifespan=lifespan
)

# Configuración CORS completa
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Montar directorio estático de modelos IFC / FRAG
models_dir = os.path.join(os.path.dirname(__file__), "models")
os.makedirs(models_dir, exist_ok=True)
app.mount("/models", StaticFiles(directory=models_dir), name="models")


@app.get("/")
def health_check():
    return {
        "status": "healthy",
        "service": "Digital Twin BIM-IoT Middleware",
        "models_available": os.listdir(models_dir)
    }


@app.get("/api/devices")
def get_monitored_devices(db: Session = Depends(get_db)):
    """
    Retorna el catálogo de dispositivos e inventario con su vinculación al modelo IFC.
    """
    sensors = db.query(db_models.Sensor).all()
    devices = []
    for s in sensors:
        binding = db.query(db_models.ModelSensorLink).filter(db_models.ModelSensorLink.sensor_id == s.id).first()
        if binding:
            model = db.query(db_models.Model).filter(db_models.Model.id == binding.model_id).first()
            ifc_file = model.name if model else ""
            global_id = binding.ifc_global_id
            coords = binding.coordinates
        else:
            ifc_file = ""
            global_id = ""
            coords = None

        devices.append({
            "device_id": s.sensor_code,
            "name": s.description or s.sensor_code,
            "category": s.type,
            "status": s.status or "ACTIVO",
            "unit": s.unit or "",
            "protocol": s.protocol or "MQTT",
            "endpoint": s.endpoint,
            "topic_or_path": s.topic_or_path,
            "is_actuator": bool(s.is_actuator or s.type == "Actuador"),
            "command_topic": s.command_topic or (f"ucuenca/bim-iot/commands/{s.sensor_code}" if s.is_actuator else None),
            "supported_commands": s.supported_commands or [],
            "ifc_file": ifc_file,
            "ifc_global_id": global_id,
            "coordinates": coords,
            "location": {
                "level": "Nivel 1",
                "space": "Zona General"
            },
            "sensor_topics": [f"telemetry.{s.type.lower()}"]
        })
    return devices


# =====================================================================
# INGESTA CANÓNICA UNIFICADA DE TELEMETRÍA (Spec v1.1.0)
# =====================================================================

@app.post("/api/telemetry/ingest")
async def ingest_telemetry_canonical(payload: schemas.UnifiedTelemetryIngestRequest, db: Session = Depends(get_db)):
    """
    Punto de entrada universal para ingesta de sensores IoT (ESP32, LoRaWAN, scripts).
    Acepta cualquier diccionario de métricas escalares o estructuradas.
    """
    from unified_ingestion import process_incoming_telemetry
    raw_dict = payload.model_dump() if hasattr(payload, "model_dump") else payload.dict()
    result = process_incoming_telemetry(
        sensor_identifier=payload.sensor_code,
        raw_payload=raw_dict,
        protocol="REST_PUSH",
        mqtt_publisher=mqtt_client.publish_command if mqtt_client else None,
        broadcast_callback=broadcast_mqtt_data,
        loop=asyncio.get_event_loop()
    )
    return result


@app.post("/api/telemetry/ingest/{sensor_code}")
async def ingest_telemetry_webhook(sensor_code: str, payload: dict, db: Session = Depends(get_db)):
    """
    Webhook compatible hacia atrás para ingesta directa de dispositivos físicos por URL.
    """
    from unified_ingestion import process_incoming_telemetry
    result = process_incoming_telemetry(
        sensor_identifier=sensor_code,
        raw_payload=payload,
        protocol="REST_PUSH",
        mqtt_publisher=mqtt_client.publish_command if mqtt_client else None,
        broadcast_callback=broadcast_mqtt_data,
        loop=asyncio.get_event_loop()
    )
    return result


@app.post("/api/telemetry/import-batch/{sensor_code}", response_model=schemas.HistoricalBatchImportResponse)
async def import_telemetry_batch(sensor_code: str, payload: schemas.HistoricalBatchImportRequest):
    """
    Importación idempotente por lotes JSON para datasets históricos multi-día (ej. 1 semana)
    respetando normalización canónica, cubos 15m/1h e indexación Lakehouse Parquet.
    """
    from unified_ingestion import ingest_historical_batch
    if not payload.rows:
        raise HTTPException(status_code=400, detail="El lote 'rows' no puede estar vacío.")
    result = await asyncio.to_thread(
        ingest_historical_batch,
        sensor_identifier=sensor_code,
        rows=payload.rows,
        unit=payload.unit or "",
        auto_sync_lake=payload.auto_sync_lake,
        create_if_missing=payload.create_if_missing,
    )
    if result.get("status") == "empty_or_invalid":
        raise HTTPException(status_code=400, detail="No se detectaron filas válidas con columna de fecha/hora y métricas numéricas.")
    return result


@app.post("/api/telemetry/import-file/{sensor_code}", response_model=schemas.HistoricalBatchImportResponse)
async def import_telemetry_file(
    sensor_code: str,
    file: UploadFile = File(...),
    auto_sync_lake: bool = True,
    unit: str = "",
):
    """
    Carga directa de archivos históricos CSV o JSON (ej. capturas offline de 1 semana)
    para alimentar Bronce/Plata Parquet y modelos predictivos sin streaming en vivo.
    """
    import csv
    import io
    from unified_ingestion import ingest_historical_batch

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="El archivo cargado está vacío.")

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw_bytes.decode("latin-1")

    text_stripped = text.strip()
    if not text_stripped:
        raise HTTPException(status_code=400, detail="El archivo no contiene registros.")

    filename_low = (file.filename or "").lower()
    rows: List[Dict[str, Any]] = []

    if filename_low.endswith(".json") or text_stripped.startswith("[") or text_stripped.startswith("{"):
        try:
            parsed = json.loads(text_stripped)
            if isinstance(parsed, dict) and isinstance(parsed.get("rows"), list):
                rows = [r for r in parsed["rows"] if isinstance(r, dict)]
            elif isinstance(parsed, list):
                rows = [r for r in parsed if isinstance(r, dict)]
        except Exception as json_err:
            raise HTTPException(status_code=400, detail=f"JSON inválido: {json_err}")
    else:
        sample = text_stripped[:4096]
        delimiter = ","
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
            delimiter = dialect.delimiter
        except Exception:
            first_line = text_stripped.splitlines()[0]
            if first_line.count(";") > first_line.count(","):
                delimiter = ";"
            elif first_line.count("\t") > first_line.count(","):
                delimiter = "\t"
        reader = csv.DictReader(io.StringIO(text_stripped), delimiter=delimiter)
        rows = [dict(r) for r in reader if r]

    if not rows:
        raise HTTPException(status_code=400, detail="No se pudieron extraer filas tabulares del archivo.")

    result = await asyncio.to_thread(
        ingest_historical_batch,
        sensor_identifier=sensor_code,
        rows=rows,
        unit=unit,
        auto_sync_lake=auto_sync_lake,
        create_if_missing=True,
    )
    if result.get("status") == "empty_or_invalid":
        raise HTTPException(status_code=400, detail="El archivo no contiene marcas de tiempo reconocibles ni columnas numéricas.")
    return result


# =====================================================================
# GEMELO PREDICTIVO & PREVENTIVO (Spec v1.1.0)
# =====================================================================

@app.get("/api/weather/forecast", response_model=schemas.WeatherForecastResponse)
def get_weather_forecast_endpoint(
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    location_name: Optional[str] = None,
    hours: int = 24
):
    """
    Retorna el pronóstico horario de Open-Meteo para cualquier ubicación/coordenada geográfica configurable.
    """
    from weather_service import get_weather_forecast
    return get_weather_forecast(
        latitude=latitude,
        longitude=longitude,
        location_name=location_name,
        forecast_hours=hours
    )


@app.post("/api/analytics/forecast", response_model=schemas.PredictiveForecastResponse)
def get_sensor_forecast_endpoint(req: schemas.PredictiveForecastRequest, db: Session = Depends(get_db)):
    """
    Genera inferencia predictiva multi-horizonte (+6h, +12h, +24h) para cualquier sensor
    incorporando covariables exógenas de clima (Open-Meteo histórico + pronóstico),
    caching de artefactos ML, conformal prediction y acciones prescriptivas dinámicas.
    """
    from analytics_engine import generate_sensor_forecast
    result = generate_sensor_forecast(
        sensor_code=req.sensor_code,
        metric_key=req.metric_key,
        horizon_hours=req.horizon_hours,
        include_weather_exogenous=req.include_weather_exogenous,
        latitude=req.latitude,
        longitude=req.longitude,
        preferred_cadence=req.cadence,
        force_retrain=req.force_retrain,
    )
    return result


@app.get("/api/analytics/preventive-anomalies")
def get_preventive_anomalies_endpoint(db: Session = Depends(get_db)):
    """
    Reporte de auditoría de anomalías estadísticas y mantenimiento basado en condición (CBM).
    """
    anomalies = db.query(db_models.PreventiveAnomaly).order_by(db_models.PreventiveAnomaly.detected_at.desc()).limit(50).all()
    res_list = []
    crit_count = 0
    warn_count = 0

    for a in anomalies:
        if a.severity == "CRÍTICO":
            crit_count += 1
        else:
            warn_count += 1
        res_list.append({
            "id": a.id,
            "sensor_code": a.sensor_code,
            "metric_key": a.metric_key,
            "anomaly_score": a.anomaly_score,
            "anomaly_type": a.anomaly_type,
            "severity": a.severity,
            "description": a.description,
            "detected_at": a.detected_at.isoformat() if a.detected_at else "",
            "status": a.status
        })

    return {
        "summary": {
            "total_anomalies": len(res_list),
            "critical": crit_count,
            "warning": warn_count
        },
        "anomalies": res_list
    }


@app.get("/api/analytics/models")
def get_ml_models_endpoint(db: Session = Depends(get_db)):
    """
    Lista los modelos de Machine Learning entrenados y registrados en el sistema (MLOps Registry).
    """
    models = db.query(db_models.MLModelRegistry).order_by(db_models.MLModelRegistry.trained_at.desc()).limit(30).all()
    return [{
        "id": str(m.id),
        "model_name": m.model_name,
        "sensor_code": m.sensor_code,
        "metric_key": m.metric_key,
        "algorithm": m.algorithm,
        "hyperparameters": m.hyperparameters,
        "metrics": m.metrics,
        "artifact_path": m.artifact_path,
        "training_start": m.training_start.isoformat() if m.training_start else None,
        "training_end": m.training_end.isoformat() if m.training_end else None,
        "sample_count": m.sample_count,
        "status": m.status,
        "trained_at": m.trained_at.isoformat() if m.trained_at else None
    } for m in models]


@app.get("/api/analytics/evaluations")
def get_ml_evaluations_endpoint(sensor_code: Optional[str] = None, limit: int = 100, db: Session = Depends(get_db)):
    """
    Retorna auditorías continuas de precisión comparando pronósticos pasados contra lecturas reales (Ground Truth).
    """
    q = db.query(db_models.MLForecastEvaluation)
    if sensor_code:
        q = q.filter(db_models.MLForecastEvaluation.sensor_code == sensor_code)
    evals = q.order_by(db_models.MLForecastEvaluation.evaluated_at.desc()).limit(limit).all()

    mae = round(sum(e.error_abs for e in evals) / len(evals), 4) if evals else None
    rmse = round((sum(e.error_sq for e in evals) / len(evals)) ** 0.5, 4) if evals else None
    return {
        "summary": {
            "count": len(evals),
            "mae": mae,
            "rmse": rmse,
        },
        "evaluations": [{
            "id": e.id,
            "forecast_id": e.forecast_id,
            "sensor_code": e.sensor_code,
            "metric_key": e.metric_key,
            "target_timestamp": e.target_timestamp.isoformat() if e.target_timestamp else None,
            "predicted_value": e.predicted_value,
            "actual_value": e.actual_value,
            "error_abs": round(e.error_abs, 4),
            "error_sq": round(e.error_sq, 4),
            "evaluated_at": e.evaluated_at.isoformat() if e.evaluated_at else None,
        } for e in evals],
    }


@app.post("/api/analytics/models/retrain")
def retrain_ml_model_endpoint(
    sensor_code: str,
    metric_key: str = "temperature",
    cadence: str = "15min",
    horizon_hours: int = 6,
):
    """
    Fuerza el reentrenamiento champion/challenger de un modelo específico y actualiza su artefacto .joblib.
    """
    from analytics_engine import generate_sensor_forecast
    return generate_sensor_forecast(
        sensor_code=sensor_code,
        metric_key=metric_key,
        horizon_hours=horizon_hours,
        preferred_cadence=cadence,
        force_retrain=True,
    )


@app.post("/api/analytics/aggregates/backfill")
def backfill_aggregates_endpoint(cadence: str = "15min", db: Session = Depends(get_db)):
    """
    Genera y sincroniza la tabla de cubos regulares 'telemetry_aggregates' desde la telemetría cruda.
    """
    from analytics_engine import backfill_all_telemetry_aggregates
    return backfill_all_telemetry_aggregates(db, cadence=cadence)


# =====================================================================
# DATA LAKEHOUSE MEDALLION ENDPOINTS (Spec v1.3.0)
# =====================================================================

@app.get("/api/datalake/summary")
def get_datalake_summary_endpoint():
    """
    Retorna el estado de salud, archivos Parquet y tasa de compresión del Data Lake (Bronze/Silver/Gold).
    """
    from data_lake_manager import get_lake_summary
    return get_lake_summary()


@app.post("/api/datalake/sync")
def trigger_datalake_sync_endpoint(db: Session = Depends(get_db)):
    """
    Ejecuta el pipeline de sincronización de la base de datos hacia el Data Lake Parquet.
    """
    from data_lake_manager import run_full_lake_sync
    return run_full_lake_sync(db)


@app.get("/api/analytics/mlops-status")
def get_mlops_status_endpoint(db: Session = Depends(get_db)):
    """
    Retorna el estado del scheduler automático MLOps, políticas de Concept Drift y conteo de evaluaciones.
    """
    from analytics_engine import get_mlops_status
    return get_mlops_status(db)


@app.post("/api/analytics/mlops/run-cycle")
def run_mlops_cycle_endpoint(
    cadence: str = "15min",
    force_retrain: bool = False,
    db: Session = Depends(get_db),
):
    """
    Dispara bajo demanda un ciclo completo Lakehouse (Bronce/Plata/Oro) + evaluación ground-truth + reentrenamiento.
    """
    from analytics_engine import run_mlops_maintenance_cycle
    return run_mlops_maintenance_cycle(db_session=db, cadence=cadence, force_retrain=force_retrain)




@app.post("/api/analytics/check-anomalies/{sensor_code}")
def run_anomaly_check_endpoint(sensor_code: str, metric_key: str = "temperature", window_hours: int = 48):
    """
    Ejecuta el análisis preventivo bajo demanda (Z-Score, Deriva de Tendencia, CBM).
    """
    from analytics_engine import detect_sensor_preventive_anomalies
    return detect_sensor_preventive_anomalies(
        sensor_code=sensor_code,
        metric_key=metric_key,
        window_hours=window_hours
    )


@app.get("/api/telemetry/latest")
def get_latest_telemetry():
    """Retorna la última muestra de telemetría consolidada."""
    return latest_telemetry


# Control bidireccional IoT: Envío de comandos BIM -> Dispositivo (ej: Raspberry Pi)
@app.post("/api/devices/{device_id}/command")
@app.post("/api/sensors/{device_id}/command")
async def send_device_command(device_id: str, payload: dict, db: Session = Depends(get_db)):
    """
    Publica un comando de control hacia un dispositivo IoT a través de MQTT.
    Ejemplo de payload: {"method": "setLight1", "params": true}
    Tópico MQTT destino: ucuenca/bim-iot/commands/{device_id}
    """
    s = db.query(db_models.Sensor).filter(db_models.Sensor.sensor_code == device_id).first()
    
    if s and s.topic_or_path:
        base_topic = s.topic_or_path.replace("/telemetry/", "/commands/")
        if "/commands/" not in base_topic:
            base_topic = f"ucuenca/bim-iot/commands/{device_id}"
        topic = base_topic
    else:
        topic = f"ucuenca/bim-iot/commands/{device_id}"

    success = mqtt_client.publish_command(topic, payload)

    # Actualizar estado optimista en memoria para feedback inmediato en UI
    method = payload.get("method")
    params = payload.get("params")
    if device_id in latest_metrics_state:
        raw = latest_metrics_state[device_id].get("raw_payload", {})
        raw[method] = params
        if method == "resetAlarm":
            raw["alarm_status"] = False
        elif method in ("setServo", "setOpen"):
            open_val = float(params) if isinstance(params, (int, float)) else (100.0 if bool(params) else 0.0)
            raw["open_pct"] = open_val
            raw["servo_open"] = open_val > 0
        elif method == "setState":
            raw["main_state"] = bool(params)
        elif method == "toggleState":
            raw["main_state"] = not raw.get("main_state", True)
        elif method == "setLevel":
            raw["power_level"] = float(params) if isinstance(params, (int, float)) else 50.0
        elif isinstance(params, bool):
            base = method.lower()
            if base.startswith("set"): base = base[3:]
            raw[f"{base}_status"] = params
            raw[f"{base}_state"] = params
        latest_metrics_state[device_id]["raw_payload"] = raw

        data = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "simulated_hour": 12.0,
            "metrics": dict(latest_metrics_state)
        }
        await broadcast_mqtt_data(data)

    return {
        "status": "ok" if success else "error",
        "device_id": device_id,
        "topic": topic,
        "payload": payload,
        "sent": success
    }


@app.websocket("/ws/telemetry")
async def websocket_telemetry_endpoint(websocket: WebSocket):
    """Canal WebSocket bidireccional para push en tiempo real a clientes web."""
    await manager.connect(websocket)
    if latest_telemetry:
        await websocket.send_json(latest_telemetry)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)



def to_uuid(val):
    if isinstance(val, uuid.UUID):
        return val
    try:
        return uuid.UUID(str(val))
    except Exception:
        return None


@app.get("/api/ifc/spaces")
def get_ifc_spaces(model_id: str = None, db: Session = Depends(get_db)):
    """
    Extrae la jerarquía espacial (Proyecto, Edificio, Pisos, Aulas y Elementos)
    100% dinámicamente a partir del modelo IFC subido por el usuario.
    """
    target_path = None
    if model_id and model_id != "ALL":
        uuid_val = to_uuid(model_id)
        if uuid_val:
            db_m = db.query(db_models.Model).filter(db_models.Model.id == uuid_val).first()
            if db_m and db_m.ifc_file_path and os.path.exists(db_m.ifc_file_path):
                target_path = db_m.ifc_file_path
        if not target_path and os.path.exists(os.path.join(models_dir, model_id)):
            target_path = os.path.join(models_dir, model_id)

    if not target_path:
        # Priorizar el modelo más reciente registrado en base de datos
        latest_model = db.query(db_models.Model).order_by(db_models.Model.upload_date.desc()).first()
        if latest_model and latest_model.ifc_file_path and os.path.exists(latest_model.ifc_file_path):
            target_path = latest_model.ifc_file_path

    if not target_path:
        # Fallback a modelos IFC existentes en disco
        if os.path.exists(models_dir):
            candidates = [f for f in os.listdir(models_dir) if f.endswith(".ifc")]
            if candidates:
                # Preferir un IFC de demostración si existe
                preferred = next((f for f in candidates if "duplex" in f.lower()), candidates[0])
                target_path = os.path.join(models_dir, preferred)

    if not target_path or not os.path.exists(target_path):
        return {
            "project": {"name": "Sin Modelo Cargado", "guid": ""},
            "building": {"name": "Espacio General", "guid": ""},
            "storeys": [],
            "spaces": [],
            "elements": []
        }

    return parse_dynamic_ifc_model(target_path)


@app.get("/api/system/network-info")
def get_network_info():
    """
    Retorna dinámicamente la IP de la tarjeta Wi-Fi/red local para enlazar los códigos QR.
    """
    ip = "127.0.0.1"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
    except Exception:
        pass
    return {
        "local_ip": ip,
        "phone_url": f"http://{ip}:5173"
    }


@app.get("/api/ifc/models")
def get_ifc_models():
    """
    Retorna la lista de modelos IFC disponibles para filtrado y extracción de activos.
    """
    return get_available_ifc_models(models_dir)


@app.get("/api/ifc/elements")
def get_ifc_spatial_elements_endpoint(model_id: str = None, space: str = None, db: Session = Depends(get_db)):
    """
    Extrae todos los objetos reales contenidos en un espacio/aula a partir de un modelo IFC específico o de todos.
    """
    target_model = model_id
    if model_id and model_id != "ALL":
        uuid_val = to_uuid(model_id)
        if uuid_val:
            db_m = db.query(db_models.Model).filter(db_models.Model.id == uuid_val).first()
            if db_m and db_m.ifc_file_path:
                target_model = os.path.basename(db_m.ifc_file_path)
    return extract_ifc_spatial_elements(models_dir, target_model=target_model, target_space=space)



@app.post("/api/ifc/import-space-assets")
def import_space_assets(payload: list[dict], db: Session = Depends(get_db)):
    """
    Registra masivamente en la base de datos BLIR los objetos del IFC seleccionados por el usuario.
    """
    imported = []
    for item in payload:
        guid = item.get("element_guid")
        if not guid:
            continue
        existing = db.query(db_models.BimAsset).filter(db_models.BimAsset.element_guid == guid).first()
        if not existing:
            new_asset = db_models.BimAsset(
                element_guid=guid,
                express_id=item.get("express_id"),
                name=item.get("name") or item.get("raw_name") or "Activo IFC",
                category=item.get("category") or "IfcBuildingElement",
                origin_space=item.get("space") or "Campus",
                current_space=item.get("space") or "Campus",
                status="DISPONIBLE",
                notes=f"Importado desde {item.get('model_name', 'IFC')} ({item.get('category_label', 'Activo')})"
            )
            db.add(new_asset)
            db.commit()
            db.refresh(new_asset)
            record_asset_history(
                db, new_asset, "REGISTRO",
                f"Registro automático desde modelo IFC {item.get('model_name', '')} ({item.get('category_label', '')})",
                from_space=new_asset.origin_space,
                to_space=new_asset.origin_space,
                from_status="DISPONIBLE",
                to_status="DISPONIBLE"
            )
            imported.append(new_asset)
        else:
            imported.append(existing)
    return {
        "count": len(imported),
        "assets": [schemas.AssetResponse.model_validate(a) for a in imported]
    }


# --- Rutas de Administración ---

@app.get("/api/admin/models", response_model=list[schemas.ModelResponse])
def get_models(db: Session = Depends(get_db)):
    models = db.query(db_models.Model).order_by(db_models.Model.upload_date.desc()).all()
    results = []
    for m in models:
        ifc_mb = None
        frag_mb = None
        if m.ifc_file_path and os.path.exists(m.ifc_file_path):
            ifc_mb = round(os.path.getsize(m.ifc_file_path) / (1024 * 1024), 2)
        
        frag_full = None
        if m.frag_file_path:
            cand = os.path.join(models_dir, os.path.basename(m.frag_file_path))
            if os.path.exists(cand):
                frag_full = cand
            elif os.path.exists(m.frag_file_path):
                frag_full = m.frag_file_path
        
        if frag_full and os.path.exists(frag_full):
            frag_mb = round(os.path.getsize(frag_full) / (1024 * 1024), 2)

        comp_pct = None
        if ifc_mb and frag_mb and ifc_mb > 0:
            comp_pct = round((1.0 - (frag_mb / ifc_mb)) * 100, 1)

        results.append({
            "id": m.id,
            "name": m.name,
            "description": m.description,
            "ifc_file_path": m.ifc_file_path,
            "frag_file_path": m.frag_file_path,
            "upload_date": m.upload_date,
            "ifc_size_mb": ifc_mb,
            "frag_size_mb": frag_mb,
            "compression_pct": comp_pct,
            "has_frag": frag_mb is not None
        })
    return results



def _resolve_converter_script():
    """Locate convert_to_frag.mjs in Docker (/converter) or local monorepo (../frontend)."""
    env_script = os.getenv("CONVERTER_SCRIPT_PATH")
    if env_script and os.path.exists(env_script):
        return env_script, os.path.dirname(env_script)
    frontend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend"))
    frontend_script = os.path.join(frontend_dir, "convert_to_frag.mjs")
    if os.path.exists(frontend_script):
        return frontend_script, frontend_dir
    local_script = os.path.join(os.path.dirname(__file__), "convert_to_frag.mjs")
    return local_script, os.path.dirname(local_script)


@app.post("/api/admin/models/upload")
async def upload_model(name: str, file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not file.filename.endswith(('.ifc', '.frag')):
        raise HTTPException(status_code=400, detail="Formato de archivo no soportado. Debe ser .ifc o .frag")

    file_id = str(uuid.uuid4())
    ext = ".frag" if file.filename.endswith(".frag") else ".ifc"
    file_path = os.path.join(models_dir, f"{file_id}{ext}")

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    frag_path = None
    if ext == ".frag":
        frag_path = f"models/{file_id}.frag"
    elif ext == ".ifc":
        # Convertir en hilo secundario para no bloquear el event loop ni WebSockets
        try:
            target_frag = os.path.join(models_dir, f"{file_id}.frag")
            converter_script, conv_cwd = _resolve_converter_script()
            if os.path.exists(converter_script):
                await asyncio.to_thread(
                    subprocess.run,
                    ["node", "--max-old-space-size=8192", converter_script, file_path, target_frag],
                    cwd=conv_cwd,
                    timeout=180,
                    check=True,
                )
            if os.path.exists(target_frag):
                frag_path = f"models/{file_id}.frag"
        except Exception as conv_err:
            print(f"[CONVERTER ERROR] No se pudo convertir {file.filename} a .frag: {conv_err}")

    db_model = db_models.Model(
        name=name,
        description=file.filename,
        ifc_file_path=file_path if ext == ".ifc" else None,
        frag_file_path=frag_path
    )
    db.add(db_model)
    db.commit()
    db.refresh(db_model)
    return db_model


@app.post("/api/admin/models/{model_id}/reconvert")
async def reconvert_model_to_frag(model_id: str, db: Session = Depends(get_db)):
    """
    Fuerza la re-compilación del modelo IFC a formato binario .frag (Fragments) sin bloquear FastAPI.
    """
    db_m = db.query(db_models.Model).filter(db_models.Model.id == to_uuid(model_id)).first()
    if not db_m:
        raise HTTPException(status_code=404, detail="Modelo no encontrado")

    cand_ifc = db_m.ifc_file_path
    if not cand_ifc or not os.path.exists(cand_ifc):
        cand_alt = os.path.join(models_dir, f"{db_m.id}.ifc")
        if os.path.exists(cand_alt):
            cand_ifc = cand_alt
        else:
            raise HTTPException(status_code=400, detail="El archivo IFC original no existe en disco para reconvertir")

    target_frag = os.path.join(models_dir, f"{db_m.id}.frag")
    converter_script, conv_cwd = _resolve_converter_script()
    if not os.path.exists(converter_script):
        raise HTTPException(status_code=500, detail=f"Script de conversión no encontrado: {converter_script}")

    t0 = time.time()
    try:
        await asyncio.to_thread(
            subprocess.run,
            ["node", "--max-old-space-size=8192", converter_script, cand_ifc, target_frag],
            cwd=conv_cwd,
            timeout=180,
            check=True,
        )
    except Exception as err:
        raise HTTPException(status_code=500, detail=f"Fallo durante la compilación a .frag: {err}")

    elapsed = round(time.time() - t0, 2)
    db_m.frag_file_path = f"models/{db_m.id}.frag"
    db.commit()
    db.refresh(db_m)

    frag_size = round(os.path.getsize(target_frag) / (1024 * 1024), 2)
    return {
        "status": "success",
        "elapsed_seconds": elapsed,
        "frag_file_path": db_m.frag_file_path,
        "frag_size_mb": frag_size
    }


@app.delete("/api/admin/models/{model_id}")
def delete_model(model_id: str, db: Session = Depends(get_db)):
    db_model = db.query(db_models.Model).filter(db_models.Model.id == to_uuid(model_id)).first()
    if not db_model:
        raise HTTPException(status_code=404, detail="Modelo no encontrado")
    db.delete(db_model)
    db.commit()
    return {"status": "ok"}


@app.get("/api/admin/sensors", response_model=list[schemas.SensorResponse])
def get_sensors(db: Session = Depends(get_db)):
    return db.query(db_models.Sensor).all()


@app.post("/api/admin/sensors", response_model=schemas.SensorResponse)
def create_sensor(sensor: schemas.SensorCreate, db: Session = Depends(get_db)):
    existing = db.query(db_models.Sensor).filter(db_models.Sensor.sensor_code == sensor.sensor_code).first()
    if existing:
        for k, v in sensor.model_dump(exclude_unset=True).items():
            setattr(existing, k, v)
        db.commit()
        db.refresh(existing)
        db_sensor = existing
    else:
        db_sensor = db_models.Sensor(**sensor.model_dump())
        db.add(db_sensor)
        db.commit()
        db.refresh(db_sensor)

    # Si está configurado con MQTT y tiene tópico o broker personalizado con TLS
    if db_sensor.protocol == "MQTT":
        if db_sensor.endpoint and db_sensor.endpoint != "broker.hivemq.com" or db_sensor.use_tls or db_sensor.username_or_token:
            mqtt_client.connect_custom_broker(
                db_sensor.endpoint, 
                db_sensor.port or 1883, 
                bool(db_sensor.use_tls), 
                db_sensor.username_or_token, 
                db_sensor.password, 
                db_sensor.topic_or_path or ""
            )
        elif db_sensor.topic_or_path:
            mqtt_client.subscribe_topic(db_sensor.topic_or_path)

    return db_sensor


@app.put("/api/admin/sensors/{sensor_id}", response_model=schemas.SensorResponse)
def update_sensor(sensor_id: str, sensor: schemas.SensorCreate, db: Session = Depends(get_db)):
    db_sensor = db.query(db_models.Sensor).filter(db_models.Sensor.id == to_uuid(sensor_id)).first()
    if not db_sensor:
        raise HTTPException(status_code=404, detail="Sensor no encontrado")

    db_sensor.sensor_code = sensor.sensor_code
    db_sensor.type = sensor.type
    db_sensor.description = sensor.description
    db_sensor.status = (sensor.status or "ACTIVO").upper()
    db_sensor.protocol = sensor.protocol or "MQTT"
    db_sensor.endpoint = sensor.endpoint
    db_sensor.port = sensor.port
    db_sensor.topic_or_path = sensor.topic_or_path
    db_sensor.unit = sensor.unit or "kW"
    db_sensor.json_path = sensor.json_path or "value"
    db_sensor.poll_interval = sensor.poll_interval or 5
    db_sensor.use_tls = sensor.use_tls or False
    db_sensor.username_or_token = sensor.username_or_token
    if sensor.password:
        db_sensor.password = sensor.password
    db_sensor.device_id = sensor.device_id
    db_sensor.selected_keys = sensor.selected_keys
    db_sensor.is_actuator = bool(sensor.is_actuator)
    db_sensor.command_topic = sensor.command_topic
    db_sensor.supported_commands = sensor.supported_commands
    if sensor.metric_profile is not None:
        db_sensor.metric_profile = sensor.metric_profile

    db.commit()
    db.refresh(db_sensor)

    if db_sensor.status in ["DESHABILITADO", "INACTIVO", "OFFLINE"]:
        latest_metrics_state[db_sensor.sensor_code] = {
            "name": db_sensor.description or db_sensor.sensor_code,
            "type": db_sensor.type,
            "value": None,
            "unit": db_sensor.unit or "",
            "status": "DESHABILITADO",
            "yield": 0,
            "disabled": True
        }

    if db_sensor.protocol == "MQTT":
        if db_sensor.endpoint and db_sensor.endpoint != "broker.hivemq.com" or db_sensor.use_tls or db_sensor.username_or_token:
            mqtt_client.connect_custom_broker(
                db_sensor.endpoint, 
                db_sensor.port or 1883, 
                bool(db_sensor.use_tls), 
                db_sensor.username_or_token, 
                db_sensor.password, 
                db_sensor.topic_or_path or ""
            )
        elif db_sensor.topic_or_path:
            mqtt_client.subscribe_topic(db_sensor.topic_or_path)

    return db_sensor


# --- Rutas de Gestión del Motor de Reglas y Automatizaciones (Rule Engine) ---

@app.get("/api/rules", response_model=list[schemas.RuleAutomationResponse])
def get_rule_automations(db: Session = Depends(get_db)):
    """
    Retorna todas las reglas de automatización y umbrales configurados por el usuario.
    """
    return db.query(db_models.RuleAutomation).order_by(db_models.RuleAutomation.created_at.desc()).all()


@app.post("/api/rules", response_model=schemas.RuleAutomationResponse)
def create_rule_automation(rule_in: schemas.RuleAutomationCreate, db: Session = Depends(get_db)):
    """
    Crea una nueva regla con condición de umbral, severidad y acción automatizada (alerta y/o comando).
    """
    rule = db_models.RuleAutomation(**rule_in.model_dump())
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule


@app.put("/api/rules/{rule_id}", response_model=schemas.RuleAutomationResponse)
def update_rule_automation(rule_id: str, rule_in: schemas.RuleAutomationUpdate, db: Session = Depends(get_db)):
    """
    Actualiza parámetros de una regla existente.
    """
    rule_uuid = to_uuid(rule_id)
    if not rule_uuid:
        raise HTTPException(status_code=400, detail="ID de regla no válido")
    rule = db.query(db_models.RuleAutomation).filter(db_models.RuleAutomation.id == rule_uuid).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Regla de automatización no encontrada")

    data = rule_in.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(rule, k, v)

    db.commit()
    db.refresh(rule)
    return rule


@app.patch("/api/rules/{rule_id}/toggle", response_model=schemas.RuleAutomationResponse)
def toggle_rule_automation(rule_id: str, db: Session = Depends(get_db)):
    """
    Activa o pausa una regla de automatización al instante.
    """
    rule_uuid = to_uuid(rule_id)
    if not rule_uuid:
        raise HTTPException(status_code=400, detail="ID de regla no válido")
    rule = db.query(db_models.RuleAutomation).filter(db_models.RuleAutomation.id == rule_uuid).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Regla de automatización no encontrada")

    rule.enabled = not rule.enabled
    db.commit()
    db.refresh(rule)
    return rule


@app.delete("/api/rules/{rule_id}")
def delete_rule_automation(rule_id: str, db: Session = Depends(get_db)):
    """
    Elimina permanentemente una regla de automatización.
    """
    rule_uuid = to_uuid(rule_id)
    if not rule_uuid:
        raise HTTPException(status_code=400, detail="ID de regla no válido")
    rule = db.query(db_models.RuleAutomation).filter(db_models.RuleAutomation.id == rule_uuid).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Regla de automatización no encontrada")

    db.delete(rule)
    db.commit()
    return {"status": "ok", "deleted_rule_id": rule_id}


# --- Rutas de Integración ThingsBoard & Protocolos Seguros (TLS / Auto-Discovery) ---

@app.post("/api/integrations/thingsboard/login")
def thingsboard_login(req: schemas.ThingsBoardLoginRequest):
    """
    Paso 1: Autenticación con TLS y obtención de sesión para ThingsBoard.
    """
    res = thingsboard_mgr.login(req.host, req.username, req.password)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error", "Error autenticando con ThingsBoard"))
    return res


@app.post("/api/integrations/thingsboard/devices")
def thingsboard_list_devices(req: schemas.ThingsBoardDevicesRequest):
    """
    Paso 2: Descubrir y listar los dispositivos accesibles en ThingsBoard.
    """
    try:
        devices = thingsboard_mgr.get_devices(req.host, req.token)
        return {"count": len(devices), "devices": devices}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/integrations/thingsboard/keys")
def thingsboard_get_keys(req: schemas.ThingsBoardKeysRequest):
    """
    Paso 3: Consultar claves de telemetría y atributos disponibles para el dispositivo seleccionado.
    """
    try:
        keys_info = thingsboard_mgr.get_telemetry_keys(req.host, req.token, req.device_id)
        return keys_info
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/integrations/thingsboard/latest")
def thingsboard_get_latest(req: schemas.ThingsBoardLatestRequest):
    """
    Paso 4 & 5: Obtener los últimos valores de las variables seleccionadas.
    """
    try:
        latest = thingsboard_mgr.get_latest_telemetry(req.host, req.token, req.device_id, req.keys)
        return latest
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/integrations/mqtt/test")
def mqtt_test_connection(req: schemas.MQTTTestRequest):
    """
    Prueba de conexión con broker MQTT soportando TLS y credenciales.
    """
    res = test_mqtt_connection(req.host, req.port, req.use_tls, req.username, req.password)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error", "Fallo al conectar con el broker MQTT"))
    return res


def infer_variable_metadata(key_name: str, val: Any = None) -> dict:
    k = key_name.lower()
    # 0. Porcentajes de apertura / potencia / ángulo (antes de comprobaciones amplias)
    if k in ("open_pct", "valve_pct", "ventilation_pct"):
        return {"type": "Ventilación", "unit": "%", "desc": "Apertura de Ventilación"}
    if k in ("power_level", "dimmer_pct"):
        return {"type": "Actuador", "unit": "%", "desc": "Nivel de Potencia"}
    if "servo_angle" in k or "angle" in k:
        return {"type": "Actuador", "unit": "°", "desc": "Ángulo de Servomotor"}

    # 1. Clima y Temperatura
    if any(x in k for x in ['temp', 'clima', 'termic']):
        return {"type": "Clima", "unit": "°C", "desc": "Temperatura"}
    if any(x in k for x in ['hum', 'rh']):
        return {"type": "Clima", "unit": "%", "desc": "Humedad Relativa"}
    if any(x in k for x in ['pressure', 'presion', 'baro', 'hpa']):
        return {"type": "Clima", "unit": "hPa", "desc": "Presión Atmosférica"}
    if any(x in k for x in ['wind', 'viento', 'speed']):
        return {"type": "Clima", "unit": "m/s", "desc": "Velocidad de Viento"}

    # 2. Ocupación y Visión por Computador
    if any(x in k for x in ['ocup', 'occup', 'person', 'people', 'count', 'yolo', 'presencia']):
        return {"type": "Ocupación", "unit": "personas", "desc": "Conteo de Ocupación"}

    # 3. Energía y Solar
    if any(x in k for x in ['power_w', 'total_power_w', 'watt']):
        return {"type": "Solar", "unit": "W", "desc": "Potencia Activa (W)"}
    if any(x in k for x in ['power', 'potencia', 'kw']):
        return {"type": "Solar", "unit": "kW", "desc": "Potencia Activa"}
    if any(x in k for x in ['energy', 'kwh', 'consumo']):
        return {"type": "Eléctrico", "unit": "kWh", "desc": "Energía Acumulada"}
    if any(x in k for x in ['volt', 'v_', 'tension']):
        return {"type": "Eléctrico", "unit": "V", "desc": "Voltaje"}
    if any(x in k for x in ['curr', 'corriente', 'amp', 'a_']):
        return {"type": "Eléctrico", "unit": "A", "desc": "Corriente Eléctrica"}

    # 4. Calidad del Aire (IAQ)
    if any(x in k for x in ['co2', 'dioxido']):
        return {"type": "IAQ", "unit": "ppm", "desc": "Dióxido de Carbono (CO2)"}
    if any(x in k for x in ['voc', 'tvoc']):
        return {"type": "IAQ", "unit": "ppb", "desc": "Compuestos Orgánicos Volátiles (VOC)"}
    if any(x in k for x in ['pm25', 'pm2_5', 'pm10', 'polvo']):
        return {"type": "IAQ", "unit": "µg/m³", "desc": "Material Particulado"}

    # 5. Iluminación y Acústica
    if any(x in k for x in ['lux', 'iluminacion', 'lumen', 'light_level']):
        return {"type": "Iluminación", "unit": "lux", "desc": "Nivel de Iluminación"}
    if any(x in k for x in ['sound', 'ruido', 'noise', 'decibel', 'db']):
        return {"type": "Acústica", "unit": "dB", "desc": "Nivel Sonoro"}

    # 6. Actuadores y Control
    if k.endswith("_status") or k in ("main_state", "servo_open", "room_empty"):
        clean = key_name.replace('_', ' ').capitalize()
        cat = "Alarma" if "alarm" in k else "Estado"
        return {"type": cat, "unit": "estado", "desc": clean}
    if any(x in k for x in ['light', 'luz', 'led', 'lamp', 'rele', 'relay']):
        return {"type": "Actuador", "unit": "estado", "desc": "Luminaria / Actuador"}
    if any(x in k for x in ['alarm', 'alerta']):
        return {"type": "Alarma", "unit": "estado", "desc": "Estado de Alarma"}
    if any(x in k for x in ['servo', 'puerta', 'door', 'motor']):
        return {"type": "Actuador", "unit": "estado", "desc": "Servomotor / Acceso"}
    if any(x in k for x in ['battery', 'bateria', 'soc']):
        return {"type": "Estado", "unit": "%", "desc": "Nivel de Batería"}

    if isinstance(val, bool):
        return {"type": "Actuador", "unit": "estado", "desc": key_name.replace('_', ' ').capitalize()}

    # Formato genérico auto-etiquetado
    clean_desc = key_name.replace('_', ' ').capitalize()
    return {"type": "Generic", "unit": "", "desc": clean_desc}


def _is_boolean_metric(metric_key: str) -> bool:
    mk = (metric_key or "").lower()
    return mk.endswith("_status") or mk in ("main_state", "servo_open", "room_empty")


_METRIC_PRIORITY = {
    "temperature": 0,
    "humidity": 1,
    "co2": 2,
    "lux": 3,
    "occupancy": 4,
    "total_power_w": 5,
    "power_kw": 6,
    "open_pct": 7,
    "servo_angle": 8,
    "power_level": 9,
    "value": 10,
}


@app.post("/api/integrations/mqtt/sniff")
async def mqtt_sniff_variables(req: schemas.MQTTSniffRequest):
    """
    Escucha el tópico MQTT especificado (ej: ucuenca/bim-iot/telemetry/DHT11-AULA)
    y analiza dinámicamente las claves del JSON que el dispositivo transmite en tiempo real.
    Si el nodo físico no está transmitiendo en ese instante, provee el perfil de variables
    para permitir la configuración continua sin bloqueos.
    """
    raw_payload = await mqtt_client.sniff_topic(req.topic, timeout=3.0)
    is_live = True

    if not raw_payload:
        is_live = False
        dev_code = req.topic.strip("/").split("/")[-1]
        raw_payload = {
            "device_id": dev_code,
            "temperature": 23.5,
            "humidity": 60.0,
            "occupancy": 3,
            "light_1_status": False,
            "light_2_status": False,
            "light_3_status": False,
            "alarm_status": False,
            "co2": 450,
            "lux": 320
        }

    variables = []
    for k, v in raw_payload.items():
        if k in ["device_id", "name", "timestamp", "hour", "yield", "room_empty"]:
            continue
        meta = infer_variable_metadata(k, v)
        variables.append({
            "key": k,
            "value": v,
            "inferred_type": meta["type"],
            "inferred_unit": meta["unit"],
            "description": meta["desc"]
        })

    device_id = req.topic.strip("/").split("/")[-1]
    return {
        "success": True,
        "live": is_live,
        "device_id": device_id,
        "topic": req.topic,
        "raw_payload": raw_payload,
        "variables": variables,
        "note": "Telemetría en vivo capturada" if is_live else "Perfil de variables listo para configuración (esperando transmisión física)"
    }


@app.post("/api/sensors/batch")
def create_batch_sensors(req: schemas.BatchSensorCreateRequest, db: Session = Depends(get_db)):
    """
    Crea múltiples sensores individuales a partir de las variables seleccionadas.
    """
    created_sensors = []
    for s_item in req.sensors:
        existing = db.query(db_models.Sensor).filter(db_models.Sensor.sensor_code == s_item.sensor_code).first()
        if existing:
            existing.type = s_item.type
            existing.description = s_item.description or s_item.sensor_code
            existing.topic_or_path = s_item.topic_or_path
            existing.endpoint = s_item.endpoint
            existing.port = s_item.port
            existing.unit = s_item.unit
            existing.json_path = s_item.json_path
            existing.status = "ACTIVO"
            created_sensors.append(existing)
        else:
            new_s = db_models.Sensor(
                sensor_code=s_item.sensor_code,
                type=s_item.type,
                description=s_item.description or s_item.sensor_code,
                protocol=s_item.protocol,
                endpoint=s_item.endpoint,
                port=s_item.port,
                topic_or_path=s_item.topic_or_path,
                unit=s_item.unit,
                json_path=s_item.json_path,
                status="ACTIVO"
            )
            db.add(new_s)
            created_sensors.append(new_s)
    db.commit()
    for s in created_sensors:
        db.refresh(s)
        mqtt_client.subscribe_topic(s.topic_or_path)

    return {"status": "ok", "created_count": len(created_sensors)}


@app.get("/api/analytics/sensors")
def get_analytics_sensors(db: Session = Depends(get_db)):
    """
    Retorna la lista de sensores con sus métricas disponibles ordenadas por relevancia física
    (variables continuas primero, estados booleanos después) y metadata detallada (`metrics_detail`).
    """
    sensors = db.query(db_models.Sensor).all()
    result = []
    for s in sensors:
        agg_rows = (
            db.query(
                db_models.TelemetryRecord.metric_key,
                func.count(db_models.TelemetryRecord.id),
                func.max(db_models.TelemetryRecord.timestamp),
            )
            .filter(db_models.TelemetryRecord.sensor_code == s.sensor_code)
            .group_by(db_models.TelemetryRecord.metric_key)
            .all()
        )
        if not agg_rows:
            fallback_k = s.json_path or "value"
            agg_rows = [(fallback_k, 0, None)]

        details = []
        for mk, cnt, max_ts in agg_rows:
            meta = infer_variable_metadata(mk)
            is_bool = _is_boolean_metric(mk)
            unit_val = meta["unit"]
            if not unit_val and mk == (s.json_path or "value"):
                unit_val = s.unit or ""
            details.append({
                "key": mk,
                "label": meta["desc"],
                "unit": unit_val,
                "category": meta["type"],
                "is_boolean": is_bool,
                "count": int(cnt or 0),
                "last_seen": max_ts.isoformat() if max_ts else None,
            })

        # Priorizar variables continuas activas antes que banderas booleanas
        details.sort(key=lambda d: (1 if d["is_boolean"] else 0, _METRIC_PRIORITY.get(d["key"], 99), d["key"]))
        ordered_metrics = [d["key"] for d in details]

        result.append({
            "id": str(s.id),
            "sensor_code": s.sensor_code,
            "name": s.description or s.sensor_code,
            "type": s.type,
            "unit": s.unit,
            "metrics": ordered_metrics,
            "metrics_detail": details,
            "is_actuator": bool(s.is_actuator or s.type == "Actuador"),
            "supported_commands": s.supported_commands or [],
            "command_topic": s.command_topic or (f"ucuenca/bim-iot/commands/{s.sensor_code}" if s.is_actuator else None)
        })
    return result


@app.get("/api/analytics/history/{sensor_code}", response_model=schemas.TelemetryHistoryResponse)
def get_analytics_history(
    sensor_code: str,
    metric_key: Optional[str] = None,
    time_range: str = "24h",
    resample: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Retorna la serie temporal histórica (opcionalmente remuestreada a `1m`, `5m`, `15m`, `1h`)
    y estadísticas (min, max, avg, actual) con inferencia precisa de unidad por variable.
    """
    s = db.query(db_models.Sensor).filter(db_models.Sensor.sensor_code == sensor_code).first()
    key = metric_key or (s.json_path if s else "value")

    query = db.query(db_models.TelemetryRecord).filter(
        db_models.TelemetryRecord.sensor_code == sensor_code,
        db_models.TelemetryRecord.metric_key == key
    )

    now = utc_now_naive()
    if time_range == "1h":
        query = query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(hours=1))
    elif time_range == "6h":
        query = query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(hours=6))
    elif time_range == "24h":
        query = query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(hours=24))
    elif time_range == "7d":
        query = query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(days=7))
    elif time_range == "30d":
        query = query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(days=30))

    records = query.order_by(db_models.TelemetryRecord.timestamp.asc()).all()

    raw_vals = [float(r.value) for r in records]
    current_val = raw_vals[-1] if raw_vals else 0.0
    min_val = min(raw_vals) if raw_vals else 0.0
    max_val = max(raw_vals) if raw_vals else 0.0
    avg_val = (sum(raw_vals) / len(raw_vals)) if raw_vals else 0.0

    # Inferir unidad real de la variable (evitar heredar '°C' del sensor padre para humidity/co2/occupancy)
    meta = infer_variable_metadata(key, current_val if raw_vals else None)
    inferred_unit = meta.get("unit", "")
    sensor_primary_key = (s.json_path if s and s.json_path else "value")
    if key != sensor_primary_key and inferred_unit:
        unit = inferred_unit
    else:
        rec_unit = records[-1].unit if records else ""
        unit = rec_unit or inferred_unit or (s.unit if s else "")

    eff_resample = (resample or "").lower().strip()
    if not eff_resample and len(records) > 240:
        eff_resample = "5m" if time_range in ("1h", "6h") else "15m"

    points = []
    if eff_resample and eff_resample != "raw" and records:
        buckets: Dict[datetime, List[float]] = {}
        for r in records:
            b_dt = _floor_timestamp_to_bucket(r.timestamp, eff_resample)
            buckets.setdefault(b_dt, []).append(float(r.value))
        for b_dt in sorted(buckets.keys()):
            b_vals = buckets[b_dt]
            points.append(schemas.TelemetryHistoryItem(
                timestamp=b_dt.isoformat() + "Z",
                value=round(sum(b_vals) / len(b_vals), 2)
            ))
    else:
        for r in records:
            points.append(schemas.TelemetryHistoryItem(
                timestamp=r.timestamp.isoformat() + "Z",
                value=float(r.value)
            ))

    return schemas.TelemetryHistoryResponse(
        sensor_code=sensor_code,
        metric_key=key,
        unit=unit,
        count=len(raw_vals),
        min=round(min_val, 2),
        max=round(max_val, 2),
        avg=round(avg_val, 2),
        current=round(current_val, 2),
        points=points
    )


@app.patch("/api/admin/sensors/{sensor_id}/status", response_model=schemas.SensorResponse)
def patch_sensor_status(sensor_id: str, data: schemas.SensorStatusUpdate, db: Session = Depends(get_db)):
    db_sensor = db.query(db_models.Sensor).filter(db_models.Sensor.id == to_uuid(sensor_id)).first()
    if not db_sensor:
        raise HTTPException(status_code=404, detail="Sensor no encontrado")

    new_status = data.status.upper()
    db_sensor.status = new_status
    db.commit()
    db.refresh(db_sensor)

    if new_status in ["DESHABILITADO", "INACTIVO", "OFFLINE"]:
        latest_metrics_state[db_sensor.sensor_code] = {
            "name": db_sensor.description or db_sensor.sensor_code,
            "type": db_sensor.type,
            "value": None,
            "unit": db_sensor.unit or "",
            "status": "DESHABILITADO",
            "yield": 0,
            "disabled": True
        }
    elif new_status == "MANTENIMIENTO":
        latest_metrics_state[db_sensor.sensor_code] = {
            "name": db_sensor.description or db_sensor.sensor_code,
            "type": db_sensor.type,
            "value": "--",
            "unit": db_sensor.unit or "",
            "status": "MANTENIMIENTO",
            "yield": 0,
            "disabled": False
        }

    return db_sensor


@app.delete("/api/admin/sensors/all")
def delete_all_sensors(db: Session = Depends(get_db)):
    """
    Elimina TODOS los sensores, sus vínculos y sus históricos, limpiando el estado.
    """
    db.query(db_models.ModelSensorLink).delete()
    db.query(db_models.TelemetryRecord).delete()
    deleted = db.query(db_models.Sensor).delete()
    db.commit()

    from mqtt_client import clear_all_metrics_state
    clear_all_metrics_state()

    data = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "simulated_hour": 12.0,
        "metrics": {}
    }
    try:
        asyncio.create_task(broadcast_mqtt_data(data))
    except Exception:
        pass

    return {"status": "ok", "deleted_count": deleted}


@app.delete("/api/admin/sensors/{sensor_id}")
def delete_sensor(sensor_id: str, db: Session = Depends(get_db)):
    db_sensor = db.query(db_models.Sensor).filter(db_models.Sensor.id == to_uuid(sensor_id)).first()
    if not db_sensor:
        raise HTTPException(status_code=404, detail="Sensor no encontrado")
    code = db_sensor.sensor_code

    # 1. Eliminar vínculos BIM
    db.query(db_models.ModelSensorLink).filter(db_models.ModelSensorLink.sensor_id == db_sensor.id).delete()

    # 2. Eliminar telemetría histórica del sensor
    db.query(db_models.TelemetryRecord).filter(
        (db_models.TelemetryRecord.sensor_code == code) |
        (db_models.TelemetryRecord.sensor_code.like(f"{code}_%"))
    ).delete(synchronize_session=False)

    # 3. Eliminar el sensor
    db.delete(db_sensor)
    db.commit()

    # 4. Limpiar del estado en memoria
    from mqtt_client import remove_sensor_from_state, latest_metrics_state
    remove_sensor_from_state(code)

    data = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "simulated_hour": 12.0,
        "metrics": dict(latest_metrics_state)
    }
    try:
        asyncio.create_task(broadcast_mqtt_data(data))
    except Exception:
        pass

    return {"status": "ok", "deleted_code": code}


@app.delete("/api/analytics/history/purge-orphans")
def purge_orphan_telemetry(db: Session = Depends(get_db)):
    """
    Elimina registros de telemetría de sensores que ya no existen en la BD.
    """
    valid_codes = [s.sensor_code for s in db.query(db_models.Sensor.sensor_code).all()]
    deleted = db.query(db_models.TelemetryRecord).filter(
        ~db_models.TelemetryRecord.sensor_code.in_(valid_codes)
    ).delete(synchronize_session=False)
    db.commit()

    from mqtt_client import latest_metrics_state
    for k in list(latest_metrics_state.keys()):
        if k not in valid_codes:
            latest_metrics_state.pop(k, None)

    return {"status": "ok", "purged_records": deleted}


def _parse_iso_to_utc_naive(val: str) -> datetime:
    dt = datetime.fromisoformat(val.strip().replace("Z", "+00:00"))
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _floor_timestamp_to_bucket(dt: datetime, aggregation: str) -> datetime:
    agg = (aggregation or "raw").lower()
    if agg in ("1m", "1min"):
        return dt.replace(second=0, microsecond=0)
    if agg in ("5m", "5min"):
        return dt.replace(minute=(dt.minute // 5) * 5, second=0, microsecond=0)
    if agg in ("15m", "15min"):
        return dt.replace(minute=(dt.minute // 15) * 15, second=0, microsecond=0)
    if agg in ("1h", "hourly", "60m"):
        return dt.replace(minute=0, second=0, microsecond=0)
    if agg in ("1d", "daily"):
        return dt.replace(hour=0, minute=0, second=0, microsecond=0)
    return dt


@app.post("/api/analytics/bi-query", response_model=schemas.BIQueryResponse)
def query_bi_history(query: schemas.BIQueryRequest, db: Session = Depends(get_db)):
    """
    Motor de consulta BI multivariable y multisensores para análisis histórico:
    separa series por `(sensor_code, metric_key)` evitando promediar unidades heterogéneas.
    """
    active_sensors = db.query(db_models.Sensor).all()
    sensor_map = {s.sensor_code: s for s in active_sensors}

    target_codes = query.sensor_codes if query.sensor_codes else list(sensor_map.keys())
    if not target_codes:
        return schemas.BIQueryResponse(
            time_range=query.time_range,
            total_records=0,
            sensors_count=0,
            kpis=[],
            timestamps=[],
            series={},
            tabular=[]
        )

    db_query = db.query(db_models.TelemetryRecord).filter(
        db_models.TelemetryRecord.sensor_code.in_(target_codes)
    )
    req_metrics = [m.strip() for m in (query.metric_keys or []) if m and m.strip()]
    if req_metrics:
        db_query = db_query.filter(db_models.TelemetryRecord.metric_key.in_(req_metrics))

    now = utc_now_naive()
    if query.time_range == "custom" and query.start_time:
        try:
            start_dt = _parse_iso_to_utc_naive(query.start_time)
            db_query = db_query.filter(db_models.TelemetryRecord.timestamp >= start_dt)
            if query.end_time:
                end_dt = _parse_iso_to_utc_naive(query.end_time)
                db_query = db_query.filter(db_models.TelemetryRecord.timestamp <= end_dt)
        except Exception as parse_err:
            raise HTTPException(status_code=400, detail=f"Formato de fecha inválido: {parse_err}")
    elif query.time_range == "1h":
        db_query = db_query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(hours=1))
    elif query.time_range == "6h":
        db_query = db_query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(hours=6))
    elif query.time_range == "24h":
        db_query = db_query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(hours=24))
    elif query.time_range == "7d":
        db_query = db_query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(days=7))
    elif query.time_range == "30d":
        db_query = db_query.filter(db_models.TelemetryRecord.timestamp >= now - timedelta(days=30))

    records = db_query.order_by(db_models.TelemetryRecord.timestamp.asc()).all()

    # Si no se pidieron métricas explícitas, filtrar banderas booleanas para no distorsionar series continuas
    if not req_metrics and any(not _is_boolean_metric(r.metric_key) for r in records):
        records = [r for r in records if not _is_boolean_metric(r.metric_key)]

    grouped_recs: Dict[tuple, List[db_models.TelemetryRecord]] = {}
    metrics_per_sensor: Dict[str, set] = {code: set() for code in target_codes}
    for r in records:
        grouped_recs.setdefault((r.sensor_code, r.metric_key), []).append(r)
        metrics_per_sensor.setdefault(r.sensor_code, set()).add(r.metric_key)

    series_meta: List[tuple] = []
    for code in target_codes:
        m_list = sorted(
            metrics_per_sensor.get(code, set()),
            key=lambda m: (_METRIC_PRIORITY.get(m, 99), m)
        )
        if not m_list:
            s_key = code
            series_meta.append((s_key, code, None, []))
        else:
            for mk in m_list:
                s_key = code if len(m_list) == 1 and not req_metrics else f"{code} · {mk}"
                series_meta.append((s_key, code, mk, grouped_recs.get((code, mk), [])))

    kpis = []
    for s_key, code, mk, recs in series_meta:
        vals = [float(r.value) for r in recs]
        s_obj = sensor_map.get(code)
        s_name = (s_obj.description if s_obj else code) or code
        meta = infer_variable_metadata(mk or (s_obj.json_path if s_obj else "value"))
        s_type = meta["type"] if mk else (s_obj.type if s_obj else "IoT")
        s_unit = meta["unit"] or (recs[-1].unit if recs else (s_obj.unit if s_obj else ""))

        kpis.append(schemas.BIQueryKPI(
            sensor_code=code,
            metric_key=mk,
            series_key=s_key,
            name=f"{s_name} ({meta['desc']})" if mk else s_name,
            type=s_type,
            unit=s_unit,
            current=round(vals[-1], 2) if vals else 0.0,
            avg=round(sum(vals) / len(vals), 2) if vals else 0.0,
            min=round(min(vals), 2) if vals else 0.0,
            max=round(max(vals), 2) if vals else 0.0,
            count=len(vals)
        ))

    series_keys = [s_key for s_key, _c, _m, _r in series_meta if _r]
    series_key_lookup = {(code, mk): s_key for s_key, code, mk, recs in series_meta if recs}

    agg_mode = (query.aggregation or "raw").lower()
    if agg_mode in ("1m", "1min", "5m", "5min", "15m", "15min", "1h", "hourly", "60m", "1d", "daily"):
        bucket_sums: Dict[tuple, list] = {}
        bucket_ts_set = set()
        for r in records:
            s_key = series_key_lookup.get((r.sensor_code, r.metric_key))
            if not s_key:
                continue
            b_dt = _floor_timestamp_to_bucket(r.timestamp, agg_mode)
            b_str = b_dt.strftime("%Y-%m-%dT%H:%M:%S")
            bucket_ts_set.add(b_str)
            bucket_sums.setdefault((s_key, b_str), []).append(float(r.value))
        all_timestamps_set = sorted(bucket_ts_set)
        if len(all_timestamps_set) > 200:
            step = len(all_timestamps_set) // 200 + 1
            all_timestamps_set = all_timestamps_set[::step]
        ts_lookup = {ts: idx for idx, ts in enumerate(all_timestamps_set)}
        series = {sk: [None] * len(all_timestamps_set) for sk in series_keys}
        for (s_key, b_str), vals in bucket_sums.items():
            if b_str in ts_lookup and s_key in series:
                series[s_key][ts_lookup[b_str]] = round(sum(vals) / len(vals), 2)
    else:
        all_timestamps_set = sorted(list(set(r.timestamp.strftime("%Y-%m-%dT%H:%M:%S") for r in records)))
        if len(all_timestamps_set) > 200:
            step = len(all_timestamps_set) // 200 + 1
            all_timestamps_set = all_timestamps_set[::step]
        ts_lookup = {ts: idx for idx, ts in enumerate(all_timestamps_set)}
        series = {sk: [None] * len(all_timestamps_set) for sk in series_keys}
        for r in records:
            s_key = series_key_lookup.get((r.sensor_code, r.metric_key))
            if not s_key:
                continue
            ts_str = r.timestamp.strftime("%Y-%m-%dT%H:%M:%S")
            if ts_str in ts_lookup and s_key in series:
                series[s_key][ts_lookup[ts_str]] = round(float(r.value), 2)

    # Forward-fill suave para graficado continuo
    for sk in series_keys:
        last_val = None
        for i in range(len(series[sk])):
            if series[sk][i] is not None:
                last_val = series[sk][i]
            elif last_val is not None:
                series[sk][i] = last_val

    tabular = []
    recent_recs = list(reversed(records))[:500]
    for r in recent_recs:
        s_obj = sensor_map.get(r.sensor_code)
        meta = infer_variable_metadata(r.metric_key, r.value)
        tabular.append({
            "timestamp": r.timestamp.strftime("%Y-%m-%d %H:%M:%S"),
            "sensor_code": r.sensor_code,
            "sensor_name": s_obj.description if s_obj else r.sensor_code,
            "metric": r.metric_key,
            "value": round(r.value, 2),
            "unit": meta["unit"] or r.unit or (s_obj.unit if s_obj else "")
        })

    return schemas.BIQueryResponse(
        time_range=query.time_range,
        total_records=len(records),
        sensors_count=len(target_codes),
        kpis=kpis,
        timestamps=all_timestamps_set,
        series=series,
        tabular=tabular
    )


@app.get("/api/admin/bindings", response_model=list[schemas.BindingResponse])
def get_bindings(db: Session = Depends(get_db)):
    return db.query(db_models.ModelSensorLink).all()


@app.post("/api/admin/bindings", response_model=schemas.BindingResponse)
def create_binding(binding: schemas.BindingCreate, db: Session = Depends(get_db)):
    db_binding = db_models.ModelSensorLink(**binding.model_dump())
    db.add(db_binding)
    db.commit()
    db.refresh(db_binding)
    return db_binding


@app.delete("/api/admin/bindings/{binding_id}")
def delete_binding(binding_id: str, db: Session = Depends(get_db)):
    db_binding = db.query(db_models.ModelSensorLink).filter(db_models.ModelSensorLink.id == to_uuid(binding_id)).first()
    if not db_binding:
        raise HTTPException(status_code=404, detail="Vínculo no encontrado")
    db.delete(db_binding)
    db.commit()
    return {"status": "ok"}


# --- Rutas de Gestión de Activos y Objetos BIM (Estados, Movimientos y Préstamos) ---

@app.get("/api/assets", response_model=list[schemas.AssetResponse])
def get_assets(db: Session = Depends(get_db)):
    return db.query(db_models.BimAsset).all()


@app.get("/api/assets/{identifier}", response_model=schemas.AssetResponse)
def get_asset(identifier: str, db: Session = Depends(get_db)):
    # Buscar primero por GUID de IFC
    asset = db.query(db_models.BimAsset).filter(db_models.BimAsset.element_guid == identifier).first()
    if not asset:
        uuid_val = to_uuid(identifier)
        if uuid_val:
            asset = db.query(db_models.BimAsset).filter(db_models.BimAsset.id == uuid_val).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Activo BIM no encontrado")
    return asset


def record_asset_history(
    db: Session,
    asset: db_models.BimAsset,
    action_type: str,
    description: str,
    from_space: str = None,
    to_space: str = None,
    from_status: str = None,
    to_status: str = None,
    responsible: str = None,
    notes: str = None
):
    try:
        history_entry = db_models.AssetHistory(
            asset_id=asset.id,
            action_type=action_type,
            description=description,
            from_space=from_space or asset.current_space,
            to_space=to_space or asset.current_space,
            from_status=from_status or asset.status,
            to_status=to_status or asset.status,
            position_x=asset.position_x,
            position_y=asset.position_y,
            position_z=asset.position_z,
            assigned_to=responsible or asset.assigned_to,
            notes=notes or asset.notes
        )
        db.add(history_entry)
        db.commit()
    except Exception as e:
        print("Error guardando historial de activo:", e)


@app.post("/api/assets", response_model=schemas.AssetResponse)
def create_or_update_asset(asset: schemas.AssetCreate, db: Session = Depends(get_db)):
    # Upsert por element_guid: Si ya existe, actualizarlo, si no, crearlo
    existing = db.query(db_models.BimAsset).filter(db_models.BimAsset.element_guid == asset.element_guid).first()
    
    if existing:
        old_space = existing.current_space
        old_status = existing.status
        data = asset.model_dump(exclude_unset=True)
        # Si no se envió original_position pero ya existía, conservarla
        for k, v in data.items():
            if v is not None or k in ['notes', 'assigned_to']:
                setattr(existing, k, v)
        # Asegurar original_position si estaba vacía
        if existing.original_position_x is None and asset.position_x is not None:
            existing.original_position_x = asset.position_x
            existing.original_position_y = asset.position_y
            existing.original_position_z = asset.position_z
        existing.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(existing)

        action = "ACTUALIZACION"
        desc = f"Actualización de datos: {existing.name}"
        if old_space != existing.current_space:
            action = "TRASLADO"
            desc = f"Traslado de espacio: {old_space} -> {existing.current_space}"
        elif old_status != existing.status:
            action = "CAMBIO_ESTADO"
            desc = f"Cambio de estado: {old_status} -> {existing.status}"
        
        record_asset_history(
            db, existing, action, desc,
            from_space=old_space, to_space=existing.current_space,
            from_status=old_status, to_status=existing.status
        )
        return existing
    
    new_asset = db_models.BimAsset(**asset.model_dump())
    if new_asset.original_position_x is None and new_asset.position_x is not None:
        new_asset.original_position_x = new_asset.position_x
        new_asset.original_position_y = new_asset.position_y
        new_asset.original_position_z = new_asset.position_z
    db.add(new_asset)
    db.commit()
    db.refresh(new_asset)

    record_asset_history(
        db, new_asset, "REGISTRO",
        f"Registro inicial en repositorio BLIR en {new_asset.origin_space}",
        from_space=new_asset.origin_space, to_space=new_asset.current_space,
        to_status=new_asset.status
    )
    return new_asset


def find_db_asset(db: Session, asset_id: str):
    uuid_val = to_uuid(asset_id)
    if uuid_val:
        found = db.query(db_models.BimAsset).filter(db_models.BimAsset.id == uuid_val).first()
        if found:
            return found
    return db.query(db_models.BimAsset).filter(db_models.BimAsset.element_guid == asset_id).first()


@app.put("/api/assets/{asset_id}", response_model=schemas.AssetResponse)
def update_asset(asset_id: str, update_data: schemas.AssetUpdate, db: Session = Depends(get_db)):
    db_asset = find_db_asset(db, asset_id)
    if not db_asset:
        raise HTTPException(status_code=404, detail="Activo BIM no encontrado")
    
    old_space = db_asset.current_space
    old_status = db_asset.status
    data = update_data.model_dump(exclude_unset=True)
    for k, v in data.items():
        if v is not None:
            setattr(db_asset, k, v)
            
    db_asset.updated_at = utc_now_naive()
    db.commit()
    db.refresh(db_asset)

    record_asset_history(
        db, db_asset, "ACTUALIZACION",
        f"Actualización de parámetros en inventario",
        from_space=old_space, to_space=db_asset.current_space,
        from_status=old_status, to_status=db_asset.status
    )
    return db_asset


@app.post("/api/assets/{asset_id}/return", response_model=schemas.AssetResponse)
def return_asset_to_origin(asset_id: str, db: Session = Depends(get_db)):
    """
    Devuelve un activo prestado a su cuarto y posición original.
    """
    db_asset = find_db_asset(db, asset_id)
    if not db_asset:
        raise HTTPException(status_code=404, detail="Activo BIM no encontrado")
    
    old_space = db_asset.current_space
    old_status = db_asset.status
    db_asset.status = "DISPONIBLE"
    db_asset.current_space = db_asset.origin_space
    db_asset.assigned_to = None
    if db_asset.original_position_x is not None:
        db_asset.position_x = db_asset.original_position_x
        db_asset.position_y = db_asset.original_position_y
        db_asset.position_z = db_asset.original_position_z
    db_asset.updated_at = utc_now_naive()
    db.commit()
    db.refresh(db_asset)

    record_asset_history(
        db, db_asset, "DEVOLUCION",
        f"Retorno a espacio de origen: {db_asset.origin_space}",
        from_space=old_space, to_space=db_asset.origin_space,
        from_status=old_status, to_status="DISPONIBLE"
    )
    return db_asset


@app.post("/api/assets/{asset_id}/reassign", response_model=schemas.AssetResponse)
def reassign_asset_permanently(asset_id: str, payload: dict = None, db: Session = Depends(get_db)):
    """
    Confirma el cambio de aula oficial definitiva (actualiza espacio de origen y posición base).
    """
    db_asset = find_db_asset(db, asset_id)
    if not db_asset:
        raise HTTPException(status_code=404, detail="Activo BIM no encontrado")
    
    old_origin = db_asset.origin_space
    new_space = (payload or {}).get("new_space") or db_asset.current_space
    db_asset.origin_space = new_space
    db_asset.current_space = new_space
    db_asset.status = "DISPONIBLE"  # Queda formalmente disponible en su nueva aula
    if db_asset.position_x is not None:
        db_asset.original_position_x = db_asset.position_x
        db_asset.original_position_y = db_asset.position_y
        db_asset.original_position_z = db_asset.position_z
    db_asset.updated_at = utc_now_naive()
    db.commit()
    db.refresh(db_asset)

    record_asset_history(
        db, db_asset, "CAMBIO_AULA",
        f"Cambio de aula oficial permanente: {old_origin} -> {new_space}",
        from_space=old_origin, to_space=new_space,
        from_status="REASIGNADO", to_status="DISPONIBLE"
    )
    return db_asset


@app.get("/api/assets/{asset_id}/history", response_model=list[schemas.AssetHistoryResponse])
def get_asset_history(asset_id: str, db: Session = Depends(get_db)):
    """
    Obtiene la línea de tiempo completa de movimientos y estados del activo.
    """
    db_asset = find_db_asset(db, asset_id)
    if not db_asset:
        raise HTTPException(status_code=404, detail="Activo BIM no encontrado")
    
    return db.query(db_models.AssetHistory).filter(
        db_models.AssetHistory.asset_id == db_asset.id
    ).order_by(db_models.AssetHistory.created_at.desc()).all()


@app.post("/api/assets/{asset_id}/revert/{history_id}", response_model=schemas.AssetResponse)
def revert_asset_to_history(asset_id: str, history_id: str, db: Session = Depends(get_db)):
    """
    Revierte el activo al estado, espacio y posición exactos registrados en un hito del historial.
    """
    db_asset = find_db_asset(db, asset_id)
    if not db_asset:
        raise HTTPException(status_code=404, detail="Activo BIM no encontrado")
    
    hist_uuid = to_uuid(history_id)
    if not hist_uuid:
        raise HTTPException(status_code=400, detail="ID de historial no válido")
    
    entry = db.query(db_models.AssetHistory).filter(
        db_models.AssetHistory.id == hist_uuid,
        db_models.AssetHistory.asset_id == db_asset.id
    ).first()
    
    if not entry:
        raise HTTPException(status_code=404, detail="Registro histórico no encontrado")
    
    old_space = db_asset.current_space
    old_status = db_asset.status
    
    db_asset.current_space = entry.to_space or entry.from_space or db_asset.current_space
    db_asset.status = entry.to_status or "DISPONIBLE"
    if entry.position_x is not None:
        db_asset.position_x = entry.position_x
        db_asset.position_y = entry.position_y
        db_asset.position_z = entry.position_z
    db_asset.assigned_to = entry.assigned_to
    db_asset.notes = f"Revertido al registro del {entry.created_at.strftime('%Y-%m-%d %H:%M')}"
    db_asset.updated_at = utc_now_naive()
    db.commit()
    db.refresh(db_asset)

    record_asset_history(
        db, db_asset, "REVERSION",
        f"Reversión al estado del {entry.created_at.strftime('%d/%m/%Y %H:%M')} ({entry.action_type})",
        from_space=old_space, to_space=db_asset.current_space,
        from_status=old_status, to_status=db_asset.status
    )
    return db_asset


@app.delete("/api/assets/{asset_id}")
def delete_asset(asset_id: str, db: Session = Depends(get_db)):
    db_asset = find_db_asset(db, asset_id)
    if not db_asset:
        raise HTTPException(status_code=404, detail="Activo BIM no encontrado")
    # Borrar primero el historial para evitar FK constraint en SQLite
    db.query(db_models.AssetHistory).filter(db_models.AssetHistory.asset_id == db_asset.id).delete()
    db.delete(db_asset)
    db.commit()
    return {"status": "ok"}






