import os
import ssl
import time
import json
import threading
import cv2
from ultralytics import YOLO
import paho.mqtt.client as mqtt
from gpiozero import LED, Buzzer, Button, Servo
import adafruit_dht
import board
import atexit

# =========================================================
# CONFIGURACIÓN DEL GEMELO DIGITAL (Sin ThingsBoard ni HiveMQ)
# =========================================================
# Broker MQTT privado EMQX 5.8 configurable por variable de entorno
MQTT_BROKER = os.getenv("MQTT_BROKER", "localhost")
MQTT_PORT = int(os.getenv("MQTT_PORT", "1883"))
MQTT_USERNAME = os.getenv("MQTT_USERNAME")
MQTT_PASSWORD = os.getenv("MQTT_PASSWORD")
MQTT_USE_TLS = os.getenv("MQTT_USE_TLS", "false").lower() == "true" or MQTT_PORT == 8883

# Identificador único de este nodo / aula en el campus
DEVICE_CODE = os.getenv("DEVICE_CODE", "DHT11-AULA")

# Tópicos estándar para comunicación bidireccional
TELEMETRY_TOPIC = f"ucuenca/bim-iot/telemetry/{DEVICE_CODE}"
COMMANDS_TOPIC  = f"ucuenca/bim-iot/commands/{DEVICE_CODE}"

# =========================================================
# CONFIGURACIÓN HARDWARE (GPIO Raspberry Pi 5)
# =========================================================
led1 = LED(17)
led2 = LED(27)
led3 = LED(22)

btn_light1 = Button(24, pull_up=True, bounce_time=0.2)
btn_light2 = Button(25, pull_up=True, bounce_time=0.2)
btn_light3 = Button(8,  pull_up=True, bounce_time=0.2)
btn_alarm_reset = Button(26, pull_up=True, bounce_time=0.2)

buzzer = Buzzer(18)
servo = Servo(12, min_pulse_width=0.5/1000, max_pulse_width=2.5/1000)
servo.min()

dht_sensor = adafruit_dht.DHT11(board.D4, use_pulseio=False)

occupancy_count = 0
alarm_active = False
last_valid_temp = 20.0
last_valid_hum = 50.0

def cleanup_gpio():
    try:
        led1.close(); led2.close(); led3.close()
        buzzer.close(); servo.close()
        btn_light1.close(); btn_light2.close(); btn_light3.close()
        btn_alarm_reset.close()
        print("\n[GPIO] Pines liberados correctamente.")
    except Exception:
        pass

atexit.register(cleanup_gpio)

# =========================================================
# MQTT Y SINCRONIZACIÓN BIDIRECCIONAL CON EL BIM
# =========================================================
try:
    mqtt_client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"rp5_edge_{DEVICE_CODE}")
except AttributeError:
    mqtt_client = mqtt.Client(client_id=f"rp5_edge_{DEVICE_CODE}")

if MQTT_USERNAME:
    mqtt_client.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD or "")
if MQTT_USE_TLS:
    mqtt_client.tls_set_context(ssl.create_default_context())

def sync_state_to_bim():
    """
    Publica el estado completo actual (luces, alarma, ambiente, ocupación)
    directamente al Gemelo Digital BIM.
    """
    payload = {
        "device_id": DEVICE_CODE,
        "name": "Nodo Aula IoT (Pi 5)",
        "type": "Clima",
        "value": last_valid_temp,
        "unit": "°C",
        "temperature": last_valid_temp,
        "humidity": last_valid_hum,
        "occupancy": occupancy_count,
        "room_empty": (occupancy_count == 0),
        "light_1_status": led1.is_lit,
        "light_2_status": led2.is_lit,
        "light_3_status": led3.is_lit,
        "alarm_status": alarm_active,
        "timestamp": time.time()
    }
    try:
        mqtt_client.publish(TELEMETRY_TOPIC, json.dumps(payload), qos=1)
        print(f"[MQTT → BIM] Telemetría enviada: L1={led1.is_lit} L2={led2.is_lit} L3={led3.is_lit} Alarma={alarm_active} Ocup={occupancy_count}")
    except Exception as e:
        print(f"[MQTT Error] Error enviando telemetría: {e}")

def toggle_light_and_sync(led_obj, nombre):
    led_obj.toggle()
    print(f"[BOTÓN FÍSICO] {nombre} cambiado a: {led_obj.is_lit}")
    sync_state_to_bim()

def reset_alarm_manually():
    global alarm_active
    alarm_active = False
    buzzer.off()
    servo.min()
    print("[BOTÓN FÍSICO] Alarma silenciada manualmente.")
    sync_state_to_bim()

btn_light1.when_pressed = lambda: toggle_light_and_sync(led1, "Luz 1")
btn_light2.when_pressed = lambda: toggle_light_and_sync(led2, "Luz 2")
btn_light3.when_pressed = lambda: toggle_light_and_sync(led3, "Luz 3")
btn_alarm_reset.when_pressed = reset_alarm_manually

def on_connect(client, userdata, flags, rc, properties=None):
    if rc == 0:
        print(f"[MQTT ✓] Conectado al broker {MQTT_BROKER}:{MQTT_PORT}")
        # Suscribirse al canal de órdenes que envía el Gemelo Digital BIM
        client.subscribe(COMMANDS_TOPIC, qos=1)
        print(f"[MQTT ✓] Escuchando comandos en: {COMMANDS_TOPIC}")
        sync_state_to_bim()
    else:
        print(f"[MQTT ✗] Error de conexión, código: {rc}")

def on_message(client, userdata, msg):
    """
    Recibe órdenes en tiempo real desde los botones del visor BIM
    """
    global alarm_active
    try:
        raw_text = msg.payload.decode('utf-8')
        print(f"[BIM → RASPBERRY] Comando recibido: {raw_text}")
        data = json.loads(raw_text)
        method = data.get("method")
        params = data.get("params")

        if method == "setLight1":
            if params: led1.on()
            else: led1.off()
            print(f"[ACTUADOR] Luz 1 establecida a {led1.is_lit}")

        elif method == "setLight2":
            if params: led2.on()
            else: led2.off()
            print(f"[ACTUADOR] Luz 2 establecida a {led2.is_lit}")

        elif method == "setLight3":
            if params: led3.on()
            else: led3.off()
            print(f"[ACTUADOR] Luz 3 establecida a {led3.is_lit}")

        elif method == "resetAlarm":
            alarm_active = False
            buzzer.off()
            servo.min()
            print("[ACTUADOR] Alarma desactivada por comando BIM.")

        elif method == "setServo":
            if servo.value > 0:
                servo.min()
                print("[ACTUADOR] Servo cerrado/mínimo.")
            else:
                servo.max()
                print("[ACTUADOR] Servo abierto/máximo.")

        # Re-publicar estado actualizado inmediatamente al Gemelo BIM
        sync_state_to_bim()

    except Exception as e:
        print(f"[ERROR COMANDO] Error procesando comando: {e}")

mqtt_client.on_connect = on_connect
mqtt_client.on_message = on_message
mqtt_client.connect(MQTT_BROKER, MQTT_PORT, 60)
mqtt_client.loop_start()

# =========================================================
# VISIÓN ARTIFICIAL (YOLOv8 - Detección de Personas)
# =========================================================
def vision_thread():
    global occupancy_count
    try:
        model = YOLO('yolov8n.pt')
        cap = cv2.VideoCapture(0)
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

        while cap.isOpened():
            ret, frame = cap.read()
            if not ret: break

            results = model(frame, classes=[0], conf=0.50, verbose=False)
            occupancy_count = len(results[0].boxes)

            annotated_frame = results[0].plot()
            estado_texto = "VACIO" if occupancy_count == 0 else f"OCUPADO ({occupancy_count})"
            cv2.putText(
                annotated_frame, f'Estado: {estado_texto} | Alarma: {alarm_active}',
                (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.7,
                (0, 0, 255) if alarm_active else (0, 255, 0), 2
            )
            cv2.imshow('Gemelo Digital BIM - Nodo Pi 5', annotated_frame)
            if cv2.waitKey(1) & 0xFF == ord('q'): break

        cap.release()
        cv2.destroyAllWindows()
    except Exception as e:
        print(f"[VISIÓN] Aviso: Cámara o YOLO no disponible ({e}). Continuando con sensores.")

t_vision = threading.Thread(target=vision_thread, daemon=True)
t_vision.start()

# =========================================================
# BUCLE PRINCIPAL DE MONITOREO
# =========================================================
print("\n[GEMELO DIGITAL IoT] Sistema iniciado y sincronizado.")
print(f"-> Telemetría enviada a: {TELEMETRY_TOPIC}")
print(f"-> Comandos recibidos en: {COMMANDS_TOPIC}")
print("-> Presiona Ctrl+C para salir.\n")

try:
    while True:
        any_led_on = led1.is_lit or led2.is_lit or led3.is_lit

        # Lógica de detección de despilfarro energético: luces encendidas en aula vacía
        if occupancy_count == 0 and any_led_on:
            if not alarm_active:
                alarm_active = True
                buzzer.on()
                servo.max()
                print("[ALERTA ENERGÉTICA] Luces encendidas en cuarto vacío. Alarma ACTIVADA.")
                sync_state_to_bim()
        else:
            if alarm_active:
                alarm_active = False
                buzzer.off()
                servo.min()
                print("[NORMAL] Condición segura. Alarma DESACTIVADA.")
                sync_state_to_bim()

        # Lectura de sensor ambiental DHT11
        try:
            t = dht_sensor.temperature
            h = dht_sensor.humidity
            if t is not None and h is not None:
                last_valid_temp, last_valid_hum = t, h
        except RuntimeError:
            pass

        # Publicación periódica al Gemelo Digital
        sync_state_to_bim()
        time.sleep(2)

except KeyboardInterrupt:
    print("\n[SISTEMA] Cerrando limpiamente...")
    try:
        dht_sensor.exit()
    except Exception:
        pass
    mqtt_client.loop_stop()
    mqtt_client.disconnect()
