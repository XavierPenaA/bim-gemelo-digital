"""
Servicio Meteorológico Abierto y Dinámico (Open-Meteo) (Spec v1.4.0)
Gemelo Digital BIM + IoT - Universidad de Cuenca

Provee serie horaria continua histórica (14 días pasados) y prospectiva (3 días futuros)
en UTC para eliminar sesgo entrenamiento-inferencia (Train-Serve Skew):
- Coordenadas configurables dinámicamente por petición o variables de entorno.
- Caché en memoria multi-ubicación con índice O(1) por hora UTC (TTL 30 minutos).
- Fallback físico circadiano ajustado a longitud geográfica si no hay acceso a internet.
"""

import json
import math
import os
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

DEFAULT_LATITUDE = float(os.getenv("DEFAULT_LATITUDE", "-2.9001"))
DEFAULT_LONGITUDE = float(os.getenv("DEFAULT_LONGITUDE", "-79.0059"))
DEFAULT_LOCATION_NAME = os.getenv("DEFAULT_LOCATION_NAME", "Campus Central - Edificación BIM")
CACHE_TTL_SECONDS = 1800

# "lat:lon" -> {"last_fetched": float, "data": List[dict], "by_hour": Dict[str, dict]}
_weather_cache_by_coord: Dict[str, Dict[str, Any]] = {}


def fetch_open_meteo_raw(lat: float, lon: float) -> Optional[Dict[str, Any]]:
    """Consulta Open-Meteo incluyendo past_days=14 y forecast_days=3 en UTC."""
    url = (
        f"https://api.open-meteo.com/v1/forecast?"
        f"latitude={lat}&longitude={lon}&"
        f"hourly=temperature_2m,relative_humidity_2m,direct_radiation,diffuse_radiation,"
        f"precipitation_probability,cloud_cover&"
        f"timezone=UTC&past_days=14&forecast_days=3"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "BIM-DigitalTwin-ContextEngine/1.4"})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        print(f"[WEATHER SERVICE] Aviso: No se pudo conectar a Open-Meteo ({lat}, {lon}): {e}")
        return None


def generate_synthetic_weather_fallback(
    lat: float,
    lon: float,
    start_dt: datetime,
    hours: int = 48,
) -> List[Dict[str, Any]]:
    """
    Generador analítico de respaldo en UTC ajustado al mediodía solar local según longitud.
    """
    result = []
    base_temp = 17.5 if abs(lat) < 20 else 15.0
    tz_offset_h = lon / 15.0
    for h in range(hours):
        t = start_dt + timedelta(hours=h)
        utc_h = t.hour + t.minute / 60.0
        local_h = (utc_h + tz_offset_h) % 24.0

        temp_cycle = base_temp + 6.0 * math.sin((local_h - 9.0) * math.pi / 12.0)
        solar = max(0.0, 850.0 * math.sin((local_h - 6.0) * math.pi / 12.0)) if 6.0 <= local_h <= 18.0 else 0.0
        humidity = max(35.0, min(95.0, 82.0 - 30.0 * (temp_cycle - (base_temp - 6.0)) / 12.0))

        result.append({
            "time": t.strftime("%Y-%m-%dT%H:00"),
            "temperature_2m": round(temp_cycle, 1),
            "relative_humidity_2m": round(humidity, 1),
            "direct_radiation": round(solar * 0.78, 1),
            "diffuse_radiation": round(solar * 0.22, 1),
            "precipitation_probability": 20 if local_h > 14 else 5,
            "cloud_cover": 35 if local_h > 13 else 15,
        })
    return result


def _ensure_weather_cache(lat: float, lon: float) -> Dict[str, Any]:
    coord_key = f"{round(lat, 3)}:{round(lon, 3)}"
    now = time.time()
    cached = _weather_cache_by_coord.get(coord_key)
    if cached and (now - cached["last_fetched"] < CACHE_TTL_SECONDS):
        return cached

    raw = fetch_open_meteo_raw(lat, lon)
    if raw and "hourly" in raw:
        hourly = raw["hourly"]
        times = hourly.get("time", [])
        temps = hourly.get("temperature_2m", [])
        hums = hourly.get("relative_humidity_2m", [])
        dir_rad = hourly.get("direct_radiation", [])
        dif_rad = hourly.get("diffuse_radiation", [])
        precip = hourly.get("precipitation_probability", [])
        cloud = hourly.get("cloud_cover", [])

        consolidated: List[Dict[str, Any]] = []
        by_hour: Dict[str, Dict[str, Any]] = {}
        for i in range(len(times)):
            pt = {
                "time": times[i],
                "temperature_2m": float(temps[i]) if i < len(temps) and temps[i] is not None else 17.5,
                "relative_humidity_2m": float(hums[i]) if i < len(hums) and hums[i] is not None else 60.0,
                "direct_radiation": float(dir_rad[i]) if i < len(dir_rad) and dir_rad[i] is not None else 0.0,
                "diffuse_radiation": float(dif_rad[i]) if i < len(dif_rad) and dif_rad[i] is not None else 0.0,
                "precipitation_probability": float(precip[i]) if i < len(precip) and precip[i] is not None else 0.0,
                "cloud_cover": float(cloud[i]) if i < len(cloud) and cloud[i] is not None else 0.0,
            }
            consolidated.append(pt)
            by_hour[times[i][:13] + ":00"] = pt

        entry = {"last_fetched": now, "data": consolidated, "by_hour": by_hour, "source": "open-meteo"}
        _weather_cache_by_coord[coord_key] = entry
        return entry

    start_hist = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=14)
    fallback_data = generate_synthetic_weather_fallback(lat, lon, start_hist, hours=17 * 24)
    by_hour = {pt["time"]: pt for pt in fallback_data}
    entry = {"last_fetched": now - (CACHE_TTL_SECONDS - 120), "data": fallback_data, "by_hour": by_hour, "source": "synthetic"}
    _weather_cache_by_coord[coord_key] = entry
    return entry


def get_weather_forecast(
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    location_name: Optional[str] = None,
    forecast_hours: int = 24,
) -> Dict[str, Any]:
    """Retorna el pronóstico horario futuro en UTC desde la caché compartida."""
    lat = float(latitude) if latitude is not None else DEFAULT_LATITUDE
    lon = float(longitude) if longitude is not None else DEFAULT_LONGITUDE
    loc_name = location_name or DEFAULT_LOCATION_NAME

    entry = _ensure_weather_cache(lat, lon)
    hourly_data = entry["data"]

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:00")
    future_data = [d for d in hourly_data if d["time"] >= now_iso]
    if not future_data:
        future_data = hourly_data[-forecast_hours:]

    sliced = future_data[:forecast_hours]
    return {
        "location": loc_name,
        "latitude": lat,
        "longitude": lon,
        "forecast_hours": len(sliced),
        "data": sliced,
    }


def _extract_weather_vec(pt: Dict[str, Any]) -> Dict[str, float]:
    return {
        "outdoor_temp": float(pt["temperature_2m"]),
        "outdoor_humidity": float(pt["relative_humidity_2m"]),
        "solar_radiation": float(pt["direct_radiation"] + pt["diffuse_radiation"]),
        "cloud_cover": float(pt["cloud_cover"]),
        "precipitation_probability": float(pt["precipitation_probability"]),
    }


def get_weather_features_for_datetime(
    target_dt: datetime,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
) -> Dict[str, float]:
    """
    Retorna el vector meteorológico exacto (histórico observado o pronóstico futuro)
    para cualquier marca temporal `target_dt` en UTC con interpolación lineal sub-horaria en O(1).
    """
    lat = float(latitude) if latitude is not None else DEFAULT_LATITUDE
    lon = float(longitude) if longitude is not None else DEFAULT_LONGITUDE

    dt_utc = target_dt
    if getattr(dt_utc, "tzinfo", None) is not None:
        dt_utc = dt_utc.astimezone(timezone.utc).replace(tzinfo=None)

    entry = _ensure_weather_cache(lat, lon)
    dt_floor = dt_utc.replace(minute=0, second=0, microsecond=0)
    dt_next = dt_floor + timedelta(hours=1)
    w = (dt_utc.minute + dt_utc.second / 60.0) / 60.0

    pt0 = entry["by_hour"].get(dt_floor.strftime("%Y-%m-%dT%H:00"))
    pt1 = entry["by_hour"].get(dt_next.strftime("%Y-%m-%dT%H:00"))

    if pt0 and pt1 and w > 0.0:
        v0 = _extract_weather_vec(pt0)
        v1 = _extract_weather_vec(pt1)
        return {k: round((1.0 - w) * v0[k] + w * v1[k], 2) for k in v0}
    if pt0:
        return _extract_weather_vec(pt0)

    # Fallback físico coherente con la longitud geográfica si la fecha excede ±14 días
    utc_h = dt_utc.hour + dt_utc.minute / 60.0
    local_h = (utc_h + lon / 15.0) % 24.0
    base_temp = 17.5 if abs(lat) < 20 else 15.0
    approx_temp = base_temp + 6.0 * math.sin((local_h - 9.0) * math.pi / 12.0)
    approx_solar = max(0.0, 850.0 * math.sin((local_h - 6.0) * math.pi / 12.0)) if 6.0 <= local_h <= 18.0 else 0.0

    return {
        "outdoor_temp": round(approx_temp, 2),
        "outdoor_humidity": 60.0,
        "solar_radiation": round(approx_solar, 2),
        "cloud_cover": 25.0,
        "precipitation_probability": 15.0,
    }
