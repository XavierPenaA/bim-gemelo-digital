#!/usr/bin/env python3
"""
Simulador de Nodo IoT Físico (Raspberry Pi + Sensores + Actuadores)
Para Gemelo Digital BIM - Universidad de Cuenca

Simula el comportamiento exacto y físico de un nodo en la edificación:
- Publica telemetría realista con modelo térmico de primer orden (Lumped Capacitance Model)
- Escucha comandos remotos bidireccionales desde el visor BIM 3D y motor de reglas
- Soporta comandos genéricos de edificación (setOpen, setState, toggleState, setLevel)
  y comandos de laboratorio Raspberry Pi (setLight1, setLight2, setLight3, resetAlarm, setServo)
- Conecta directamente a broker.hivemq.com
"""

import os
import time
import json
import math
import random
import threading
import sys
import paho.mqtt.client as mqtt

# =========================================================
# CONFIGURACION DE CONEXION MQTT
# =========================================================
BROKER = os.getenv("MQTT_BROKER", "broker.hivemq.com")
PORT = int(os.getenv("MQTT_PORT", "1883"))
DEVICE_CODE = os.getenv("DEVICE_CODE", "DHT11-AULA")

TELEMETRY_TOPIC = f"ucuenca/bim-iot/telemetry/{DEVICE_CODE}"
COMMANDS_TOPIC  = f"ucuenca/bim-iot/commands/{DEVICE_CODE}"

# =========================================================
# ESTADO DEL DISPOSITIVO Y ACTUADORES
# =========================================================
state = {
    "temperature": 22.0,
    "humidity": 55.0,
    "occupancy": 3,
    "co2": 460.0,
    "lux": 340.0,
    "light_1_status": True,
    "light_2_status": False,
    "light_3_status": False,
    "alarm_status": False,
    "servo_open": False,
    "open_pct": 0.0,
    "main_state": True,
    "power_level": 100.0
}

state_lock = threading.Lock()
running = True

# =========================================================
# CLIENTE MQTT (Compatible con Paho v1 y v2)
# =========================================================
try:
    mqtt_client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"sim_pi_{DEVICE_CODE}_{int(time.time())}")
except AttributeError:
    mqtt_client = mqtt.Client(client_id=f"sim_pi_{DEVICE_CODE}_{int(time.time())}")

def publish_telemetry():
    """Empaqueta y envia el estado completo de telemetria al broker."""
    with state_lock:
        payload = {
            "device_id": DEVICE_CODE,
            "name": f"Nodo Aula IoT ({DEVICE_CODE})",
            "type": "Clima",
            "value": round(state["temperature"], 2),
            "unit": "°C",
            "temperature": round(state["temperature"], 2),
            "humidity": round(state["humidity"], 1),
            "occupancy": state["occupancy"],
            "co2": round(state["co2"], 0),
            "lux": round(state["lux"], 0),
            "room_empty": (state["occupancy"] == 0),
            "light_1_status": state["light_1_status"],
            "light_2_status": state["light_2_status"],
            "light_3_status": state["light_3_status"],
            "alarm_status": state["alarm_status"],
            "servo_open": state["servo_open"],
            "open_pct": round(state["open_pct"], 1),
            "main_state": state["main_state"],
            "power_level": round(state["power_level"], 1),
            "timestamp": time.time()
        }

    data_str = json.dumps(payload)
    mqtt_client.publish(TELEMETRY_TOPIC, data_str, qos=1)

    l1 = "ON" if state["light_1_status"] else "OFF"
    l2 = "ON" if state["light_2_status"] else "OFF"
    l3 = "ON" if state["light_3_status"] else "OFF"
    vent = f"ABIERTO ({state['open_pct']:.0f}%)" if state["servo_open"] else "CERRADO (0%)"
    alarm = "ACTIVA" if state["alarm_status"] else "OK"
    
    print(f"[{time.strftime('%H:%M:%S')}] Telemetria -> Temp: {payload['temperature']} C | Hum: {payload['humidity']}% | Ocup: {payload['occupancy']}p | Vent: {vent} | L1={l1} L2={l2} L3={l3} | Alarma: {alarm}", flush=True)

def on_connect(client, userdata, flags, rc, properties=None):
    if rc == 0:
        print(f"\n[OK] Conectado exitosamente al broker MQTT ({BROKER}:{PORT})", flush=True)
        client.subscribe(COMMANDS_TOPIC, qos=1)
        print(f"[OK] Suscrito a canal de comandos BIM: {COMMANDS_TOPIC}", flush=True)
        print(f"[OK] Publicando telemetria en: {TELEMETRY_TOPIC}", flush=True)
        print("-" * 75, flush=True)
        publish_telemetry()
    else:
        print(f"[ERROR] Fallo de conexion MQTT, codigo: {rc}", flush=True)

def on_message(client, userdata, msg):
    """Procesa los comandos remotos enviados desde los botones del visor 3D BIM o motor de reglas."""
    global state
    try:
        raw_text = msg.payload.decode('utf-8', errors='ignore')
        cmd = json.loads(raw_text)
        method = cmd.get("method")
        params = cmd.get("params")

        with state_lock:
            # 1. Comandos de Ventilación y Apertura (setOpen / setServo)
            if method == "setOpen":
                val = float(params) if isinstance(params, (int, float)) else (100.0 if bool(params) else 0.0)
                state["open_pct"] = max(0.0, min(100.0, val))
                state["servo_open"] = state["open_pct"] > 0
                print(f"\n>>> [COMANDO BIM RECIBIDO] Ventilación regulada a: {state['open_pct']:.0f}% (Servo: {'ABIERTO' if state['servo_open'] else 'CERRADO'})", flush=True)

            elif method == "setServo":
                if isinstance(params, (int, float)):
                    deg = float(params)
                    state["servo_open"] = deg > 10
                    state["open_pct"] = min(100.0, (deg / 90.0) * 100.0)
                elif isinstance(params, bool):
                    state["servo_open"] = params
                    state["open_pct"] = 100.0 if params else 0.0
                elif params == "toggle":
                    state["servo_open"] = not state["servo_open"]
                    state["open_pct"] = 100.0 if state["servo_open"] else 0.0
                else:
                    state["servo_open"] = not state["servo_open"]
                    state["open_pct"] = 100.0 if state["servo_open"] else 0.0
                print(f"\n>>> [COMANDO BIM RECIBIDO] Servomotor accionado -> Estado: {'ABIERTO' if state['servo_open'] else 'CERRADO'} ({state['open_pct']:.0f}%)", flush=True)

            # 2. Comandos Genéricos de Edificación (Estado y Nivel)
            elif method == "setState":
                state["main_state"] = bool(params)
                print(f"\n>>> [COMANDO BIM RECIBIDO] Estado general conmutado a: {'ACTIVO' if state['main_state'] else 'INACTIVO'}", flush=True)

            elif method == "toggleState":
                state["main_state"] = not state.get("main_state", True)
                print(f"\n>>> [COMANDO BIM RECIBIDO] Estado general alternado a: {'ACTIVO' if state['main_state'] else 'INACTIVO'}", flush=True)

            elif method == "setLevel":
                lvl = float(params) if isinstance(params, (int, float)) else 50.0
                state["power_level"] = max(0.0, min(100.0, lvl))
                print(f"\n>>> [COMANDO BIM RECIBIDO] Nivel de potencia establecido a: {state['power_level']:.0f}%", flush=True)

            # 3. Comandos de Luces y Alarma (Raspberry Pi Aula)
            elif method == "setLight1":
                state["light_1_status"] = bool(params)
                print(f"\n>>> [COMANDO BIM RECIBIDO] Luz 1 establecida a: {'ON' if state['light_1_status'] else 'OFF'}", flush=True)

            elif method == "setLight2":
                state["light_2_status"] = bool(params)
                print(f"\n>>> [COMANDO BIM RECIBIDO] Luz 2 establecida a: {'ON' if state['light_2_status'] else 'OFF'}", flush=True)

            elif method == "setLight3":
                state["light_3_status"] = bool(params)
                print(f"\n>>> [COMANDO BIM RECIBIDO] Luz 3 establecida a: {'ON' if state['light_3_status'] else 'OFF'}", flush=True)

            elif method == "resetAlarm":
                state["alarm_status"] = False
                print(f"\n>>> [COMANDO BIM RECIBIDO] Alarma silenciada / reseteada por usuario BIM.", flush=True)

            # Reevaluar lógica de alarma energética
            any_light = state["light_1_status"] or state["light_2_status"] or state["light_3_status"]
            if state["occupancy"] == 0 and any_light:
                state["alarm_status"] = True

        # Responder publicando el nuevo estado inmediatamente
        publish_telemetry()

    except Exception as e:
        print(f"[ERROR] Error procesando comando MQTT: {e}", flush=True)

mqtt_client.on_connect = on_connect
mqtt_client.on_message = on_message

# =========================================================
# MODELO FÍSICO TÉRMICO Y SIMULACIÓN EN TIEMPO REAL
# =========================================================
def simulation_loop():
    global running
    counter = 0

    while running:
        time.sleep(2.0)
        counter += 1

        with state_lock:
            # 1. Ganancias térmicas internas (Personas + Luces)
            occupant_heat = state["occupancy"] * 0.006
            lights_heat = (
                (0.003 if state["light_1_status"] else 0) +
                (0.003 if state["light_2_status"] else 0) +
                (0.003 if state["light_3_status"] else 0)
            )
            heat_gain = occupant_heat + lights_heat

            # 2. Refrigeración por Ventilación Natural (Servomotor de Ventana)
            # Si el servomotor está abierto (>0%), ingresa aire fresco exterior (19.5 °C)
            vent_factor = (state["open_pct"] / 100.0) if state["servo_open"] else 0.0
            cooling_rate = vent_factor * 0.025 * max(0.0, state["temperature"] - 19.5)

            # 3. Disipación pasiva de envolvente hacia equilibrio ambiental (20.5 °C)
            passive_loss = 0.002 * (state["temperature"] - 20.5)

            # 4. Ruido gaussiano mínimo de sensor físico calibrado
            sensor_noise = random.uniform(-0.015, 0.015)

            # Integración discreta de temperatura dT
            dT = heat_gain - cooling_rate - passive_loss + sensor_noise
            state["temperature"] = max(18.5, min(28.0, state["temperature"] + dT))

            # 5. Dinámica de humedad relativa correlacionada
            hum_noise = random.uniform(-0.1, 0.1)
            state["humidity"] = max(45.0, min(75.0, state["humidity"] - (dT * 0.5) + hum_noise))

            # 5b. Dinámica física de CO2 (ppm) e Iluminancia (lux)
            lights_on = int(state["light_1_status"]) + int(state["light_2_status"]) + int(state["light_3_status"])
            co2_target = max(400.0, 415.0 + state["occupancy"] * 58.0 - vent_factor * 140.0)
            state["co2"] = max(390.0, min(1800.0, state["co2"] + 0.04 * (co2_target - state["co2"]) + random.uniform(-1.5, 1.5)))

            local_h = (time.localtime().tm_hour + time.localtime().tm_min / 60.0)
            daylight_lux = max(40.0, 260.0 * math.sin((local_h - 6.0) * math.pi / 12.0)) if 6.0 <= local_h <= 18.0 else 35.0
            lux_target = daylight_lux + lights_on * 85.0
            state["lux"] = max(20.0, min(1200.0, state["lux"] + 0.12 * (lux_target - state["lux"]) + random.uniform(-2.0, 2.0)))

            # 6. Variación esporádica de ocupación cada 15 ciclos (~30s)
            if counter % 15 == 0:
                change = random.choice([-1, 0, 0, 1])
                new_occ = max(0, min(8, state["occupancy"] + change))
                if new_occ != state["occupancy"]:
                    state["occupancy"] = new_occ

            # 7. Regla de seguridad energética en el nodo
            any_light = state["light_1_status"] or state["light_2_status"] or state["light_3_status"]
            if state["occupancy"] == 0 and any_light:
                if not state["alarm_status"]:
                    state["alarm_status"] = True
                    print(f"\n[ALERTA ENERGETICA] Aula vacia con luces encendidas. Alarma ACTIVADA.", flush=True)
            else:
                if state["alarm_status"] and state["occupancy"] > 0:
                    state["alarm_status"] = False
                    print(f"\n[OK] Ingresaron personas al aula. Alarma desactivada.", flush=True)

        publish_telemetry()

# =========================================================
# PUNTO DE ENTRADA
# =========================================================
if __name__ == "__main__":
    print("=" * 75, flush=True)
    print("SIMULADOR DE NODO IOT RASPBERRY PI -> GEMELO DIGITAL BIM", flush=True)
    print(f"Dispositivo : {DEVICE_CODE}", flush=True)
    print(f"Broker MQTT : {BROKER}:{PORT}")
    print(f"Topico Telem: {TELEMETRY_TOPIC}", flush=True)
    print(f"Topico Cmds : {COMMANDS_TOPIC}", flush=True)
    print("=" * 75, flush=True)
    print("Iniciando conexion...", flush=True)

    try:
        mqtt_client.connect(BROKER, PORT, 60)
        mqtt_client.loop_start()

        # Iniciar hilo de simulacion periodica
        sim_thread = threading.Thread(target=simulation_loop, daemon=True)
        sim_thread.start()

        print("\nInstrucciones de prueba:", flush=True)
        print("- Deja esta ventana abierta simulando el nodo.", flush=True)
        print("- En el visor BIM (http://localhost:5173), interactúa con luces, ventilación o reglas.", flush=True)
        print("- Veras los comandos llegar aqui en tiempo real y la temperatura responder fisicamente.", flush=True)
        print("- Presiona Ctrl+C para detener el simulador.\n", flush=True)

        while True:
            time.sleep(1)

    except KeyboardInterrupt:
        print("\nDeteniendo simulador...", flush=True)
        running = False
        mqtt_client.loop_stop()
        mqtt_client.disconnect()
        print("Simulador detenido correctamente.", flush=True)
