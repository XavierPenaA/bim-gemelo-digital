import time
import json
import random
import os
import sqlite3
import paho.mqtt.client as mqtt

BROKER = "broker.hivemq.com"
PORT = 1883
BASE_TOPIC = "ucuenca/bim-iot/telemetry"
DB_PATH = os.path.join(os.path.dirname(__file__), "backend", "bim_iot.db")

client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"mock_physical_sensor_{random.randint(1000, 9999)}")
client.connect(BROKER, PORT, 60)
client.loop_start()

print(f"Mock Physical Sensor Script iniciado. Conectado a MQTT Broker: {BROKER}:{PORT}")
print("Consultando sensores de base de datos dinámicamente cada ciclo...\n")

def get_mqtt_sensors():
    default_sensors = [
        {"code": "SOLAR-001", "name": "Panel Solar Principal", "type": "Solar", "unit": "kW", "topic": f"{BASE_TOPIC}/SOLAR-001"},
        {"code": "TEMP-001", "name": "Sensor Temperatura Techo", "type": "Clima", "unit": "°C", "topic": f"{BASE_TOPIC}/TEMP-001"},
        {"code": "RED-001", "name": "Medidor Red Eléctrica", "type": "Red", "unit": "kW", "topic": f"{BASE_TOPIC}/RED-001"}
    ]
    if not os.path.exists(DB_PATH):
        return default_sensors
    try:
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        rows = cursor.execute("SELECT sensor_code, description, type, unit, topic_or_path, protocol FROM sensors").fetchall()
        conn.close()
        
        sensors = []
        for r in rows:
            # Solo simular los que están configurados como MQTT
            if r[5] in ('MQTT', None, ''):
                topic = r[4] if r[4] else f"{BASE_TOPIC}/{r[0]}"
                sensors.append({
                    "code": r[0],
                    "name": r[1] or r[0],
                    "type": r[2] or "Generic",
                    "unit": r[3] or "kW",
                    "topic": topic
                })
        return sensors if len(sensors) > 0 else default_sensors
    except Exception as e:
        return default_sensors

try:
    hour_float = 12.0
    while True:
        sensors = get_mqtt_sensors()
        for s in sensors:
            topic = s["topic"]
            
            # Generar datos según tipo
            value = 0.0
            stype = s["type"].lower()
            if "solar" in stype:
                value = max(0, 50 * (1 - abs(12 - hour_float)/6.0)) + random.uniform(-2, 2)
            elif "clima" in stype or "temp" in stype:
                value = 15 + 10 * (1 - abs(14 - hour_float)/10.0) + random.uniform(-1, 1)
            elif "red" in stype or "eléc" in stype or "elec" in stype:
                value = 20 + random.uniform(-5, 5)
            elif "iaq" in stype or "aire" in stype:
                value = 450 + random.uniform(-30, 60)
            else:
                value = 25.0 + random.uniform(-2, 2)

            payload = {
                "name": s["name"],
                "type": s["type"],
                "value": round(value, 2),
                "unit": s["unit"],
                "hour": hour_float,
                "yield": round(value * 0.1, 2) if "solar" in stype else 0
            }
            
            client.publish(topic, json.dumps(payload))
            print(f"[{s['code']}] Publicado en {topic}: {payload['value']} {s['unit']}")

        hour_float += 0.05
        if hour_float >= 24:
            hour_float = 0

        time.sleep(2)  # Enviar cada 2 segundos
except KeyboardInterrupt:
    print("\nDeteniendo script...")
finally:
    client.loop_stop()
    client.disconnect()
