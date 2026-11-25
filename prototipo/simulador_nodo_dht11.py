#!/usr/bin/env python3
"""
Simulador de Nodo Físico IoT (Raspberry Pi / ESP32) para Gemelo Digital BIM - Universidad de Cuenca.
Conecta a broker.hivemq.com (o broker personalizado), publica telemetría periódica
y escucha comandos de retorno (L1, L2, L3, alarma, servo) exactamente igual que la Raspberry Pi física.

Uso:
    python simulador_nodo_dht11.py
"""

import time
import json
import random
from datetime import datetime, timezone
import paho.mqtt.client as mqtt

# Parámetros estándar de conexión
BROKER = "broker.hivemq.com"
PORT = 1883
DEVICE_CODE = "DHT11-AULA"

TELEMETRY_TOPIC = f"ucuenca/bim-iot/telemetry/{DEVICE_CODE}"
COMMANDS_TOPIC  = f"ucuenca/bim-iot/commands/{DEVICE_CODE}"

# Estado interno del actuador (emula los relés, servo y buzzer físicos)
actuator_state = {
    "light_1_status": False,
    "light_2_status": False,
    "light_3_status": False,
    "alarm_status": False,
    "servo_angle": 0
}

def on_connect(client, userdata, flags, rc, properties=None):
    if rc == 0:
        print("=" * 60)
        print(f" Conectado exitosamente al Broker MQTT: {BROKER}:{PORT}")
        print(f" Nodo Simulado: {DEVICE_CODE}")
        print(f" Publicando telemetria en: {TELEMETRY_TOPIC}")
        print(f" Escuchando comandos en:   {COMMANDS_TOPIC}")
        print("=" * 60)
        client.subscribe(COMMANDS_TOPIC)
    else:
        print(f"[ERROR] Fallo de conexion MQTT, codigo: {rc}")

def on_message(client, userdata, msg):
    """Procesa comandos downlink enviados desde el Gemelo Digital BIM hacia este nodo."""
    try:
        payload = json.loads(msg.payload.decode('utf-8'))
        print(f"\n[COMANDO RECIBIDO DESDE BIM -> IoT] Topico: {msg.topic}")
        print(f"  Contenido: {payload}")

        method = payload.get("method")
        params = payload.get("params")

        if method == "setLight1":
            actuator_state["light_1_status"] = bool(params)
            print(f"  -> Luz 1 cambiada a: {'ENCENDIDA' if params else 'APAGADA'}")
        elif method == "setLight2":
            actuator_state["light_2_status"] = bool(params)
            print(f"  -> Luz 2 cambiada a: {'ENCENDIDA' if params else 'APAGADA'}")
        elif method == "setLight3":
            actuator_state["light_3_status"] = bool(params)
            print(f"  -> Luz 3 cambiada a: {'ENCENDIDA' if params else 'APAGADA'}")
        elif method == "resetAlarm":
            actuator_state["alarm_status"] = False
            print("  -> Alarma sonora silenciada/reseteada")
        elif method == "setServo":
            if params == "open" or params == "toggle":
                actuator_state["servo_angle"] = 90 if actuator_state["servo_angle"] == 0 else 0
            elif isinstance(params, (int, float)):
                actuator_state["servo_angle"] = int(params)
            print(f"  -> Servomotor posicionado en: {actuator_state['servo_angle']} grados")
        else:
            print(f"  -> Metodo desconocido: {method}")

    except Exception as e:
        print(f"[ERROR] Error procesando comando: {e}")

def main():
    client = mqtt.Client(client_id=f"sim_node_{DEVICE_CODE}_{int(time.time())}")
    client.on_connect = on_connect
    client.on_message = on_message

    print(f"Conectando a {BROKER}...")
    try:
        client.connect(BROKER, PORT, 60)
        client.loop_start()
    except Exception as e:
        print(f"No se pudo conectar a {BROKER}: {e}")
        return

    # Valores base realistas con fluctuación
    temp_base = 22.5
    hum_base = 58.0
    occupancy = 3
    co2_base = 450.0
    lux_base = 320.0

    step = 0
    try:
        while True:
            step += 1
            # Fluctuaciones físicas sintéticas
            temperature = round(temp_base + random.uniform(-0.4, 0.4) + (0.5 if actuator_state["light_1_status"] else 0.0), 1)
            humidity = round(max(30.0, min(90.0, hum_base + random.uniform(-0.8, 0.8))), 1)
            
            # Cada 10 ciclos cambia ligeramente la ocupación (simula personas entrando/saliendo detectadas por YOLO)
            if step % 10 == 0:
                occupancy = max(0, min(15, occupancy + random.choice([-1, 0, 1])))

            co2 = round(co2_base + (occupancy * 45) + random.uniform(-10, 10), 0)
            lux = round(lux_base + (180 if actuator_state["light_1_status"] else 0) + (180 if actuator_state["light_2_status"] else 0) + random.uniform(-5, 5), 0)

            # Si la temperatura supera los 28 °C o CO2 > 900 se activa alarma automática local
            if temperature > 28.0 or co2 > 950:
                actuator_state["alarm_status"] = True

            payload = {
                "device_id": DEVICE_CODE,
                "name": "Nodo Aula Inteligente UCuenca",
                "temperature": temperature,
                "humidity": humidity,
                "occupancy": occupancy,
                "co2": co2,
                "lux": lux,
                "light_1_status": actuator_state["light_1_status"],
                "light_2_status": actuator_state["light_2_status"],
                "light_3_status": actuator_state["light_3_status"],
                "alarm_status": actuator_state["alarm_status"],
                "servo_angle": actuator_state["servo_angle"],
                "timestamp": datetime.now(timezone.utc).isoformat()
            }

            msg_str = json.dumps(payload)
            client.publish(TELEMETRY_TOPIC, msg_str, qos=1)

            print(f"[{datetime.now().strftime('%H:%M:%S')}] Telemetria enviada -> Temp: {temperature} C | Hum: {humidity} % | Ocup: {occupancy} | L1: {actuator_state['light_1_status']} | L2: {actuator_state['light_2_status']} | Alarma: {actuator_state['alarm_status']}")
            
            time.sleep(2.0)

    except KeyboardInterrupt:
        print("\nDeteniendo simulador de nodo IoT...")
        client.loop_stop()
        client.disconnect()
        print("Desconectado.")

if __name__ == "__main__":
    main()
