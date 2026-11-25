# Software Design Document (SDD)
## Prototipo de Gemelo Digital BIM + IoT (Edificación & Energía Solar)
### Campus Central y Facultad de Arquitectura — Universidad de Cuenca

* **Código de Proyecto:** UCUENCA-BIM-IOT-DT-2026
* **Versión:** 1.1.1-research (Dispositivos Unificados & Reglas en Lenguaje Natural)
* **Metodología:** Spec-Driven Development (SDD)
* **Estado:** Evolución Activa de Especificación (Fase de Reproducibilidad e Investigación)

---

## 1. Resumen y Objetivos del Prototipo

El objetivo de este proyecto es implementar un sistema completo de **Gemelo Digital Ciberfísico para Edificaciones e Instalaciones Universitarias**, integrando visualización 3D Open-BIM de alto rendimiento en la web con monitoreo y control bidireccional IoT en tiempo real, gestión de inventario espacial y automatización de borde para eficiencia energética.

### Objetivos Clave:
1. **Visualización BIM Nativa y Optimizada:** Superar el colapso de los navegadores al renderizar archivos IFC monolíticos (100+ MB) mediante el motor de fragmentos binarios `.frag` (That Open Engine / WebAssembly), alcanzando 60 FPS estables, reducción del 82% en peso de red y tiempos de carga inferiores a 3.5 segundos.
2. **Ingesta y Control Bidireccional IoT en Tiempo Real:** Establecer canales de comunicación desacoplados basados en MQTT y WebSockets para telemetría de alta frecuencia (temperatura, humedad, energía solar, red eléctrica) y emisión de comandos de control (*Downlink*) desde el visor 3D hacia actuadores físicos (iluminación, servomotores y alarmas) en menos de 50 ms.
3. **Visión Artificial en Borde para Detección de Despilfarro:** Implementar un nodo físico con Raspberry Pi 5 y cámara que ejecute YOLOv8 en tiempo real para contar personas en aulas. Si el espacio está desierto pero las luces continúan encendidas, el nodo activa alarmas locales y notifica al gemelo digital.
4. **Trazabilidad Ciberfísica y Gestión de Activos (BLIR con QR):** Vincular objetos del modelo BIM (`GlobalId`) con bienes físicos mediante códigos QR de alta densidad. Permitir el escaneo móvil con la cámara para enfocar el objeto en 3D (*Fly-to*), registrar préstamos entre aulas, auditar cambios de coordenadas tridimensionales con gizmos 3D y revertir estados históricos ("Time-Travel").
5. **Motor de Reglas y Automatizaciones en Borde:** Permitir la creación de reglas lógicas IF-THEN configurables con umbrales (`>`, `<`, `==`, `!=`), severidades y temporizadores anti-rebote (*cooldown*) que disparen alertas en el visor y apaguen actuadores automáticamente.
6. **Plataforma Administrativa y Arquitectura Abierta:** Administrador web con subida y conversión automática de modelos IFC a `.frag`, sniffer de variables MQTT en caliente, catálogo de sensores y tablero de Business Intelligence con consultas agregadas.
7. **Diseño Institucional (UI/UX UCuenca):** Interfaz sobria y funcional alineada a la identidad visual de la Universidad de Cuenca (Azul `#001781`, Rojo `#D2070F`, blanco y pizarra neutra).
8. **Pipeline Canónico de Ingesta Unificada de Sensores:** Normalizar la entrada de cualquier sensor sin importar su protocolo (MQTT, HTTP REST Push, HTTP Polling, ThingsBoard, Simuladores) ni las métricas enviadas, preservando todas las variables numéricas en el histórico temporal sin acoplamiento a nombres rígidos.
9. **Analítica Preventiva y Predictiva Agnóstica con Machine Learning:** Motor analítico desacoplado de la magnitud física que combine detección de anomalías y desgaste mecánico/eléctrico (CBM) con pronóstico temporal supervisado multi-horizonte (+1h a +24h) con Scikit-Learn Ridge, covariables exógenas de Open-Meteo y prescripción dinámica derivada de las reglas del usuario.
10. **Unificación de Nodos IoT y UX Guiada en Lenguaje Natural (v1.1.2):** Consolidación de dispositivos físicos en un solo registro con N variables activas y N actuadores, eliminando la duplicación en pseudo-sensores. Motor de reglas intuitivo ("Human-Centered UX") accesible para cualquier usuario mediante autodescubrimiento de variables por sensor, conmutación visual entre reactivo y predictivo anticipado (+15m), catálogo de órdenes humanas (persianas, luces, alarma), plantillas de 1 clic y visualización predictiva interactiva (`WidgetPredictiveForecast`).

---

### 1.1 Matriz de Requerimientos Funcionales (IEEE Std 830 / ISO/IEC/IEEE 29148)

| ID | Requerimiento Funcional | Descripción y Criterio de Aceptación | Componente Responsable |
|:---:|:---|:---|:---|
| **RF-01** | Visualización BIM Web 60 FPS | Renderizado de modelos de edificación (IFC2X3/IFC4) convertidos a formato `.frag` (That Open Engine) a $\ge 55$ FPS constantes sin colapso de memoria. | `BimViewerFrag.jsx`, `convert_to_frag.mjs` |
| **RF-02** | Ingesta de Telemetría Multivariable | Recepción y procesamiento continuo de telemetría IoT mediante MQTT y HTTP REST Push con frecuencia de muestreo de hasta 1 Hz. | `unified_ingestion.py`, `mqtt_client.py` |
| **RF-03** | Control Bidireccional Downlink | Publicación de comandos de control hacia actuadores físicos (luces, servos, alarmas) con latencia $< 50$ ms desde el visor 3D o motor de reglas. | `mqtt_client.py`, `DeviceList.jsx`, `BimViewerFrag.jsx` |
| **RF-04** | Detección de Despilfarro por Visión | Inferencia de ocupación en tiempo real con YOLOv8 en Raspberry Pi 5. Si aula vacía y luces encendidas $\to$ disparo de alarma y notificación. | `gemelo_digital_raspberry.py` |
| **RF-05** | Trazabilidad Ciberfísica BLIR con QR | Identificación unívoca de activos mediante códigos QR, escaneo por cámara móvil con animación orbital *Fly-to* 3D y auditoría de cambios. | `AssetManagement.jsx`, `QrCodeModal.jsx`, `QrScannerModal.jsx` |
| **RF-06** | Reversión Histórica Espacial | Mecanismo "Time-Travel" para revertir la posición tridimensional y estado de custodia de cualquier activo a una instantánea histórica previa. | `asset_history`, `main.py (/api/assets/revert)` |
| **RF-07** | Motor de Reglas en Caliente | Creación y evaluación continua de reglas IF-THEN con umbrales configurables, temporizador anti-rebote (*cooldown*) y acciones compuestas. | `rule_automations`, `RulesView.jsx`, `unified_ingestion.py` |
| **RF-08** | Descubrimiento Automático de Sensores | Sniffer MQTT que analiza el payload entrante de brokers remotos y auto-detecta las variables físicas disponibles para registro en 1 clic. | `DeviceDiscoveryWizard.jsx`, `/api/integrations/mqtt/sniff` |
| **RF-09** | Pipeline Canónico de Ingesta | Normalizador multi-protocolo agnóstico que extrae todas las métricas numéricas sin acoplamiento a nombres rígidos de variables. | `unified_ingestion.py`, `/api/telemetry/ingest` |
| **RF-10** | Gemelo Predictivo con Machine Learning | Inferencia supervisada multi-horizonte (+6h, +12h, +24h) con Scikit-Learn Ridge, lags autorregresivos, armónicos diurnos y clima Open-Meteo. | `analytics_engine.py`, `WidgetPredictiveForecast` |
| **RF-11** | Diagnóstico Preventivo de Activos | Detección de picos (Rolling Z-Score), deriva de tendencia lenta (Trend Drift OLS) y mantenimiento por condición (CBM) contra vida útil. | `analytics_engine.py`, `preventive_anomalies` |
| **RF-12** | Asistente NLU y Tableros Dinámicos | Generación de tableros de analítica interactiva mediante procesamiento de lenguaje natural local (Zero-Token SLM) y widgets modulares. | `Analitica.jsx`, `AIDashboardPromptBar` |

---

### 1.2 Matriz de Requerimientos No Funcionales (RNF)

| ID | Requerimiento No Funcional | Métrica / Estándar de Referencia | Validación Empírica |
|:---:|:---|:---|:---|
| **RNF-01** | Rendimiento y Tasa de Cuadros | $\ge 55$ FPS estables en órbita continua; TTI $< 3.5\text{ s}$ en modelos de $100+\text{ MB}$. | Medido con DevTools Performance en modelo de Arquitectura (102.2 MB). |
| **RNF-02** | Latencia de Red End-to-End | Latencia media de telemetría IoT $< 50\text{ ms}$; latencia de comando downlink $< 50\text{ ms}$. | Cronometrado entre broker HiveMQ y frontend WebSocket. |
| **RNF-03** | Estabilidad y Anti-Rebote | Cero disparos repetitivos o saturación de base de datos gracias a cooldown parametrizable ($\ge 5\text{ s}$). | Validado con pruebas de estrés de telemetría a 10 Hz. |
| **RNF-04** | Eficiencia Computacional ML | Tiempo de entrenamiento e inferencia del modelo Ridge $< 5\text{ ms}$ en CPU de servidor. | Benchmarking de `sklearn.linear_model.Ridge` en `analytics_engine.py`. |
| **RNF-05** | Agnosticismo Físico del Modelo | El pipeline no asume magnitudes predeterminadas; opera con cualquier variable escalar o vectorial. | Validado con temperatura, humedad, CO2, potencia solar, tensión y ocupación. |
| **RNF-06** | Usabilidad Institucional (UX/UI) | Calificación de usabilidad System Usability Scale (SUS) $> 68\text{ puntos}$ (Buena/Excelente). | Metodología de validación empírica con usuarios (Piattini et al.). |
| **RNF-07** | Interoperabilidad de Estándares | Cumplimiento estricto de ISO 10303-21 (STEP), ISO 16739 (IFC2X3/IFC4) e ISO 23247 (Gemelos Digitales). | Validado con parser nativo y transpilador web-ifc/fragments. |
| **RNF-08** | Reproducibilidad Científica (SDD) | Trazabilidad 100% auditable entre especificación formal (`SPEC.md`), modelos de base de datos y código. | Metodología Spec-Driven Development (SDD) con contratos Pydantic. |

---

## 2. Arquitectura del Sistema

```text
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                                FRONTEND WEB (Vite + React 18)                               │
│                                                                                             │
│   ┌──────────────────────────────────────────────┐  ┌────────────────────────────────────┐  │
│   │           LAYOUT & MÓDULOS DE NEGOCIO        │  │     VISOR 3D (THAT OPEN ENGINE)    │  │
│   │  - Estilo Institucional UCuenca              │  │  - FragmentsManager (.frag)        │  │
│   │  - Monitor 3D (KPI Cards, Balance Solar)     │◄─┼─► Renderizado instanciado 60 FPS   │  │
│   │  - Inventario Semántico & Filtro de Aulas    │  │  - Gizmo 3D TransformControls      │  │
│   │  - Gestión de Activos BLIR & Historial       │  │  - Sprites Canvas 2D interactivos  │  │
│   │  - Escáner QR con Cámara & Lote Imprimible   │  │  - Resaltador Highlighter & Raycast│  │
│   │  - Históricos BI & Analítica Energética      │  │  - Aislamiento de Pisos (Corte)    │  │
│   │  - Módulo Predictivo (Slider de Tiempo +24h) │  │  - Mapas de Calor Predictivos      │  │
│   │  - Diagnóstico Preventivo & Alertas CBM      │  │  - Botones de Actuador en Escena   │  │
│   │  - Panel Admin (Subida IFC, Sniffer, Reglas) │  │                                    │  │
│   └──────────────────────────────────────────────┘  └────────────────────────────────────┘  │
│                         ▲                                        ▲                          │
└─────────────────────────┼────────────────────────────────────────┼──────────────────────────┘
                          │ WebSocket (/ws/telemetry)              │ HTTP REST (/api/...)
┌─────────────────────────┴────────────────────────────────────────┴──────────────────────────┐
│                             BACKEND MIDDLEWARE (Python / FastAPI)                           │
│                                                                                             │
│   ┌─────────────────────────────────────────────────────────────────────────────────────┐   │
│   │                 PIPELINE CANÓNICO DE INGESTA UNIFICADA DE TELEMETRÍA                │   │
│   │  - Normalizador Universal Multi-Métrica (Desacoplado de variables específicas)      │   │
│   │  - Adaptadores: MQTT Paho | REST Push (/api/telemetry/ingest) | HTTP Poll | TB | Sim│   │
│   │  - Extracción y almacenamiento automático de todas las claves numéricas             │   │
│   └──────────────────────────────────────────┬──────────────────────────────────────────┘   │
│                                              │                                              │
│   ┌──────────────────────────────────────────┴───┐  ┌────────────────────────────────────┐  │
│   │      SERVICIOS DE COMUNICACIÓN Y CONTEXTO    │  │   MOTORES ANALÍTICOS Y REGLAS      │  │
│   │  - WebSocket Hub (Broadcast asíncrono 2s)    │  │  - Motor de Reglas en Borde (IF-THEN│  │
│   │  - TelemetryMQTTClient (Paho MQTT v1 & v2)   │  │  - MOTOR PREVENTIVO: Z-score móvil, │  │
│   │  - Conector Multi-Broker TLS (Puerto 8883)   │  │    deriva de tendencia, desgaste CBM│  │
│   │  - Sniffer Dinámico de Tópicos y Variables   │  │  - MOTOR PREDICTIVO: Forecasting    │  │
│   │  - ThingsBoard REST API Client               │  │    multi-horizonte con Open-Meteo   │  │
│   │  - Servicio Meteorológico Abierto (Cuenca API│  │    (Temp ext, Radiación, Horarios) │  │
│   │  - Parser STEP ISO 10303-21 & IFC -> .frag   │  │  - Consultas Agregadas BI & Histrico│  │
│   └──────────────────────────────────────────────┘  └────────────────────────────────────┘  │
└─────────────────────────▲────────────────────────────────────────▲──────────────────────────┘
                          │ Lectura / Escritura                    │ MQTT Pub / Sub & REST Push
┌─────────────────────────▼────────────────────────┐ ┌─────────────▼──────────────────────────┐
│      PERSISTENCIA (PostgreSQL / SQLite)          │ │         BUS DE EVENTOS Y PROTOCOLOS     │
│                                                  │ │                                        │
│   Base de Datos Relacional (bim_iot.db):         │ │   1. Broker MQTT: broker.hivemq.com    │
│   - users                 - bim_assets           │ │      - ucuenca/bim-iot/telemetry/{id}  │
│   - models                - asset_history        │ │      - ucuenca/bim-iot/commands/{id}   │
│   - sensors (+profile)    - telemetry_records    │ │   2. HTTP REST Push:                   │
│   - model_sensor_links    - rule_automations     │ │      - POST /api/telemetry/ingest      │
│   - telemetry_forecasts   - preventive_anomalies │ │   3. API Clima: Open-Meteo (Cuenca)    │
└──────────────────────────────────────────────────┘ └─────────────▲──────────────────────────┘
                                                                   │ Telemetría / Comandos
┌──────────────────────────────────────────────────────────────────┴──────────────────────────┐
│                                  BORDE FÍSICO Y HARDWARE IOT                                │
│                                                                                             │
│   ┌──────────────────────────────────────────────┐  ┌────────────────────────────────────┐  │
│   │       NODO REAL FÍSICO (Raspberry Pi 5)      │  │        SUITE DE SIMULADORES        │  │
│   │  - 3 LEDs (L1, L2, L3 en GPIO 17, 27, 22)    │  │  - simulador_nodo_iot.py (Pi 5)    │  │
│   │  - 4 Pulsadores locales con debounce         │  │  - simulador_nodo_dht11.py (CO2)   │  │
│   │  - Buzzer (GPIO 18) + Servo (GPIO 12)        │  │  - mock_physical_sensor.py (Solar) │  │
│   │  - Sensor DHT11 Temperatura/Humedad (D4)     │  │  - Nodos Genéricos (CO2, kWh, etc) │  │
│   │  - Visión Artificial: YOLOv8n (Cámara USB)   │  │                                    │  │
│   └──────────────────────────────────────────────┘  └────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Modelo de Datos Exhaustivo (PostgreSQL / SQLite)

El esquema relacional opera bajo SQLAlchemy ORM (`database.py` y `db_models.py`), diseñado para soportar indistintamente PostgreSQL en entornos de producción o SQLite local (`bim_iot.db`) sin modificaciones de código.

```text
  +------------------+         +-------------------+         +---------------------+
  |      users       |         |      models       |         |       sensors       |
  +------------------+         +-------------------+         +---------------------+
  | id (UUID) [PK]   |<----+   | id (UUID) [PK]    |<----+   | id (UUID) [PK]      |<----+
  | username         |     +---| uploaded_by [FK]  |     |   | sensor_code (UK)    |     |
  | password_hash    |         | name              |     |   | type                |     |
  | role             |         | description       |     |   | status              |     |
  | created_at       |         | ifc_file_path     |     |   | protocol            |     |
  +------------------+         | frag_file_path    |     |   | endpoint            |     |
                               | upload_date       |     |   | port                |     |
                               +-------------------+     |   | topic_or_path       |     |
                                                         |   | unit                |     |
  +----------------------+                               |   | json_path           |     |
  |  model_sensor_links  |                               |   | poll_interval       |     |
  +----------------------+                               |   | use_tls             |     |
  | id (UUID) [PK]       |                               |   | username_or_token   |     |
  | model_id [FK] -------+-------------------------------+   | password            |     |
  | sensor_id [FK] ------+-----------------------------------+   device_id             |     |
  | ifc_global_id        |                                   | selected_keys (JSON)|     |
  | coordinates (JSON)   |                                   | is_actuator         |     |
  |                      |                                   | command_topic       |     |
  +----------------------+                                   | supported_cmds(JSON)|     |
                                                             | metric_profile(JSON)|     |
  +-----------------------+       +--------------------+     +---------------------+     |
  |      bim_assets       |       |   asset_history    |                                 |
  +-----------------------+       +--------------------+     +---------------------+     |
  | id (UUID) [PK]        |<------| id (UUID) [PK]     |     |  rule_automations   |     |
  | element_guid          |       | asset_id [FK]      |     +---------------------+     |
  | express_id            |       | action_type        |     | id (UUID) [PK]      |     |
  | model_id [FK]         |       | description        |     | name                |     |
  | name                  |       | from_space         |     | enabled             |     |
  | category              |       | to_space           |     | trigger_sensor_code |-----+
  | origin_space          |       | from_status        |     | metric_key          |
  | current_space         |       | to_status          |     | operator            |
  | status                |       | position_x, y, z   |     | threshold_value     |
  | assigned_to           |       | assigned_to        |     | evaluation_mode     |
  | notes                 |       | notes              |     | forecast_horizon_h  |
  | position_x, y, z      |       | created_at         |     | drift_sensitivity   |
  | orig_position_x, y, z |       +--------------------+     | action_type         |
  | dimensions (JSON)     |                                  | alert_severity      |
  | created_at            |       +--------------------+     | alert_message       |
  | updated_at            |       | telemetry_records  |     | target_device_id    |
  +-----------------------+       +--------------------+     | command_method      |
                                  | id (INT) [PK, Auto]|     | command_params(JSON)|
  +-----------------------+       | sensor_code [INDEX]|     | cooldown_seconds    |
  |  telemetry_forecasts  |       | metric_key [INDEX] |     | last_triggered_at   |
  +-----------------------+       | value (FLOAT)      |     | created_at          |
  | id (INT) [PK, Auto]   |       | unit               |     +---------------------+
  | sensor_code [INDEX]   |       | timestamp [INDEX]  |
  | metric_key [INDEX]    |       +--------------------+     +---------------------+
  | forecast_time [INDEX] |                                  | preventive_anomalies|
  | predicted_value       |                                  +---------------------+
  | confidence_lower/upper|                                  | id (INT) [PK, Auto] |
  | model_name            |                                  | sensor_code [INDEX] |
  | generated_at          |                                  | metric_key [INDEX]  |
  +-----------------------+                                  | anomaly_score       |
                                                             | anomaly_type        |
                                                             | severity / status   |
                                                             | detected_at         |
                                                             +---------------------+
```

### 3.1 Especificación de Tablas

#### 1. `users` (Gestión de Identidad y Roles)
* `id`: `CHAR(32)` / UUID, Clave primaria.
* `username`: `VARCHAR`, No nulo, único, indexado.
* `password_hash`: `VARCHAR`, Hash criptográfico de contraseña.
* `role`: `VARCHAR`, Privilegio en el sistema (`ADMIN`, `VIEWER`).
* `created_at`: `DATETIME`, Fecha de alta en el sistema.

#### 2. `models` (Modelos Digitales BIM)
* `id`: `CHAR(32)` / UUID, Clave primaria.
* `name`: `VARCHAR`, Nombre público del proyecto (ej: *Facultad de Arquitectura*).
* `description`: `VARCHAR`, Metadatos de la edificación y nivel de detalle.
* `ifc_file_path`: `VARCHAR`, Ruta local del archivo fuente `.ifc`.
* `frag_file_path`: `VARCHAR`, Ruta local del binario optimizado `.frag`.
* `upload_date`: `DATETIME`, Fecha de subida y procesamiento.
* `uploaded_by`: `CHAR(32)`, Clave foránea $\to$ `users.id`.

#### 3. `sensors` (Catálogo de Nodos y Dispositivos IoT)
* `id`: `CHAR(32)` / UUID, Clave primaria.
* `sensor_code`: `VARCHAR`, Identificador único operativo (ej: `DHT11-AULA`, `SOLAR-001`).
* `type`: `VARCHAR`, Clasificación (`Clima y Actuadores`, `Solar`, `Red Eléctrica`, `Genérico`).
* `description`: `VARCHAR`, Nombre coloquial o ubicación.
* `status`: `VARCHAR`, Estado operativo (`ACTIVO`, `DESHABILITADO`, `MANTENIMIENTO`, `OFFLINE`).
* `protocol`: `VARCHAR`, Protocolo de ingesta (`MQTT`, `HTTP_POLL`, `THINGSBOARD`, `SIMULATED`).
* `endpoint`: `VARCHAR`, Host del broker o URL de consulta (ej: `broker.hivemq.com`).
* `port`: `INTEGER`, Puerto TCP (1883 por defecto, 8883 para TLS).
* `topic_or_path`: `VARCHAR`, Tópico de suscripción de telemetría.
* `unit`: `VARCHAR`, Unidad de ingeniería (`°C`, `%`, `kW`, `ppm`, `lux`).
* `json_path`: `VARCHAR`, Clave JSON de donde extraer la magnitud primaria.
* `poll_interval`: `INTEGER`, Frecuencia de muestreo en segundos.
* `use_tls`: `BOOLEAN`, Flag de activación de certificados TLS/SSL.
* `username_or_token`: `VARCHAR`, Usuario MQTT o token de ThingsBoard.
* `password`: `VARCHAR`, Contraseña de autenticación de red.
* `device_id`: `VARCHAR`, Identificador externo en plataformas IoT.
* `selected_keys`: `JSON`, Lista de variables monitoreadas concurrentemente.
* `is_actuator`: `BOOLEAN`, Bandera indicadora de capacidad de control downlink.
* `command_topic`: `TEXT`, Tópico donde el visor BIM publica órdenes.
* `supported_commands`: `JSON`, Lista de métodos soportados (`["setLight1", "resetAlarm", ...]`).
* `metric_profile`: `JSON`, Perfil semántico para analítica genérica (`dynamics`: `CYCLIC_CONTINUOUS | STOCHASTIC | CUMULATIVE | HIGH_FREQUENCY`, `inertia`: `HIGH | LOW`, `correlate_weather`: bool, `correlate_schedule`: bool, `drift_tolerance_pct`: float).

#### 4. `model_sensor_links` (Live Binding 3D <-> IoT)
* `id`: `CHAR(32)` / UUID, Clave primaria.
* `model_id`: `CHAR(32)`, Clave foránea $\to$ `models.id`.
* `sensor_id`: `CHAR(32)`, Clave foránea $\to$ `sensors.id`.
* `ifc_global_id`: `VARCHAR`, GUID del elemento o aula en el modelo IFC.
* `coordinates`: `JSON`, Sobrescritura de posición 3D `{ "x": float, "y": float, "z": float }`.

#### 5. `bim_assets` (Gestión de Mobiliario y Activos BLIR)
* `id`: `CHAR(32)` / UUID, Clave primaria.
* `element_guid`: `VARCHAR`, GUID original de modelado (Revit / Open-BIM).
* `express_id`: `INTEGER`, ID de entidad STEP en el archivo IFC.
* `model_id`: `CHAR(32)`, Clave foránea opcional $\to$ `models.id`.
* `name`: `VARCHAR`, Denominación del activo (ej: *CAB11*, *Proyector Epson Aula 102*).
* `category`: `VARCHAR`, Clase IFC (`IFCFURNISHINGELEMENT`, `IFCAUDIOVISUALAPPLIANCE`, etc.).
* `origin_space`: `VARCHAR`, Aula o espacio de línea base asignado en diseño.
* `current_space`: `VARCHAR`, Ubicación física actual auditada en el campus.
* `status`: `VARCHAR`, Estado (`DISPONIBLE`, `PRESTADO`, `MOVIDO`, `REASIGNADO`, `EN_MANTENIMIENTO`, `DE_BAJA`).
* `assigned_to`: `VARCHAR`, Responsable o custodio del bien.
* `notes`: `VARCHAR`, Observaciones técnicas de auditoría.
* `position_x, position_y, position_z`: `FLOAT`, Coordenadas actuales en el visor 3D.
* `original_position_x, original_position_y, original_position_z`: `FLOAT`, Coordenadas de diseño inmutables.
* `dimensions`: `JSON`, Cotas físicas `{ "width": float, "height": float, "depth": float }`.
* `created_at, updated_at`: `DATETIME`, Marcas temporales de auditoría.

#### 6. `asset_history` (Trazabilidad y Reversión Histórica)
* `id`: `CHAR(32)` / UUID, Clave primaria.
* `asset_id`: `CHAR(32)`, Clave foránea $\to$ `bim_assets.id`.
* `action_type`: `VARCHAR`, Operación (`REGISTRO`, `TRASLADO`, `PRESTAMO`, `DEVOLUCION`, `REASIGNACION`, `REVERSION`).
* `description`: `VARCHAR`, Justificación textual del movimiento.
* `from_space, to_space`: `VARCHAR`, Espacio de procedencia y destino.
* `from_status, to_status`: `VARCHAR`, Estados anterior y posterior.
* `position_x, position_y, position_z`: `FLOAT`, Vector 3D exacto registrado en el evento.
* `assigned_to, notes`: `VARCHAR`, Custodio y notas del movimiento.
* `created_at`: `DATETIME`, Momento exacto de la transacción.

#### 7. `telemetry_records` (Histórico Universal de Series de Tiempo)
* `id`: `INTEGER`, Clave primaria auto-incremental.
* `sensor_code`: `VARCHAR`, Indexado, código del sensor emisor.
* `metric_key`: `VARCHAR`, Indexado, nombre canónico de la variable (`temperature`, `humidity`, `co2`, `power`, etc.).
* `value`: `FLOAT`, Magnitud numérica registrada.
* `unit`: `VARCHAR`, Unidad de medida.
* `timestamp`: `DATETIME`, Indexado, estampa de tiempo UTC.

#### 8. `rule_automations` (Motor de Reglas de Borde, Preventivas y Predictivas)
* `id`: `CHAR(32)` / UUID, Clave primaria.
* `name`: `VARCHAR`, Nombre de la regla.
* `enabled`: `BOOLEAN`, Interruptor de activación en caliente.
* `trigger_sensor_code`: `VARCHAR`, Sensor a monitorear (IF).
* `metric_key`: `VARCHAR`, Variable evaluada (`temperature`, `occupancy`, etc.).
* `operator`: `VARCHAR`, Operador de comparación (`>`, `<`, `>=`, `<=`, `==`, `!=`).
* `threshold_value`: `FLOAT`, Valor umbral disparador.
* `evaluation_mode`: `VARCHAR`, Modo de disparo (`REALTIME_THRESHOLD`, `PREDICTED_HORIZON`, `ANOMALY_DRIFT`, `CBM_ACCUMULATED`).
* `forecast_horizon_hours`: `INTEGER`, Horizonte proyectado de evaluación (ej: 2, 4, 6 horas para pre-activación).
* `drift_sensitivity`: `FLOAT`, Sensibilidad estadística para detección preventiva de deriva o anomalía (Z-Score $\sigma$).
* `action_type`: `VARCHAR`, Tipo de acción (`ALERT_ONLY`, `SEND_COMMAND`, `ALERT_AND_COMMAND`).
* `alert_severity`: `VARCHAR`, Nivel (`INFO`, `AVISO`, `CRÍTICO`).
* `alert_message`: `VARCHAR`, Mensaje interpolado con `{sensor}`, `{value}`, `{threshold}`.
* `target_device_id`: `VARCHAR`, Actuador destino del comando (THEN).
* `command_method`: `VARCHAR`, Método invocado (ej: `setLight1`, `resetAlarm`, `setVentilation`).
* `command_params`: `JSON`, Parámetros pasados al método (ej: `false`, `true`, `{"open_ratio": 0.8}`).
* `cooldown_seconds`: `INTEGER`, Tiempo de enfriamiento anti-rebote (ej: 20 segundos).
* `last_triggered_at`: `DATETIME`, Marca de última ejecución efectiva.
* `created_at`: `DATETIME`, Fecha de creación de la regla.

#### 9. `telemetry_forecasts` (Inferencia Predictiva Multi-Horizonte)
* `id`: `INTEGER`, Clave primaria auto-incremental.
* `sensor_code`: `VARCHAR`, Indexado, identificador del sensor proyectado.
* `metric_key`: `VARCHAR`, Indexado, nombre de la variable proyectada.
* `forecast_timestamp`: `DATETIME`, Indexado, marca temporal futura proyectada ($t + \Delta t$).
* `predicted_value`: `FLOAT`, Magnitud esperada según el modelo de regresión/series temporales.
* `confidence_lower`: `FLOAT`, Límite inferior del intervalo de confianza proyectado (95%).
* `confidence_upper`: `FLOAT`, Límite superior del intervalo de confianza proyectado (95%).
* `model_name`: `VARCHAR`, Algoritmo generador (`LIGHTGBM_WEATHER_AWARE`, `LINEAR_DRIFT`, `PROPHET_HOURLY`).
* `generated_at`: `DATETIME`, Estampa temporal de generación de la inferencia.

#### 10. `preventive_anomalies` (Auditoría de Mantenimiento Basado en Condición - CBM)
* `id`: `INTEGER`, Clave primaria auto-incremental.
* `sensor_code`: `VARCHAR`, Indexado, sensor con comportamiento anómalo.
* `metric_key`: `VARCHAR`, Indexado, variable afectada.
* `anomaly_score`: `FLOAT`, Desviación estadística cuantificada ($|z|$-score o puntaje Isolation Forest).
* `anomaly_type`: `VARCHAR`, Categoría (`OUTLIER_SPIKE`, `TREND_DRIFT`, `WEAR_ACCUMULATED`).
* `severity`: `VARCHAR`, Nivel de severidad preventiva (`AVISO`, `CRÍTICO`).
* `description`: `VARCHAR`, Diagnóstico explicable generado por el motor analítico.
* `detected_at`: `DATETIME`, Fecha y hora de detección.
* `status`: `VARCHAR`, Estado operativo (`PENDIENTE`, `REVISADO`, `RESUELTO`).

---

## 4. Contratos de Datos (Data Contracts)

### 4.1 Telemetría Uplink MQTT (`ucuenca/bim-iot/telemetry/{DEVICE_CODE}`)
Publicado periódicamente cada 2.0 segundos por el nodo físico Raspberry Pi 5 o los simuladores de borde:

```json
{
  "device_id": "DHT11-AULA",
  "name": "Nodo Aula IoT (DHT11-AULA)",
  "type": "Clima",
  "value": 21.8,
  "unit": "°C",
  "temperature": 21.8,
  "humidity": 55.0,
  "occupancy": 3,
  "room_empty": false,
  "light_1_status": true,
  "light_2_status": false,
  "light_3_status": false,
  "alarm_status": false,
  "timestamp": 1729703878.189
}
```

### 4.2 Difusión WebSocket en Tiempo Real (`/ws/telemetry`)
Enviado por el backend FastAPI a todos los clientes web conectados cada 2.0 segundos:

```json
{
  "timestamp": "2026-10-23T17:18:00.189Z",
  "simulated_hour": 14.50,
  "metrics": {
    "DHT11-AULA": {
      "name": "Nodo Aula IoT (DHT11-AULA)",
      "type": "Clima y Actuadores",
      "value": 21.8,
      "unit": "°C",
      "status": "ACTIVO",
      "yield": 0,
      "raw_payload": {
        "temperature": 21.8,
        "humidity": 55.0,
        "occupancy": 3,
        "light_1_status": true,
        "light_2_status": false,
        "light_3_status": false,
        "alarm_status": false
      }
    },
    "SOLAR-001": {
      "name": "Generación Inversor Cubierta",
      "type": "Solar",
      "value": 18.45,
      "unit": "kW",
      "status": "ACTIVO",
      "yield": 84.6
    }
  }
}
```

### 4.3 Comandos Downlink Bidireccionales (`ucuenca/bim-iot/commands/{DEVICE_CODE}`)
Enviados desde el visor 3D o el motor de reglas hacia los actuadores físicos:

```json
{
  "method": "setLight1",
  "params": true
}
```
*Otros métodos:* `setLight2`, `setLight3`, `resetAlarm`, `setServo` (apertura PWM).

### 4.4 Disparo de Alertas en Tiempo Real por WebSocket
Emitido por el backend cuando una regla de borde supera el umbral configurado:

```json
{
  "type": "RULE_ALERTS",
  "rule_alerts": [
    {
      "id": "rule_76861a16_1729704346",
      "rule_id": "76861a16-d6fd-49e0-b194-615ce80c3646",
      "rule_name": "Apagar si no hay nadie",
      "severity": "AVISO",
      "device": "DHT11-AULA",
      "description": "Umbral superado en DHT11-AULA: 0 personas con luces activas. Comando de apagado ejecutado.",
      "value": 0.0,
      "timestamp": "2026-10-23T17:25:46.145Z"
    }
  ]
}
```

### 4.5 Consulta Agregada BI (`POST /api/analytics/bi-query`)
Contrato de solicitud y respuesta para el módulo de Business Intelligence:

*Solicitud (Request):*
```json
{
  "sensor_codes": ["DHT11-AULA", "SOLAR-001"],
  "time_range": "24h",
  "aggregation": "hourly",
  "start_time": null,
  "end_time": null
}
```

*Respuesta (Response):*
```json
{
  "sensors": ["DHT11-AULA", "SOLAR-001"],
  "time_range": "24h",
  "aggregation": "hourly",
  "data": [
    {
      "timestamp": "2026-10-23T16:00:00Z",
      "DHT11-AULA": 21.4,
      "SOLAR-001": 24.8
    },
    {
      "timestamp": "2026-10-23T17:00:00Z",
      "DHT11-AULA": 20.7,
      "SOLAR-001": 12.3
    }
  ],
  "stats": {
    "DHT11-AULA": { "min": 19.8, "max": 24.2, "avg": 21.5, "count": 24 },
    "SOLAR-001": { "min": 0.0, "max": 48.5, "avg": 22.1, "count": 24 }
  }
}
```

### 4.6 Ingesta Unificada Canónica Multi-Métrica (`POST /api/telemetry/ingest` o MQTT)
Punto de entrada universal independiente del hardware físico. Acepta cualquier número de variables numéricas simultáneas:

*Solicitud HTTP REST Push o Payload MQTT Canónico:*
```json
{
  "sensor_code": "DHT11-AULA",
  "timestamp": "2026-11-04T16:30:00Z",
  "metrics": {
    "temperature": 22.4,
    "humidity": 58.0,
    "co2": 520.0,
    "occupancy": 15,
    "light_level": 340.5,
    "power_consumption_kw": 1.25
  },
  "states": {
    "light_1_status": true,
    "light_2_status": true,
    "light_3_status": false,
    "alarm_status": false
  }
}
```

*Respuesta:*
```json
{
  "status": "success",
  "sensor_code": "DHT11-AULA",
  "stored_metrics_count": 6,
  "evaluated_rules_count": 2,
  "triggered_alerts": []
}
```

### 4.7 Pronóstico Meteorológico Dinámico y Configurable (`GET /api/weather/forecast`)
Suministrado por la API abierta Open-Meteo para cualquier par de coordenadas geográficas (configurables por modelo BIM, variable de entorno o parámetros HTTP `latitude` y `longitude`):

```json
{
  "location": "Campus Central - Edificación BIM",
  "latitude": -2.9001,
  "longitude": -79.0059,
  "forecast_hours": 24,
  "data": [
    {
      "time": "2026-11-04T12:00:00Z",
      "temperature_2m": 23.8,
      "relative_humidity_2m": 52,
      "direct_radiation": 820.5,
      "diffuse_radiation": 160.2,
      "precipitation_probability": 10,
      "cloud_cover": 25
    },
    {
      "time": "2026-11-04T13:00:00Z",
      "temperature_2m": 25.1,
      "relative_humidity_2m": 48,
      "direct_radiation": 910.0,
      "diffuse_radiation": 175.0,
      "precipitation_probability": 15,
      "cloud_cover": 30
    }
  ]
}
```

### 4.8 Inferencia Predictiva Multi-Horizonte con Machine Learning (`POST /api/analytics/forecast`)
Generación de pronósticos temporales ($+2\text{h}, +6\text{h}, +24\text{h}$) para cualquier sensor y magnitud. Ajusta un modelo autorregresivo regularizado (Ridge) sobre las observaciones reales del sensor, incorporando variables exógenas si `correlate_weather: true`. Las acciones prescriptivas **no están cableadas en código**, sino que se evalúan dinámicamente contra las reglas configuradas por el usuario en `rule_automations`:

*Solicitud (Request):*
```json
{
  "sensor_code": "DHT11-AULA",
  "metric_key": "temperature",
  "horizon_hours": 6,
  "include_weather_exogenous": true,
  "latitude": -2.9001,
  "longitude": -79.0059
}
```

*Respuesta (Response):*
```json
{
  "sensor_code": "DHT11-AULA",
  "metric_key": "temperature",
  "model_used": "RIDGE_WEATHER_AWARE_ML",
  "horizon_hours": 6,
  "weather_correlation_active": true,
  "forecast_points": [
    { "timestamp": "2026-11-04T14:00:00Z", "predicted": 23.8, "ci_lower": 22.9, "ci_upper": 24.7 },
    { "timestamp": "2026-11-04T15:00:00Z", "predicted": 25.4, "ci_lower": 24.2, "ci_upper": 26.6 },
    { "timestamp": "2026-11-04T16:00:00Z", "predicted": 26.1, "ci_lower": 24.8, "ci_upper": 27.4 }
  ],
  "exogenous_summary": { "predicted_peak_value": 26.1, "peak_timestamp": "2026-11-04T16:00:00Z" },
  "suggested_actions": [
    {
      "rule_id": "76861a16-d6fd-49e0-b194-615ce80c3646",
      "rule_name": "Pre-ventilación preventiva por calor diurno",
      "severity": "AVISO",
      "trigger_condition": "Proyección alcanzará 26.10 (> umbral 25.5) a las 16:00 UTC",
      "recommended_action": "Ejecutar acción preventiva configurada: setVentilation hacia DHT11-AULA",
      "target_device": "DHT11-AULA",
      "downlink_method": "setVentilation",
      "downlink_params": { "open_ratio": 1.0 }
    }
  ]
}
```

### 4.9 Diagnóstico Preventivo Configurable por Perfil de Sensor (`GET /api/analytics/preventive-anomalies`)
Reporte de auditoría de anomalías estadísticas y desgaste de activos parametrizado por `metric_profile` en cada sensor:

```json
{
  "summary": { "total_anomalies": 2, "critical": 0, "warning": 2 },
  "anomalies": [
    {
      "id": 1,
      "sensor_code": "DHT11-AULA",
      "metric_key": "humidity",
      "type": "TREND_DRIFT",
      "anomaly_score": 3.42,
      "severity": "AVISO",
      "description": "Deriva positiva sostenida en DHT11-AULA (humidity): Desplazamiento de +8.20 unidades en 48h. Tolerancia configurada: 15.0%.",
      "detected_at": "2026-11-04T10:15:00Z",
      "status": "PENDIENTE"
    },
    {
      "id": 2,
      "sensor_code": "PUMP-01",
      "metric_key": "vibration_mms",
      "type": "WEAR_ACCUMULATED",
      "anomaly_score": 0.88,
      "severity": "AVISO",
      "description": "Alerta de desgaste CBM en PUMP-01 (vibration_mms): Uso acumulado 440h supera el 80% del límite configurado (500h).",
      "detected_at": "2026-11-04T08:00:00Z",
      "status": "PENDIENTE"
    }
  ]
}
```
      "sensor_code": "DHT11-AULA",
      "metric_key": "humidity",
      "type": "TREND_DRIFT",
      "anomaly_score": 3.42,
      "severity": "AVISO",
      "description": "Deriva positiva sostenida en humedad relativa (+8.2% en 72h sin evento de lluvia externa). Posible condensación o descalibración.",
      "detected_at": "2026-11-04T10:15:00Z",
      "status": "PENDIENTE"
    },
    {
      "id": 2,
      "sensor_code": "DHT11-AULA",
      "metric_key": "light_1_status",
      "type": "WEAR_ACCUMULATED",
      "anomaly_score": 0.88,
      "severity": "AVISO",
      "description": "Luminaria L1 ha acumulado 1,840 horas de operación continua (88% de vida útil recomendada). Programar mantenimiento preventivo.",
      "detected_at": "2026-11-04T08:00:00Z",
      "status": "PENDIENTE"
    }
  ]
}
```

---

## 5. Especificación por Módulos y Funcionamiento Detallado

### Módulo 1: Nodo Físico de Borde (Raspberry Pi 5) y Visión YOLOv8
* **Archivo Maestro:** `gemelo_digital_raspberry.py`
* **Pines GPIO Utilizados:**
  * Luces: `GPIO 17` (Luz 1), `GPIO 27` (Luz 2), `GPIO 22` (Luz 3).
  * Pulsadores Locales: `GPIO 24` (L1), `GPIO 25` (L2), `GPIO 8` (L3), `GPIO 26` (Silenciar Alarma).
  * Salidas Físicas: `GPIO 18` (Buzzer activo), `GPIO 12` (Servomotor PWM SG90 de ventilación).
  * Sensor Ambiental: `GPIO D4` (Adafruit DHT11 unifilar).
* **Visión Artificial:** Hilo en segundo plano ejecutando inferencia sobre la cámara a 640x480 con el modelo `yolov8n.pt`. Filtra la clase `0` (*Person*) con umbral de confianza 0.50 y obtiene el conteo instantáneo de ocupación en el aula.
* **Lógica Autónoma de Alarma:** Si $\text{ocupación} == 0$ y cualquiera de las tres luminarias está encendida, se dispara el zumbador físico, el servo abre al máximo y se publica de inmediato la alerta por MQTT. Al entrar personas o recibir orden desde el visor BIM, la alarma se apaga.

### Módulo 2: Suite de Simulación IoT
* **Simulador de Nodo Pi 5 (`simulador_nodo_iot.py`):** Réplica exacta en software de la Raspberry Pi 5. Se conecta al broker HiveMQ, publica en `telemetry/DHT11-AULA`, escucha órdenes en `commands/DHT11-AULA` y simula fluctuación gaussiana de temperatura (19-26.5 °C), humedad y ocupación fluctuante cada 12 segundos.
* **Simulador Ambiental Avanzado (`simulador_nodo_dht11.py`):** Agrega simulación estocástica de dióxido de carbono ($CO_2$ en ppm en función de la ocupación) e iluminación ambiental (lux en función de las luces activas).
* **Simulador Dinámico de Gran Escala (`mock_physical_sensor.py`):** Lee directamente la lista de sensores registrados en la base de datos `bim_iot.db` y genera curvas fotovoltaicas en campana de Gauss diurna (hasta 50 kW al mediodía) y consumo de red.

### Módulo 3: Middleware Backend y WebSocket Hub (FastAPI)
* **Archivo Maestro:** `backend/main.py` (1,605 líneas de código).
* **Gestor de Conexiones WebSocket (`ConnectionManager`):** Administra el conjunto de conexiones activas en `/ws/telemetry` y transmite en difusión JSON estructurados cada 2 segundos.
* **Cliente MQTT Multi-Broker (`TelemetryMQTTClient` en `mqtt_client.py`):** Cliente Paho con soporte para brokers concurrentes seguros con TLS (puerto 8883) y autenticación por usuario/token.
* **Herramienta de Sniffer de Red (`/api/integrations/mqtt/sniff`):** Escucha brokers remotos por 3.5 segundos, analiza el payload recibido y descubre dinámicamente las claves disponibles para crearlas en lote como sensores.
* **Motor de Reglas de Borde:** Evalúa en tiempo real si el valor medido coincide con una regla configurada en `rule_automations`, aplica el tiempo de enfriamiento anti-rebote (*cooldown*), emite la alerta hacia el WebSocket y despacha la orden correctiva al actuador correspondiente.

### Módulo 4: Procesamiento Espacial IFC Dinámico y Pipeline Fragments
* **Parser STEP Nativo (`backend/parse_ifc_helper.py`):** Lee archivos IFC2X3 e IFC4 bajo estándar ISO 10303-21 sin dependencias pesadas. Decodifica caracteres especiales Latin-1 y Unicode UCS-2/UCS-4, abstrayendo la jerarquía Proyecto $\to$ Edificio $\to$ Pisos $\to$ Aulas $\to$ Mobiliario.
* **Pipeline de Compilación a Fragmentos (`convert_to_frag.mjs`):** Utiliza `@thatopen/fragments` y `web-ifc` compilado a WebAssembly para transformar el modelo IFC de 102.2 MB en un archivo binario `.frag` de tan solo 18.4 MB (compresión del 82%), optimizado para renderizado instanciado en navegador.

### Módulo 5: Visor 3D y Frontend Web (React 18 + That Open Engine)
* **Archivo Maestro:** `frontend/src/components/BimViewerFrag.jsx` (1,848 líneas de código) y `App.jsx`.
* **Motor de Gráficos 3D:** Basado en `@thatopen/components` sobre Three.js. Renderiza el edificio completo a 60 FPS estables.
* **Manipulación Interactiva en 3D:** Al seleccionar un activo en modo auditoría, proyecta un gizmo `TransformControls` para trasladar el objeto en `(x, y, z)`. Renderiza simultáneamente una silueta fantasma en alambre (*Ghost Wireframe*) en la posición original de diseño.
* **Sprites Canvas 2D:** Etiquetas flotantes tridimensionales con pastillas de color institucional según el estado operativo del bien o sensor.
* **Aislamiento de Pisos:** Planos de sección volumétrica para inspeccionar individualmente cada piso de la edificación sin obstrucción de techos o muros superiores.
* **Botones de Control Físico en Escena:** Tarjetas sobre el visor que permiten encender o apagar las luces físicas reales del aula y silenciar la alarma con un clic.

### Módulo 6: Trazabilidad Ciberfísica y Ecosistema QR
* **Módulos:** `QrCodeModal.jsx`, `QrScannerModal.jsx`, `RoomBatchQrModal.jsx`, `AssetManagement.jsx`.
* **Generación Unitaria y por Lote:** Permite generar códigos QR individuales por activo o generar e imprimir una plancha completa de códigos QR para todo el mobiliario de un aula específica.
* **Escáner Móvil con Cámara:** Permite a los guardias o encargados de inventario escanear la etiqueta física de un pupitre o proyector; el sistema decodifica el GUID, consulta la API y anima suavemente la cámara 3D hacia el objeto exacto dentro del modelo (*Fly-to*).
* **Viaje en el Tiempo (*Time-Travel Reversion*):** Mediante `/api/assets/{id}/revert/{hid}`, el sistema permite devolver cualquier bien a cualquier estado espacial o de custodia registrado en el historial.

### Módulo 7: Pipeline Canónico de Ingesta Unificada de Sensores
* **Objetivo:** Garantizar que la incorporación de un nuevo sensor no requiera modificar código ni acoplarse a nombres de variables específicos.
* **Canales de Entrada Soportados:**
  1. *MQTT Uplink:* Tópicos `ucuenca/bim-iot/telemetry/{code}` o configurados en `sensors.topic_or_path`.
  2. *HTTP REST Push Universal:* `POST /api/telemetry/ingest` para microcontroladores (ESP32, Arduino) y pasarelas LoRaWAN/HTTP.
  3. *HTTP Polling:* Tarea periódica asíncrona sobre URLs externas con extracción JSONPath.
  4. *ThingsBoard API:* Integración multi-dispositivo y extracción de telemetría seleccionada.
  5. *Simuladores Sintéticos:* Generadores físicos desacoplados que publican en el mismo canal canónico.
* **Lógica Canónica de Normalización:**
  1. Decodificación de payload a estructura clave-valor plana.
  2. Detección automática de todas las magnitudes numéricas (`int`, `float`) y estados discretos (`bool` $\to 0.0 / 1.0$).
  3. Inserción masiva o bufferizada en `telemetry_records` para todas las métricas detectadas (preservando variables secundarias).
  4. Actualización del estado en memoria optimista `latest_metrics_state` para difusión inmediata por WebSocket.
  5. Evaluación automática de reglas activas asociadas al sensor o a cualquiera de sus métricas.

### Módulo 8: Motor Analítico Dual: Mantenimiento Preventivo y Forecasting Predictivo
* **Submódulo Preventivo (Detección de Deriva y CBM Configurable por Sensor):**
  * *Rolling Z-Score Parametrizable:* Ventana móvil de $W$ horas (leída desde `sensor.metric_profile.drift_window_hours`, por defecto 48h):
    $$z(t) = \frac{x(t) - \mu_W}{\sigma_W}$$
    Si $|z(t)| \ge \text{z\_threshold}$ (configurable por sensor en su perfil), se registra la anomalía en `preventive_anomalies`.
  * *Deriva de Tendencia Agnóstica (Trend Drift):* Cálculo de la pendiente OLS $\beta_1$ sobre ventana histórica:
    $$\beta_1 = \frac{\sum (t_i - \bar{t})(x_i - \bar{x})}{\sum (t_i - \bar{t})^2}$$
    Se evalúa contra `drift_tolerance_pct` del perfil del sensor. Si el desplazamiento neto excede la tolerancia configurada, se genera alerta explicable.
  * *Mantenimiento Basado en Condición (CBM):* Si el sensor tiene un límite de horas de vida útil (`cbm_limit_hours`), el sistema integra las horas acumuladas de uso $\int \text{state}(t) dt$ y genera una orden de servicio preventivo al superar el $80\%$ del límite.
* **Submódulo Predictivo (Forecasting con Machine Learning y Reglas Dinámicas):**
  * *Servicio Meteorológico Multi-Ubicación:* Conexión con Open-Meteo parametrizable por coordenadas geográficas (`latitude`, `longitude`) de la edificación BIM, extrayendo temperatura exterior y radiación global directa/difusa a 24-72 horas con caché en memoria.
  * *Modelo Autorregresivo de Regresión (Ridge ML):* Ajusta un regresor lineal regularizado sobre los lags propios de la serie temporal:
    $$\hat{y}(t + h) = \sum_{k=1}^K w_k y(t - k) + w_{\sin} \sin\left(\frac{2\pi h}{24}\right) + w_{\cos} \cos\left(\frac{2\pi h}{24}\right) + \mathbf{w}_{\text{ext}}^T \mathbf{x}_{\text{clima}}(t + h) + b$$
    Las covariables meteorológicas $\mathbf{x}_{\text{clima}}$ solo se inyectan si el sensor tiene habilitado `correlate_weather: true`.
  * *Prescripción Dinámica de Acciones:* El motor predictivo **no contiene comandos ni dispositivos hardcodeados**. En su lugar, evalúa la curva proyectada $\hat{y}(t + h)$ contra las reglas configuradas por el usuario en `rule_automations` (modo `PREDICTED_HORIZON`). Si la proyección cruza el umbral de una regla, el sistema prescribe o ejecuta el método, actuador y parámetros que el usuario configuró en esa regla.

---

## 6. Diseño de Interfaz (Estilo Institucional UCuenca)

La interfaz utiliza Tailwind CSS alineada estrictamente a la paleta oficial de la Universidad de Cuenca:
* **Azul UCuenca Principal:** `#001781` (Encabezados, barra de navegación, botones primarios y acentos de selección).
* **Rojo Acento Institucional:** `#D2070F` (Alertas críticas, estados de alarma, desconexiones y botones de borrado).
* **Gris Neutro y Pizarra:** (`#F8FAFC` superficie clara, `#0F172A` fondo oscuro) para máxima legibilidad de métricas y contraste visual.

### Pantallas y Vistas Principales:
1. **Monitor 3D Inmersivo (`monitor-3d`):**
   * Visor 3D central a pantalla completa con soporte de fragmentos `.frag`.
   * Barra flotante de herramientas 3D (Orbitar, Planta, Isométrica, Filtro de Pisos).
   * Tarjetas superiores de telemetría (Generación Solar, Temperatura, Humedad, Ocupación).
   * Menú lateral colapsable con pestañas: Propiedades IFC, Telemetría en Vivo, Lista de Dispositivos y Gestor de Capas.
2. **Inventario Semántico y Activos BLIR (`inventario`):**
   * Vista de Aulas y Espacios: Tarjetas de mobiliario filtradas por aula con indicador de estado.
   * Matriz de Sensores IoT: Resumen de enlaces activos entre objetos 3D y códigos de sensor.
   * Gestión de Préstamos y Custodia: Panel de auditoría para registrar traslados, devoluciones o reasignaciones de mobiliario.
3. **Analítica Energética y Business Intelligence (`analitica`):**
   * Gráfica de balance energético (Generación Solar vs Consumo de Red).
   * Generador de consultas BI con filtros de rango temporal (`24h`, `7d`, `30d`), agregaciones por hora/día y exportación de datos.
   * Registro histórico de alarmas con niveles de severidad (`INFO`, `AVISO`, `CRÍTICO`).
4. **Portal Administrativo (`admin`):**
   * Gestión de Modelos: Subida de archivos IFC y transpilación a `.frag`.
   * Catálogo de Sensores: Altas, bajas y modificación de credenciales y tópicos.
   * Wizard de Descubrimiento de Dispositivos: Sniffer MQTT en vivo para descubrimiento automático de variables.
   * Editor Visual de Reglas: Configurador de disparadores IF-THEN y comandos downlink.

---

## 7. Estructura de Carpetas del Proyecto (Actualizada)

```text
prototipo/
├── SPEC.md                                  # Este Documento de Diseño de Software (SDD)
├── GUIA_MOTOR_PREDICTIVO_Y_MACHINE_LEARNING.md # Guía científica y justificación de ML / Ridge
├── mock_physical_sensor.py                  # Simulador de sensores dinámicos desde SQLite
├── simulador_nodo_iot.py                    # Simulador gemelo de Raspberry Pi 5 (Clima + Luces)
├── simulador_nodo_dht11.py                  # Simulador ambiental avanzado (CO2 + Lux)
├── backend/
│   ├── main.py                              # Servidor FastAPI, WebSocket Hub y API REST
│   ├── database.py                          # Conexión SQLAlchemy (PostgreSQL / SQLite)
│   ├── db_models.py                         # Modelos ORM de base de datos (10 tablas)
│   ├── schemas.py                           # Esquemas Pydantic de validación y contratos
│   ├── mqtt_client.py                       # Cliente MQTT bidireccional, sniffer y reglas
│   ├── unified_ingestion.py                 # Pipeline canónico de ingesta universal de sensores
│   ├── weather_service.py                   # Servicio cliente meteorológico abierto (Open-Meteo)
│   ├── analytics_engine.py                  # Motores analíticos (Preventivo CBM & Predictivo ML)
│   ├── parse_ifc_helper.py                  # Parser dinámico STEP ISO 10303-21 nativo
│   ├── thingsboard_client.py                # Cliente de integración con API ThingsBoard
│   ├── simulator.py                         # Generador de modelos físicos matemáticos
│   ├── bim_iot.db                           # Base de datos SQLite operativa (26k+ registros)
│   ├── requirements.txt                     # Dependencias backend (fastapi, paho-mqtt, etc.)
│   └── models/                              # Repositorio de modelos IFC y fragmentos .frag
│       ├── Facultad de Arquitectura.ifc
│       └── Facultad de Arquitectura.frag
└── frontend/
    ├── index.html                           # Punto de entrada HTML5
    ├── package.json                         # Dependencias (React 18, Three.js, That Open)
    ├── vite.config.js                       # Configuración de compilación Vite
    ├── convert_to_frag.mjs                  # Script CLI de transpilación IFC a .frag
    ├── public/
    │   └── wasm/                            # Binarios WebAssembly de web-ifc
    └── src/
        ├── main.jsx                         # Inicialización React DOM
        ├── App.jsx                          # Enrutador, estado global y layout principal
        ├── App.css / index.css              # Estilos utilitarios Tailwind CSS
        ├── components/
        │   ├── BimViewerFrag.jsx            # Visor 3D avanzado con FragmentsManager
        │   ├── Header.jsx                   # Barra superior institucional UCuenca
        │   ├── ToolBar3D.jsx                # Barra de navegación 3D y selector de pisos
        │   ├── SpatialTree.jsx              # Árbol de jerarquía espacial del edificio
        │   ├── LayerManager.jsx             # Selector de visibilidad de capas
        │   ├── TelemetryCards.jsx           # Tarjetas KPI de telemetría en tiempo real
        │   ├── EnergyChart.jsx              # Gráfica interactiva de balance energético
        │   ├── DeviceList.jsx               # Lista de sensores con botones de actuación
        │   ├── PropertyPanel.jsx            # Inspector de propiedades IFC del objeto seleccionado
        │   ├── SemanticInventory.jsx        # Catálogo de mobiliario por aula y matriz IoT
        │   ├── AssetManagement.jsx          # Gestión de préstamos, custodia y movimientos
        │   ├── AlarmsTable.jsx              # Tabla de eventos y alarmas de borde
        │   ├── Analitica.jsx                # Tablero de control analítico y confort
        │   ├── HistoricosBI.jsx             # Constructor de consultas de Business Intelligence
        │   ├── QrCodeModal.jsx              # Generador de código QR individual de activo
        │   ├── QrScannerModal.jsx           # Escáner móvil por cámara con navegación orbital
        │   ├── RoomBatchQrModal.jsx         # Generador de planchas de códigos QR por aula
        │   └── admin/
        │       ├── AdminPortal.jsx          # Portal de administración general
        │       ├── DeviceDiscoveryWizard.jsx# Asistente de descubrimiento y sniffer MQTT
        │       └── RulesView.jsx            # Constructor visual de reglas IF-THEN
        └── services/
            ├── api.js                       # Cliente HTTP REST para todos los endpoints
            ├── socket.js                    # Cliente WebSocket con reconexión automática
            ├── telemetryStore.js            # Almacén de series temporales en memoria cliente
            └── ifcService.js                # Funciones utilitarias para consultas IFC
```

---

## 8. Verificación de Hitos y Estado de Implementación

| Hito | Alcance Planificado en Especificación | Estado | Evidencia de Implementación |
| :---: | :--- | :---: | :--- |
| **Hito 1** | Backend DB & API REST con SQLAlchemy | **100% Completo** | 8 tablas creadas en `db_models.py`, CRUD completo de modelos, sensores y activos. |
| **Hito 2** | Pipeline de Conversión IFC a Fragments (`.frag`) | **100% Completo** | `convert_to_frag.mjs` con `@thatopen/fragments`, compresión del 82% en modelo de Arquitectura. |
| **Hito 3** | Visor 3D Web con FragmentsManager y 60 FPS | **100% Completo** | `BimViewerFrag.jsx` con renderizado instanciado, planos de corte y gizmo 3D. |
| **Hito 4** | Ingesta y Control Bidireccional MQTT | **100% Completo** | `mqtt_client.py` con tópicos de telemetría y comandos hacia `DHT11-AULA`. |
| **Hito 5** | Nodo Físico Raspberry Pi 5 con YOLOv8 | **100% Completo** | `gemelo_digital_raspberry.py` con cámara USB, conteo de personas y control GPIO. |
| **Hito 6** | Trazabilidad Ciberfísica y Ecosistema QR | **100% Completo** | Modales de generación unitaria, planchas por aula y escáner móvil con *Fly-to* 3D. |
| **Hito 7** | Motor de Reglas en Borde y Automatización | **100% Completo** | Evaluación en tiempo real en backend con acciones `ALERT_AND_COMMAND` y cooldown. |
| **Hito 8** | Tablero de Business Intelligence y Sniffer MQTT | **100% Completo** | `HistoricosBI.jsx` con consultas agregadas y asistente de descubrimiento en `DeviceDiscoveryWizard.jsx`. |
| **Hito 9** | Pipeline Canónico de Ingesta Unificada | **100% Completo** | `unified_ingestion.py` agnóstico multi-métrica (MQTT, REST `/api/telemetry/ingest`, Poll, TB) con 10 tablas en `db_models.py`. |
| **Hito 10**| Gemelo Predictivo (Open-Meteo) y Preventivo (CBM) | **100% Completo** | `analytics_engine.py` (Ridge ML + Open-Meteo + Z-Score/Drift/CBM) y visualización interactiva `WidgetPredictiveForecast` en `Analitica.jsx`. |

---

## 9. Criterios de Aceptación y Congelamiento (Spec v1.1.0-research)

1. **Rendimiento:** TTI inferior a 3.5 segundos y tasa de cuadros constante de 55-60 FPS demostrada en el modelo de la Facultad de Arquitectura (102 MB IFC).
2. **Conectividad:** Latencia media de telemetría de 42 ms entre el nodo físico Raspberry Pi 5 y el visor web.
3. **Confiabilidad:** Cero comandos repetidos o saturación gracias al mecanismo de enfriamiento (*cooldown*) en el motor de reglas.
4. **Trazabilidad:** Cada bien físico cuenta con un código QR verificable que permite ubicarlo en el gemelo digital en menos de 2 segundos tras el escaneo.
5. **Universalidad de Ingesta (Agnosticismo de Sensores):** Cualquier sensor registrado en la base de datos es capaz de ingresar métricas escalares o payloads JSON arbitrarios vía MQTT o REST (`/api/telemetry/ingest`) sin pérdida de datos ni necesidad de refactorizar código backend.
6. **Reproducibilidad Analítica:** El motor analítico produce pronósticos reproducibles evaluados con métricas estándar ($\text{MAE} < 1.2^\circ\text{C}$ en temperatura a 2 horas) y detección de anomalías fundamentada en intervalos de confianza estadísticos ($z \ge 3.0\sigma$).

**Estado de la Especificación:** ESPECIFICACIÓN v1.1.0 ABIERTA PARA EXPERIMENTACIÓN CIENTÍFICA Y VALIDACIÓN EMPÍRICA.

---

## 10. Siguientes Pasos del Ciclo SDD (Next Steps & Validation Roadmap)

En la metodología **Spec-Driven Development (SDD)**, una vez que la especificación técnica y el prototipo funcional alcanzan el estado de congelamiento (*Spec Freeze v1.0.0*), el ciclo metodológico avanza hacia las fases de **Verificación de Contratos**, **Despliegue de Campo**, **Validación Empírica** y **Evolución de la Especificación**:

```text
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                          CICLO METODOLÓGICO SPEC-DRIVEN DEVELOPMENT                         │
├────────────────────┬────────────────────┬────────────────────┬──────────────────────────────┤
│ FASE I (COMPLETA)  │ FASE II (ACTUAL)   │ FASE III           │ FASE IV                      │
│ Especificación y   │ Verificación de    │ Despliegue Piloto  │ Validación Empírica          │
│ Prototipado 1.0.0  │ Contratos & Tests  │ en Campus Real     │ y Paper Científico           │
├────────────────────┼────────────────────┼────────────────────┼──────────────────────────────┤
│ • SPEC.md congelado│ • Tests de Contrato│ • Montaje Pi 5 en  │ • Experimento A/B con campus │
│ • 8 tablas en BD   │   (Pydantic/Pytest)│   aula de Arq.     │ • Medición SUS (> 68 pts)    │
│ • Visor 3D .frag   │ • Tests Gherkin    │ • Pegado masivo de │ • Evaluación TAM (PU / PEOU) │
│ • MQTT bidireccional│  (CP-01 a CP-08)  │   etiquetas QR     │ • Publicación en Journal Q1  │
│ • Raspberry Pi 5   │ • Benchmarking auto│ • Conexión a red   │ • Roadmap Spec v2.0 (LoRaWAN │
│   con YOLOv8       │   (TTI, RAM, FPS)  │   institucional    │   y Predicción con LSTM)     │
└────────────────────┴────────────────────┴────────────────────┴──────────────────────────────┘
```

### Paso 10.1: Verificación de Contratos y Derivación de Pruebas Automatizadas
* **Objetivo:** Garantizar que ninguna modificación futura del código rompa los contratos de datos establecidos en la Sección 4.
* **Acciones Concretas:**
  1. **Tests de Esquemas Pydantic / REST:** Automatizar una suite de pruebas en `pytest` que valide los payloads devueltos por `/api/devices`, `/api/telemetry/latest`, `/api/assets` y `/api/rules`.
  2. **Tests de Integración MQTT / WebSocket:** Implementar un cliente de prueba automatizado que envíe telemetría sintética con anomalías deliberadas y verifique que el `TelemetryMQTTClient` y el evaluador de reglas reaccionen en $< 50$ ms sin excepciones.
  3. **Ejecución de los 8 Casos de Prueba Gherkin (CP-01 a CP-08):**
     * CP-01 (RBAC y Seguridad JWT).
     * CP-02 (Carga y transpilación IFC a `.frag`).
     * CP-03 (Live Binding 3D $\leftrightarrow$ Sensor).
     * CP-04 (Ingesta y propagación WebSocket a 1 Hz).
     * CP-05 (Disparo de alarma ante despilfarro: aula vacía con luces encendidas).
     * CP-06 (Generación de etiquetas QR en lote).
     * CP-07 (Escaneo móvil y navegación orbital *Fly-to* 3D).
     * CP-08 (Auditoría BLIR y reversión histórica "Time-Travel").

### Paso 10.2: Medición Automatizada de Benchmarking Técnico
* **Objetivo:** Cuantificar formalmente las ventajas de rendimiento frente a la línea base tradicional para respaldar las afirmaciones del proyecto.
* **Acciones Concretas:**
  1. Ejecutar el script automatizado de telemetría de rendimiento sobre Google Chrome midiendo $N=10$ repeticiones:
     * **Time-to-Interactive (TTI):** Meta $< 3.5\text{ s}$ (vs $24.8\text{ s}$ baseline).
     * **Consumo de Memoria Heap JS:** Meta $< 400\text{ MB}$ (vs $1,420\text{ MB}$ baseline).
     * **Tasa de Refresco Gráfico:** Meta $55 - 60\text{ FPS}$ en órbita continua.
     * **Llamadas de Dibujado (Draw Calls GPU):** Meta $< 350$ llamadas instanciadas.
     * **Latencia de Telemetría End-to-End:** Meta $< 50\text{ ms}$.
  2. Consolidar las curvas de distribución de latencia y gráficas comparativas de caja y bigotes (*boxplots*) para el reporte final.

### Paso 10.3: Despliegue del Piloto en Borde y Validación Ciberfísica en Campus Real
* **Objetivo:** Trasladar la solución del laboratorio al entorno operativo real de la Universidad de Cuenca.
* **Acciones Concretas:**
  1. **Instalación de Hardware en Aula Seleccionada:**
     * Montaje físico del nodo Raspberry Pi 5 en el aula de pruebas de la Facultad de Arquitectura.
     * Conexión de cámara gran angular cenital para conteo de personas con YOLOv8.
     * Conexión de relés o salidas ópticas hacia los circuitos de iluminación existentes (L1, L2, L3) y sensor DHT11 en punto neutro térmico.
  2. **Etiquetado Ciberfísico Masivo (Campaña QR):**
     * Generar la plancha PDF con el modal `RoomBatchQrModal` para todos los bienes del aula (pupitres, sillas, proyector, tablero eléctrico).
     * Impresión en vinil adhesivo laminado resistente y fijación en el mobiliario real.
  3. **Conexión de Red Institucional:** Configuración de la Raspberry Pi y el backend en la red privada de la universidad o mediante broker Mosquitto seguro con TLS en servidores locales.

### Paso 10.4: Validación Empírica con Usuarios (Metodología Piattini et al.)
* **Objetivo:** Demostrar con significancia estadística que el gemelo digital reduce los tiempos de operación y es aceptado por el personal de mantenimiento y decanato.
* **Diseño Experimental:**
  * **Muestra:** 8 a 12 participantes (técnicos de mantenimiento, docentes y personal de bienes).
  * **Experimento A/B de Tareas Operativas:**
    * *Grupo Control:* Gestión con método tradicional (listados Excel impresos, planos 2D en papel e inspección ocular).
    * *Grupo Experimental:* Gestión con el Gemelo Digital BIM + IoT (escáner QR, visor 3D, telemetría y alertas en tiempo real).
  * **Métricas Registradas:** Tiempo de resolución de la auditoría (minutos), porcentaje de error en localización de activos (%) y tasa de éxito en el reporte de anomalías.
  * **Instrumentos de Evaluación Psicométrica:**
    * **System Usability Scale (SUS):** 10 reactivos estandarizados. *Criterio de aprobación:* $\text{Puntaje SUS} > 68$ puntos (calificación "Buena" / "Excelente").
    * **Technology Acceptance Model (TAM):** Medición de Utilidad Percibida (PU) y Facilidad de Uso Percibida (PEOU).

### Paso 10.5: Roadmap de Evolución de la Especificación (Hacia SDD v2.0)
* **Hito 9: Red de Sensores de Largo Alcance (LoRaWAN):**
  * Incorporar soporte en `backend/main.py` y `sensors` para nodos sensores remotos en áreas abiertas del campus (estación meteorológica, paneles solares exteriores) mediante concentradores LoRaWAN y decodificador ChirpStack/TTN.
* **Hito 10: Inteligencia Artificial Predictiva (Machine Learning):**
  * Entrenar redes neuronales recurrentes (LSTM) sobre los históricos acumulados en `telemetry_records` para pronosticar consumo energético y proponer estrategias proactivas de climatización y encendido anticipado.
* **Hito 11: Federación de Modelos IFC Multi-Disciplina:**
  * Permitir la carga y federación simultánea en el visor 3D de modelos separados: Arquitectura + Estructuras + Instalaciones MEP + Mobiliario, permitiendo filtrado dinámico por disciplina.
* **Hito 12: Publicación Académica:**
  * Finalizar la redacción del paper formal para envío a revista indexada (ej: *Automation in Construction*, *Developments in the Built Environment* o *Journal of Building Engineering*), incorporando los resultados del benchmarking, las pruebas de software y el estudio empírico con usuarios.

