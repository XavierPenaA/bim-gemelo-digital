import asyncio
import json
import logging
import os
import ssl
import time
from typing import Any, Dict, Optional

import paho.mqtt.client as mqtt

BROKER = os.getenv("MQTT_BROKER", "broker.hivemq.com")
PORT = int(os.getenv("MQTT_PORT", "1883"))
MQTT_USERNAME = os.getenv("MQTT_USERNAME")
MQTT_PASSWORD = os.getenv("MQTT_PASSWORD")
BASE_TOPIC = os.getenv("MQTT_BASE_TOPIC", "ucuenca/bim-iot/telemetry/+")
TLS_INSECURE = os.getenv("MQTT_TLS_INSECURE", "false").lower() == "true"

logger = logging.getLogger(__name__)

# Estado global en memoria de todos los sensores reportando
latest_metrics_state: Dict[str, Any] = {}


def remove_sensor_from_state(sensor_code: str):
    """Elimina un sensor y sus variantes del estado en memoria."""
    keys_to_del = [k for k in latest_metrics_state if k == sensor_code or k.startswith(f"{sensor_code}_")]
    for k in keys_to_del:
        latest_metrics_state.pop(k, None)


def clear_all_metrics_state():
    """Limpia todo el estado en memoria de sensores."""
    latest_metrics_state.clear()


def _configure_tls(client: mqtt.Client):
    """Configura TLS con validación de certificado por defecto (o inseguro solo si se indica explícitamente)."""
    ssl_ctx = ssl.create_default_context()
    if TLS_INSECURE:
        ssl_ctx.check_hostname = False
        ssl_ctx.verify_mode = ssl.CERT_NONE
    else:
        ssl_ctx.check_hostname = True
        ssl_ctx.verify_mode = ssl.CERT_REQUIRED
    client.tls_set_context(ssl_ctx)


class TelemetryMQTTClient:
    def __init__(self, broadcast_callback):
        self.client = mqtt.Client(client_id=f"bim_iot_backend_{id(self)}")
        if MQTT_USERNAME:
            self.client.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD or "")
        if PORT == 8883:
            _configure_tls(self.client)

        self.client.on_connect = self.on_connect
        self.client.on_message = self.on_message
        self.broadcast_callback = broadcast_callback
        self.loop = None
        self.subscribed_topics = {BASE_TOPIC}
        self.recent_payloads: Dict[str, Any] = {}
        self.secondary_clients: Dict[str, mqtt.Client] = {}

    def on_connect(self, client, userdata, flags, rc, properties=None):
        if rc == 0:
            print(f"Conectado a MQTT ({BROKER}:{PORT}) - Suscribiendo a tópicos...")
            for topic in self.subscribed_topics:
                client.subscribe(topic)
                print(f"Suscrito a tópico MQTT: {topic}")
        else:
            print(f"Error al conectar MQTT principal, código {rc}")

    def subscribe_topic(self, topic: str):
        if topic and topic not in self.subscribed_topics:
            self.subscribed_topics.add(topic)
            try:
                self.client.subscribe(topic)
                print(f"Suscrito dinámicamente a MQTT principal: {topic}")
            except Exception as e:
                print(f"Error suscribiendo a {topic}: {e}")

    def connect_custom_broker(
        self,
        host: str,
        port: int,
        use_tls: bool,
        username: Optional[str],
        password: Optional[str],
        topic: str,
    ):
        """
        Conecta a un broker MQTT específico (ej. ThingsBoard MQTT o broker privado con TLS y credenciales).
        """
        key = f"{host}:{port}:{username}"
        if key in self.secondary_clients:
            try:
                if topic:
                    self.secondary_clients[key].subscribe(topic)
                    print(f"Suscrito a broker secundario {key} en tópico: {topic}")
            except Exception as e:
                print(f"Error suscribiendo a tópico en {key}: {e}")
            return

        print(f"Creando conexión MQTT segura a {host}:{port} (TLS={use_tls}, User={username})...")
        sub_client = mqtt.Client(client_id=f"bim_iot_custom_{host}_{id(self)}")

        if use_tls or port == 8883:
            try:
                _configure_tls(sub_client)
            except Exception as tls_err:
                print(f"Error configurando TLS para {host}: {tls_err}")
                sub_client.tls_set()

        if username:
            sub_client.username_pw_set(username, password or "")

        def sub_on_connect(c, userdata, flags, rc, properties=None):
            if rc == 0:
                print(f"Conexión exitosa a broker seguro {host}:{port}")
                if topic:
                    c.subscribe(topic)
                    print(f"Suscrito a {topic} en {host}")
            else:
                print(f"Fallo conexión a broker {host}:{port}, código {rc}")

        sub_client.on_connect = sub_on_connect
        sub_client.on_message = self.on_message

        try:
            sub_client.connect_async(host, port, 60)
            sub_client.loop_start()
            self.secondary_clients[key] = sub_client
        except Exception as e:
            print(f"Error conectando a broker MQTT personalizado {host}:{port}: {e}")

    def on_message(self, client, userdata, msg):
        try:
            payload_str = msg.payload.decode("utf-8", errors="ignore")
            try:
                payload = json.loads(payload_str)
            except Exception:
                try:
                    payload = {"value": float(payload_str)}
                except Exception:
                    payload = {"value": payload_str}

            sensor_code = msg.topic.split("/")[-1]
            self.recent_payloads[msg.topic] = payload
            self.recent_payloads[sensor_code] = payload

            from unified_ingestion import process_incoming_telemetry

            process_incoming_telemetry(
                sensor_identifier=sensor_code,
                raw_payload=payload,
                topic=msg.topic,
                protocol="MQTT",
                mqtt_publisher=self.publish_command,
                broadcast_callback=self.broadcast_callback,
                loop=self.loop,
            )
        except Exception as e:
            print(f"Error procesando mensaje MQTT en {msg.topic}: {e}")

    def start(self):
        try:
            self.loop = asyncio.get_running_loop()
        except RuntimeError:
            self.loop = asyncio.get_event_loop()

        print(f"Iniciando conexión MQTT a {BROKER}:{PORT}...")
        try:
            self.client.connect_async(BROKER, PORT, 60)
            self.client.loop_start()
        except Exception as e:
            print(f"Error iniciando cliente MQTT: {e}")

    def publish_command(self, topic: str, payload: dict) -> bool:
        """Publica un comando JSON al broker MQTT hacia un dispositivo IoT."""
        try:
            msg = json.dumps(payload)
            result = self.client.publish(topic, msg, qos=1)
            if result.rc == mqtt.MQTT_ERR_SUCCESS:
                print(f"[MQTT ->] Comando publicado en {topic}: {msg}")
                return True
            print(f"[MQTT ERROR] Error publicando en {topic}: rc={result.rc}")
            return False
        except Exception as e:
            print(f"[MQTT ERROR] Error enviando comando: {e}")
            return False

    async def sniff_topic(self, topic: str, timeout: float = 3.0) -> Optional[Dict[str, Any]]:
        """Escucha un tópico MQTT y captura la telemetría en tiempo real para descubrir sus variables."""
        code = topic.strip("/").split("/")[-1]

        for candidate in (topic, code):
            if candidate in self.recent_payloads:
                cached = self.recent_payloads[candidate]
                if isinstance(cached, dict) and len(cached) > 0:
                    return cached

        if code in latest_metrics_state and "raw_payload" in latest_metrics_state[code]:
            raw = latest_metrics_state[code]["raw_payload"]
            if isinstance(raw, dict) and len(raw) > 0:
                return raw

        self.subscribe_topic(topic)
        start_t = asyncio.get_event_loop().time()
        while asyncio.get_event_loop().time() - start_t < timeout:
            for candidate in (topic, code):
                if candidate in self.recent_payloads:
                    cached = self.recent_payloads[candidate]
                    if isinstance(cached, dict) and len(cached) > 0:
                        return cached
            if code in latest_metrics_state and "raw_payload" in latest_metrics_state[code]:
                return latest_metrics_state[code]["raw_payload"]
            await asyncio.sleep(0.1)
        return None

    def stop(self):
        try:
            self.client.loop_stop()
            self.client.disconnect()
        except Exception as e:
            print(f"Error deteniendo MQTT principal: {e}")

        for _key, sc in self.secondary_clients.items():
            try:
                sc.loop_stop()
                sc.disconnect()
            except Exception:
                pass


def test_mqtt_connection(
    host: str,
    port: int = 1883,
    use_tls: bool = False,
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> Dict[str, Any]:
    """Prueba de conexión síncrona a un broker MQTT con credenciales y TLS."""
    connected = [False]
    error_msg = [None]

    test_client = mqtt.Client(client_id=f"bim_test_{id(connected)}")

    if use_tls or port == 8883:
        try:
            _configure_tls(test_client)
        except Exception:
            test_client.tls_set()

    if username:
        test_client.username_pw_set(username, password or "")

    def on_connect(c, userdata, flags, rc, properties=None):
        if rc == 0:
            connected[0] = True
        else:
            rc_reasons = {
                1: "Versión de protocolo incorrecta",
                2: "Identificador de cliente rechazado",
                3: "Servidor no disponible",
                4: "Usuario o contraseña inválidos",
                5: "No autorizado / TLS requerido",
            }
            error_msg[0] = rc_reasons.get(rc, f"Código de error MQTT {rc}")

    test_client.on_connect = on_connect

    try:
        test_client.connect_async(host, port, 10)
        test_client.loop_start()
        start_t = time.time()
        while not connected[0] and not error_msg[0] and (time.time() - start_t < 3.5):
            time.sleep(0.1)
        test_client.loop_stop()
        test_client.disconnect()
        if connected[0]:
            return {"success": True, "message": f"Conexión exitosa a {host}:{port}"}
        return {"success": False, "error": error_msg[0] or "Timeout conectando al Broker MQTT"}
    except Exception as e:
        return {"success": False, "error": f"Error de socket o TLS: {str(e)}"}
