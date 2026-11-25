"""
Pipeline Canónico de Ingesta Unificada de Telemetría (Spec v1.4.0)
Gemelo Digital BIM + IoT - Universidad de Cuenca

Centraliza y normaliza la entrada de cualquier sensor IoT sin importar:
- Protocolo: MQTT, HTTP REST Push (/api/telemetry/ingest), HTTP Polling, ThingsBoard, Simuladores.
- Tipo o número de variables: Escalares simples ("24.5") o diccionarios multi-métrica con N variables.
- Separa magnitudes continuas de estados booleanos y metadata, evitando duplicación en BD.
- Ejecuta el motor de reglas en caliente y difunde por WebSocket a los clientes 3D.
"""

import asyncio
import json
import math
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import or_
from database import SessionLocal, utc_now_naive
from db_models import RuleAutomation, Sensor, TelemetryRecord
from mqtt_client import latest_metrics_state

_last_recorded_stamps: Dict[Tuple[str, str], float] = {}
RECORD_DEBOUNCE_SECONDS = 1.0

# key: (sensor_code, metric_key) -> List[(epoch_ts, value)]
_metric_velocity_tracker: Dict[Tuple[str, str], List[Tuple[float, float]]] = {}

METADATA_KEYS = {
    "timestamp",
    "simulated_hour",
    "hour",
    "device_id",
    "name",
    "type",
    "unit",
    "room_empty",
    "yield",
}


def _parse_payload_timestamp(raw_payload: Any) -> datetime:
    """Parse optional timestamp from payload into naive UTC, falling back to utc_now_naive."""
    if isinstance(raw_payload, dict) and raw_payload.get("timestamp") is not None:
        ts_val = raw_payload["timestamp"]
        try:
            if isinstance(ts_val, (int, float)) and ts_val > 1_000_000_000:
                return datetime.fromtimestamp(float(ts_val), tz=timezone.utc).replace(tzinfo=None)
            if isinstance(ts_val, str) and ts_val.strip():
                dt = datetime.fromisoformat(ts_val.strip().replace("Z", "+00:00"))
                if dt.tzinfo is not None:
                    dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
                return dt
        except Exception:
            pass
    return utc_now_naive()


def normalize_telemetry_payload(raw_payload: Any) -> Tuple[Dict[str, float], Dict[str, Any], Optional[float]]:
    """
    Desempaqueta y normaliza cualquier formato de payload entrante.
    Retorna:
    - metrics: Solo magnitudes numéricas continuas válidas (sin metadata ni booleanos)
    - states: Estados discretos/booleanos y atributos textuales
    - primary_value: Valor numérico primario o None
    """
    metrics: Dict[str, float] = {}
    states: Dict[str, Any] = {}
    primary_value: Optional[float] = None

    if isinstance(raw_payload, bool):
        states["state"] = raw_payload
        return metrics, states, 1.0 if raw_payload else 0.0

    if isinstance(raw_payload, (int, float)):
        val = float(raw_payload)
        if math.isfinite(val):
            metrics["value"] = val
            return metrics, states, val
        return metrics, states, None

    if isinstance(raw_payload, str):
        raw_str = raw_payload.strip()
        try:
            parsed = json.loads(raw_str)
            return normalize_telemetry_payload(parsed)
        except Exception:
            try:
                val = float(raw_str)
                if math.isfinite(val):
                    metrics["value"] = val
                    return metrics, states, val
            except ValueError:
                states["raw_text"] = raw_str
            return metrics, states, None

    if isinstance(raw_payload, dict):
        if "metrics" in raw_payload and isinstance(raw_payload["metrics"], dict):
            for k, v in raw_payload["metrics"].items():
                key = str(k)
                if key in METADATA_KEYS:
                    continue
                if isinstance(v, bool):
                    states[key] = v
                elif isinstance(v, (int, float)) and math.isfinite(float(v)):
                    metrics[key] = float(v)

        if "states" in raw_payload and isinstance(raw_payload["states"], dict):
            for k, v in raw_payload["states"].items():
                key = str(k)
                if key not in METADATA_KEYS:
                    states[key] = v

        for k, v in raw_payload.items():
            key = str(k)
            if key in ("metrics", "states") or key in METADATA_KEYS:
                continue
            if isinstance(v, bool):
                states[key] = v
            elif isinstance(v, (int, float)) and math.isfinite(float(v)):
                metrics[key] = float(v)
            else:
                states[key] = v

        if "value" in metrics:
            primary_value = metrics["value"]
        elif "temperature" in metrics:
            primary_value = metrics["temperature"]
        elif "power" in metrics:
            primary_value = metrics["power"]
        elif "total_power_w" in metrics:
            primary_value = metrics["total_power_w"]
        elif metrics:
            primary_value = next(iter(metrics.values()))
        elif any(isinstance(v, bool) for v in states.values()):
            first_bool = next(v for v in states.values() if isinstance(v, bool))
            primary_value = 1.0 if first_bool else 0.0

    return metrics, states, primary_value


def record_metrics_to_db(
    sensor: Sensor,
    metrics: Dict[str, float],
    states: Dict[str, Any],
    unit: str = "",
    timestamp_dt: Optional[datetime] = None,
) -> int:
    """
    Persiste eficientemente métricas numéricas en `telemetry_records`.
    - Evita duplicar `value` cuando existen métricas físicas explícitas y `json_path != 'value'`.
    - Solo persiste estados booleanos si están en `selected_keys` o referenciados por reglas CBM.
    - Aplica debounce de 1 Hz por par (sensor_code, metric_key).
    """
    now_ts = time.time()
    rec_ts = timestamp_dt or utc_now_naive()
    persist_map: Dict[str, float] = dict(metrics)

    # Eliminar 'value' redundante si el sensor ya tiene métricas físicas dedicadas
    target_path = (sensor.json_path or "value").strip()
    if "value" in persist_map and len(persist_map) > 1 and target_path != "value":
        persist_map.pop("value", None)

    # Incluir booleanos solo si están seleccionados explícitamente o son usados en CBM
    selected = set(sensor.selected_keys or [])
    for k, v in states.items():
        if isinstance(v, bool) and k in selected and k not in persist_map:
            persist_map[k] = 1.0 if v else 0.0

    records_to_insert = []
    for metric_key, val in persist_map.items():
        if metric_key in METADATA_KEYS or not math.isfinite(float(val)):
            continue

        pair_key = (sensor.sensor_code, metric_key)
        last_t = _last_recorded_stamps.get(pair_key, 0.0)
        if (now_ts - last_t) < RECORD_DEBOUNCE_SECONDS:
            continue

        _last_recorded_stamps[pair_key] = now_ts
        records_to_insert.append(
            TelemetryRecord(
                sensor_code=sensor.sensor_code,
                metric_key=metric_key,
                value=float(val),
                unit=unit or "",
                timestamp=rec_ts,
            )
        )

    if records_to_insert:
        try:
            with SessionLocal() as db:
                db.bulk_save_objects(records_to_insert)
                db.commit()
        except Exception as e:
            print(f"[UNIFIED INGESTION] Error persistiendo lote en DB ({sensor.sensor_code}): {e}")
            return 0

    return len(records_to_insert)


def evaluate_rules_for_telemetry(
    sensor_code: str,
    metrics: Dict[str, float],
    full_payload: Any,
    mqtt_publisher=None,
) -> List[Dict[str, Any]]:
    """
    Evalúa en tiempo real las reglas IF-THEN asociadas al sensor para métricas numéricas
    y estados booleanos. Dispara comandos Downlink y genera alertas.
    """
    alerts_emitted = []
    try:
        with SessionLocal() as db:
            rules = db.query(RuleAutomation).filter(
                RuleAutomation.enabled == True,
                RuleAutomation.trigger_sensor_code == sensor_code,
            ).all()

            if not rules:
                return alerts_emitted

            now = utc_now_naive()

            for rule in rules:
                r_key = rule.metric_key or "value"
                eval_val = None

                if r_key in metrics:
                    eval_val = metrics[r_key]
                elif r_key == "*" and metrics:
                    eval_val = next(iter(metrics.values()))
                elif "value" in metrics:
                    eval_val = metrics["value"]
                else:
                    continue

                cooldown = rule.cooldown_seconds if rule.cooldown_seconds is not None else 20
                if rule.last_triggered_at:
                    diff_sec = (now - rule.last_triggered_at).total_seconds()
                    if diff_sec < cooldown:
                        continue

                now_ts = time.time()
                pair = (sensor_code, r_key)
                hist = _metric_velocity_tracker.get(pair, [])
                hist.append((now_ts, float(eval_val)))
                if len(hist) > 15:
                    hist = hist[-15:]
                _metric_velocity_tracker[pair] = hist

                eval_mode = (rule.evaluation_mode or "REALTIME_THRESHOLD").upper()
                horizon_h = float(rule.forecast_horizon_hours or 0.25)

                value_for_evaluation = eval_val
                is_predictive_match = False

                if eval_mode in ("PREDICTED_HORIZON", "PREDICTIVE") and len(hist) >= 3:
                    span_sec = hist[-1][0] - hist[0][0]
                    if span_sec >= 4.0:
                        ts_arr = [p[0] - hist[0][0] for p in hist]
                        vs_arr = [p[1] for p in hist]
                        t_mean = sum(ts_arr) / len(ts_arr)
                        v_mean = sum(vs_arr) / len(vs_arr)
                        denom = sum((t - t_mean) ** 2 for t in ts_arr)
                        if denom > 1e-6:
                            slope_per_sec = sum((ts_arr[i] - t_mean) * (vs_arr[i] - v_mean) for i in range(len(hist))) / denom
                            raw_rate_per_hour = slope_per_sec * 3600.0
                            # Limite adaptativo según escala física de la variable
                            max_rate = max(6.0, abs(eval_val) * 0.5)
                            rate_per_hour = max(-max_rate, min(max_rate, raw_rate_per_hour))
                            value_for_evaluation = eval_val + rate_per_hour * horizon_h
                            is_predictive_match = True

                op = rule.operator or ">"
                thresh = rule.threshold_value
                matches = False
                if op == ">":
                    matches = value_for_evaluation > thresh
                elif op == "<":
                    matches = value_for_evaluation < thresh
                elif op == ">=":
                    matches = value_for_evaluation >= thresh
                elif op == "<=":
                    matches = value_for_evaluation <= thresh
                elif op == "==":
                    matches = abs(value_for_evaluation - thresh) < 1e-4
                elif op == "!=":
                    matches = abs(value_for_evaluation - thresh) >= 1e-4

                if not matches:
                    continue

                rule.last_triggered_at = now
                db.commit()

                if rule.action_type in ("ALERT_ONLY", "ALERT_AND_COMMAND"):
                    if is_predictive_match:
                        raw_msg = (
                            f"[PREDICCION ANTICIPADA +{int(horizon_h * 60)}m] Proyeccion alcanzara {value_for_evaluation:.1f} "
                            f"(Actual: {eval_val:.1f}, Umbral: {thresh}). Ejecutando accion preventiva."
                        )
                    else:
                        raw_msg = rule.alert_message or f"Umbral superado en {sensor_code} ({r_key}): {eval_val}"

                    formatted_msg = (
                        raw_msg.replace("{sensor}", sensor_code)
                        .replace("{metric}", r_key)
                        .replace("{value}", f"{eval_val:.1f}")
                        .replace("{projected}", f"{value_for_evaluation:.1f}")
                        .replace("{threshold}", str(thresh))
                    )
                    alert_item = {
                        "id": f"rule_{rule.id}_{int(now.timestamp())}",
                        "rule_id": str(rule.id),
                        "rule_name": rule.name,
                        "severity": rule.alert_severity or "AVISO",
                        "device": sensor_code,
                        "description": formatted_msg,
                        "metric": r_key,
                        "value": eval_val,
                        "projected_value": value_for_evaluation,
                        "is_predictive": is_predictive_match,
                        "timestamp": now.isoformat() + "Z",
                    }
                    alerts_emitted.append(alert_item)
                    print(f"[{'REGLA PREDICTIVA' if is_predictive_match else 'REGLA REACTIVA'}] {rule.name} -> {formatted_msg}")

                if rule.action_type in ("SEND_COMMAND", "ALERT_AND_COMMAND") and rule.target_device_id and mqtt_publisher:
                    target_id = rule.target_device_id
                    target_sensor = db.query(Sensor).filter(Sensor.sensor_code == target_id).first()
                    target_topic = (
                        target_sensor.command_topic
                        if (target_sensor and target_sensor.command_topic)
                        else f"ucuenca/bim-iot/commands/{target_id}"
                    )
                    method = rule.command_method or "setLight1"
                    params = rule.command_params if rule.command_params is not None else True
                    cmd_body = {"method": method, "params": params}

                    try:
                        mqtt_publisher(target_topic, cmd_body)
                        print(f"[DOWNLINK REGLA] Comando enviado a {target_topic}: {cmd_body}")
                    except Exception as cmd_err:
                        print(f"[DOWNLINK ERROR] Error publicando comando: {cmd_err}")

    except Exception as e:
        print(f"[UNIFIED RULES] Error evaluando reglas: {e}")

    return alerts_emitted


def process_incoming_telemetry(
    sensor_identifier: str,
    raw_payload: Any,
    topic: Optional[str] = None,
    protocol: str = "MQTT",
    mqtt_publisher=None,
    broadcast_callback=None,
    loop=None,
) -> Dict[str, Any]:
    """
    Función Maestra Canónica: Ingesta, normaliza, persiste, evalúa y difunde cualquier
    mensaje de telemetría entrante en el Gemelo Digital.
    """
    metrics, states, primary_val = normalize_telemetry_payload(raw_payload)
    payload_ts = _parse_payload_timestamp(raw_payload)

    with SessionLocal() as db:
        filters = [
            Sensor.sensor_code == sensor_identifier,
            Sensor.topic_or_path == f"ucuenca/bim-iot/telemetry/{sensor_identifier}",
        ]
        if topic:
            filters.append(Sensor.topic_or_path == topic)
        matched_sensors = db.query(Sensor).filter(or_(*filters)).all()

    if not matched_sensors:
        return {
            "status": "unregistered_ignored",
            "sensor_identifier": sensor_identifier,
            "metrics_detected": list(metrics.keys()),
        }

    stored_count = 0
    all_alerts = []

    # Diccionario combinado para evaluación de reglas (métricas continuas + booleanos)
    eval_metrics = dict(metrics)
    for k, v in states.items():
        if isinstance(v, bool) and k not in eval_metrics:
            eval_metrics[k] = 1.0 if v else 0.0

    for sensor in matched_sensors:
        status_up = (sensor.status or "ACTIVO").upper()
        if status_up in ["DESHABILITADO", "INACTIVO", "OFFLINE"]:
            continue

        target_key = sensor.json_path or "value"
        s_val = eval_metrics.get(target_key, primary_val)
        unit = sensor.unit or (raw_payload.get("unit", "") if isinstance(raw_payload, dict) else "")

        if s_val is not None:
            latest_metrics_state[sensor.sensor_code] = {
                "name": sensor.description or sensor.sensor_code,
                "type": sensor.type,
                "value": float(s_val),
                "unit": unit,
                "yield": raw_payload.get("yield", 0) if isinstance(raw_payload, dict) else 0,
                "status": sensor.status or "ACTIVO",
                "keys_data": metrics,
                "states": states,
                "raw_payload": raw_payload if isinstance(raw_payload, dict) else {"value": s_val},
                "protocol": protocol,
                "last_updated": datetime.now(timezone.utc).isoformat(),
            }

            stored_count += record_metrics_to_db(sensor, metrics, states, unit, timestamp_dt=payload_ts)
            alerts = evaluate_rules_for_telemetry(sensor.sensor_code, eval_metrics, raw_payload, mqtt_publisher)
            all_alerts.extend(alerts)

    if broadcast_callback and loop and loop.is_running():
        broadcast_data = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "simulated_hour": raw_payload.get("hour", 12.0) if isinstance(raw_payload, dict) else 12.0,
            "metrics": dict(latest_metrics_state),
        }
        if all_alerts:
            broadcast_data["rule_alerts"] = all_alerts

        asyncio.run_coroutine_threadsafe(broadcast_callback(broadcast_data), loop)

    return {
        "status": "success",
        "sensor_code": sensor_identifier,
        "stored_metrics_count": stored_count,
        "evaluated_rules_count": len(all_alerts),
        "triggered_alerts": all_alerts,
    }
