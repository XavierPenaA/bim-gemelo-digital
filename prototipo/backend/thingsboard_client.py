import requests
import json
import logging
from typing import Dict, List, Any, Optional
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

class ThingsBoardManager:
    def __init__(self):
        # Cache de tokens por (host, username): {"token": "...", "expires_at": ...}
        self.session_cache: Dict[str, Dict[str, Any]] = {}

    @staticmethod
    def normalize_host(host: str) -> str:
        host = host.strip().rstrip("/")
        if not host.startswith("http://") and not host.startswith("https://"):
            host = "https://" + host
        return host

    def login(self, host: str, username: str, password: str) -> Dict[str, Any]:
        """
        Inicia sesión en ThingsBoard vía REST API con TLS/HTTPS.
        Retorna tokens JWT.
        """
        host = self.normalize_host(host)
        url = f"{host}/api/auth/login"
        payload = {"username": username, "password": password}
        headers = {"Content-Type": "application/json", "Accept": "application/json"}

        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=10)
            if resp.status_code == 200:
                data = resp.json()
                cache_key = f"{host}_{username}"
                self.session_cache[cache_key] = {
                    "token": data.get("token"),
                    "refreshToken": data.get("refreshToken"),
                    "host": host,
                    "username": username,
                    "password": password
                }
                return {
                    "success": True,
                    "host": host,
                    "token": data.get("token"),
                    "refreshToken": data.get("refreshToken")
                }
            elif resp.status_code == 401:
                return {
                    "success": False,
                    "error": "Credenciales inválidas. Verifica usuario/correo y contraseña."
                }
            else:
                return {
                    "success": False,
                    "error": f"Error del servidor ThingsBoard ({resp.status_code}): {resp.text}"
                }
        except requests.exceptions.SSLError as ssl_err:
            logger.error(f"Error SSL conectando a ThingsBoard {host}: {ssl_err}")
            return {
                "success": False,
                "error": f"Error de certificado TLS/SSL al conectar a {host}. Revisa el protocolo HTTPS."
            }
        except Exception as e:
            logger.error(f"Error conectando a ThingsBoard {host}: {e}")
            return {
                "success": False,
                "error": f"No se pudo contactar al servidor ThingsBoard ({host}): {str(e)}"
            }

    def get_devices(self, host: str, token: str, page_size: int = 100) -> List[Dict[str, Any]]:
        """
        Paso 1: Listar dispositivos accesibles para el usuario/tenant en ThingsBoard.
        """
        host = self.normalize_host(host)
        headers = {
            "Accept": "application/json",
            "X-Authorization": f"Bearer {token}"
        }

        # Intentar primero listar dispositivos del Tenant
        urls_to_try = [
            f"{host}/api/tenant/devices?pageSize={page_size}&page=0",
            f"{host}/api/user/devices?pageSize={page_size}&page=0"
        ]

        last_error = "No se pudieron obtener dispositivos"
        for url in urls_to_try:
            try:
                resp = requests.get(url, headers=headers, timeout=10)
                if resp.status_code == 200:
                    raw_devices = resp.json().get("data", [])
                    cleaned = []
                    for d in raw_devices:
                        dev_id = d.get("id", {}).get("id") if isinstance(d.get("id"), dict) else str(d.get("id"))
                        cleaned.append({
                            "id": dev_id,
                            "name": d.get("name", "Dispositivo"),
                            "type": d.get("type", "default"),
                            "label": d.get("label") or d.get("name"),
                            "createdTime": d.get("createdTime")
                        })
                    return cleaned
                else:
                    last_error = f"HTTP {resp.status_code}: {resp.text}"
            except Exception as e:
                last_error = str(e)

        raise Exception(f"Error obteniendo dispositivos de ThingsBoard: {last_error}")

    def get_telemetry_keys(self, host: str, token: str, device_id: str) -> Dict[str, Any]:
        """
        Paso 2: Consultar claves de telemetría y atributos disponibles para un dispositivo.
        """
        host = self.normalize_host(host)
        headers = {
            "Accept": "application/json",
            "X-Authorization": f"Bearer {token}"
        }

        ts_keys = []
        attr_keys = []

        # 1. Claves de series temporales (Timeseries telemetry)
        try:
            ts_url = f"{host}/api/plugins/telemetry/DEVICE/{device_id}/keys/timeseries"
            resp = requests.get(ts_url, headers=headers, timeout=8)
            if resp.status_code == 200:
                ts_keys = resp.json()
                if not isinstance(ts_keys, list):
                    ts_keys = []
        except Exception as e:
            logger.warning(f"Error obteniendo timeseries keys: {e}")

        # 2. Claves de atributos (Attributes)
        try:
            attr_url = f"{host}/api/plugins/telemetry/DEVICE/{device_id}/keys/attributes"
            resp = requests.get(attr_url, headers=headers, timeout=8)
            if resp.status_code == 200:
                attr_keys = resp.json()
                if not isinstance(attr_keys, list):
                    attr_keys = []
        except Exception as e:
            logger.warning(f"Error obteniendo attribute keys: {e}")

        combined = list(dict.fromkeys(ts_keys + attr_keys))

        return {
            "device_id": device_id,
            "timeseries_keys": ts_keys,
            "attribute_keys": attr_keys,
            "all_keys": combined
        }

    def get_latest_telemetry(self, host: str, token: str, device_id: str, keys: Optional[List[str]] = None) -> Dict[str, Any]:
        """
        Paso 3 y 5: Consultar valores actuales de las claves seleccionadas.
        """
        host = self.normalize_host(host)
        headers = {
            "Accept": "application/json",
            "X-Authorization": f"Bearer {token}"
        }

        if not keys:
            # Si no se pasaron claves, consultar primero las disponibles
            keys_info = self.get_telemetry_keys(host, token, device_id)
            keys = keys_info.get("all_keys", [])

        if not keys:
            return {"values": {}, "raw": {}, "timestamp": datetime.now(timezone.utc).isoformat()}

        keys_str = ",".join(keys)
        url = f"{host}/api/plugins/telemetry/DEVICE/{device_id}/values/timeseries?keys={keys_str}"

        try:
            resp = requests.get(url, headers=headers, timeout=8)
            if resp.status_code == 200:
                raw_data = resp.json()
                values = {}
                latest_ts = 0
                for k, entries in raw_data.items():
                    if entries and len(entries) > 0:
                        entry = entries[0]
                        v = entry.get("value")
                        ts = entry.get("ts", 0)
                        if ts > latest_ts:
                            latest_ts = ts
                        try:
                            # Intentar parsear numérico
                            values[k] = float(v) if "." in str(v) else int(v)
                        except (ValueError, TypeError):
                            values[k] = v

                return {
                    "device_id": device_id,
                    "values": values,
                    "latest_ts": latest_ts,
                    "timestamp": datetime.now(timezone.utc).isoformat()
                }
            elif resp.status_code == 401:
                raise Exception("Token expirado o no autorizado")
            else:
                raise Exception(f"HTTP {resp.status_code}: {resp.text}")
        except Exception as e:
            logger.error(f"Error consultando telemetría de ThingsBoard ({device_id}): {e}")
            raise e

    def ensure_valid_token(self, host: str, username_or_token: str, password: Optional[str] = None) -> str:
        """
        Garantiza que tengamos un token JWT válido para el polling en segundo plano.
        Si se tiene contraseña, re-autentica automáticamente cuando expira.
        """
        host = self.normalize_host(host)
        cache_key = f"{host}_{username_or_token}"
        cached = self.session_cache.get(cache_key)

        if cached and cached.get("token"):
            return cached["token"]

        # Si tenemos username y password, iniciamos sesión para obtener JWT fresco
        if password:
            res = self.login(host, username_or_token, password)
            if res.get("success"):
                return res["token"]

        # Si no hay contraseña o falló, asumimos que username_or_token ya es un token o JWT
        return username_or_token

thingsboard_mgr = ThingsBoardManager()
