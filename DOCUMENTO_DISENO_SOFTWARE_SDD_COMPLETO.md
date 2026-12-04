# Documento de Diseño de Software (Software Design Description - SDD)
## Plataforma de Gemelo Digital Ciberfísico BIM + IoT para Instalaciones Universitarias
### Campus Central y Facultad de Arquitectura — Universidad de Cuenca

---

* **Código de Proyecto:** UCUENCA-BIM-IOT-DT-2026
* **Versión del Documento:** 1.6.1 (Importación Histórica CSV/JSON Multi-Día, Ciclo Cerrado Lakehouse Silver + Hot SQL y MLOps 24h/60m)
* **Metodología de Desarrollo:** Spec-Driven Development (SDD) & Open-BIM Standard
* **Estándar de Documentación:** IEEE Std 1016-2009 / ISO/IEC/IEEE 42010
* **Autores:** Xavier Peña, Raúl Ortiz-Gaona, Priscila Cedillo
* **Institución:** Grupo de Investigación BIM / Smart Cities — Universidad de Cuenca
* **Fecha de Emisión:** Noviembre de 2026

---

## Control de Versiones

| Versión | Fecha | Autor(es) | Descripción del Cambio |
| :--- | :--- | :--- | :--- |
| **0.1.0** | 2026-10-01 | Xavier Peña | Borrador inicial de requerimientos (`SPEC.md` base). |
| **0.2.0** | 2026-10-06 | Xavier Peña | Definición de contratos de datos WebSocket y esquema preliminar DB. |
| **0.5.0** | 2026-10-15 | Equipo BIM-IoT | Integración de motor Fragments (`.frag`), actuadores MQTT y QR BLIR. |
| **0.8.0** | 2026-10-23 | Equipo BIM-IoT | Implementación de Motor de Reglas en borde, Sniffer MQTT y módulo BI. |
| **1.0.0** | 2026-10-29 | Xavier Peña et al. | **Consolidación final del SDD**: Documentación integral de arquitectura, hardware físico, base de datos SQLite/PostgreSQL, frontend, backend y validación empírica Piattini. |
| **1.1.0** | 2026-11-04 | Xavier Peña et al. | **Ingesta Canónica Unificada y Gemelo Predictivo/Preventivo**: Normalización agnóstica de telemetría multi-métrica (MQTT y REST `/api/telemetry/ingest`), integración meteorológica abierta con Open-Meteo Cuenca, detección de derivas estadísticas y picos anómalos (Z-Score/CBM) y proyección anticipada con acciones prescriptivas de control físico. |
| **1.1.1** | 2026-11-06 | Xavier Peña et al. | **Unificación de Dispositivos Multi-Variable y Motor de Reglas en Lenguaje Natural**: Consolidación definitiva del modelo de datos de dispositivos y UX para usuarios no técnicos. |
| **1.1.2** | 2026-11-06 | Xavier Peña et al. | **Visualización de Gemelo Predictivo con Machine Learning y Trazabilidad Formal SDD**: Integración del widget interactivo `WidgetPredictiveForecast` en el frontend, matrices IEEE Std 830 y curvas de pronóstico. |
| **1.4.0** | 2026-11-25 | Xavier Peña et al. | **Saneamiento Políglota, Lakehouse Incremental y Motor ML Conformal**: SQLite WAL + PostgreSQL 16 en Docker, conversión `.ifc -> .frag` no bloqueante, Lakehouse Bronce particionado `year/month` por *watermark*, `XGBoost` / `RidgeCV` multi-dominio en hora local (UTC-5), Open-Meteo `past_days=14`, artefactos `.joblib`, intervalos conformales al 95%, auditoría *ground-truth* activa en `ml_forecast_evaluations` y anomalías contextuales `RESIDUAL_ANOMALY`. |
| **1.5.0** | 2026-11-25 | Xavier Peña et al. | **Estabilización Conformal, Generador Multi-Métrica y Gobernanza SDD-IA**: Interpolación climática sub-horaria lineal en Open-Meteo UTC, retardos por segmentos contiguos y filtro inercial anti-oscilación (`N >= 64` para `XGBoost`), inferencia de unidad por variable (`metrics_detail`), BI separado por `(sensor_code, metric_key)`, constructor de tableros por plantillas, paleta `Ctrl+K`, figuras vectoriales en paleta azul e [Informe de Declaración de IA y Trazabilidad SDD](docs/INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md). |
| **1.6.0** | 2026-11-25 | Xavier Peña et al. | **Cierre SOTA Lakehouse-MLOps en Ciclo Cerrado**: Upsert idempotente en Capa Plata Parquet, hidratación híbrida (`LAKEHOUSE_SILVER+HOT_SQL`) en `sync_and_get_resampled_series`, detección automática de *Concept Drift* ($\text{RMSE}_{\text{vivo}} > 1.6\times \text{RMSE}_{\text{CV}}$ sobre evaluaciones posteriores al entrenamiento) y *scheduler* asíncrono periódico (`mlops_background_loop` + endpoints `/api/analytics/mlops-status` y `/api/analytics/mlops/run-cycle`). |
| **1.6.1** | 2026-12-04 | Xavier Peña et al. | **Ingesta Histórica por Lotes (CSV/JSON) para Validación Offline Multi-Día**: Endpoints `/api/telemetry/import-batch/{sensor_code}` y `/api/telemetry/import-file/{sensor_code}`, normalización idempotente sin duplicados históricos, regeneración automática de cubos 15m/1h e indexación Bronce/Plata Parquet con panel gráfico en `DataLakehouseView.jsx` y prueba E2E de 1 semana (672 cubos). |

> [!NOTE]
> **Alcance de Seguridad en el Prototipo:** El esquema relacional incluye la tabla `users` con roles (`ADMIN`, `VIEWER`) preparada para futura integración con autenticación JWT/SSO institucional; la versión actual del prototipo opera en entorno de laboratorio/campus controlado sin muro de login obligatorio activo.



---

## 1. Introducción y Planteamiento del Problema

### 1.1 Contexto y Necesidad
La gestión tradicional de instalaciones (*Facility Management* - FM) y operación energética en campus universitarios típicamente adolece de tres fallas estructurales:
1. **Modelos BIM Desconectados y Pesados:** Los modelos arquitectónicos nativos en formato IFC (*Industry Foundation Classes*, ISO 16739) son archivos monolíticos de gran tamaño (100+ MB). Intentar renderizarlos en clientes web mediante parseo tradicional en crudo colapsa el navegador (tiempos de carga superiores a 25 segundos, consumo de memoria RAM de 1.4 GB y tasas de cuadro inferiores a 20 FPS).
2. **Carencia de Telemetría en Tiempo Real (BIM Estático):** La infraestructura física opera a ciegas. Los sistemas de información no conocen el estado operativo de aulas, iluminación o confort térmico en tiempo real, imposibilitando la detección automática del despilfarro energético (por ejemplo, aulas vacías con luminarias encendidas).
3. **Pérdida de Trazabilidad Ciberfísica del Mobiliario y Equipamiento (BLIR):** El mobiliario, computadores y proyectores se desplazan entre aulas mediante registros manuales o en hojas de cálculo, generando inconsistencias de inventario, activos extraviados y falta de auditoría espacial.

### 1.2 Objetivo del Sistema
Diseñar, implementar y evaluar una **Plataforma de Gemelo Digital Ciberfísico Web** basada en estándares Open-BIM (pipeline `.ifc` a `.frag` de alta compresión) e Internet de las Cosas (IoT bidireccional mediante MQTT y WebSockets), capaz de:
* Monitorear y comandar de forma bidireccional hardware físico real (Raspberry Pi 5 + sensores + actuadores + visión artificial YOLOv8).
* Visualizar fluidamente modelos a 60 FPS en el navegador web con renderizado por instancias.
* Auditar y manipular espacialmente en 3D el ciclo de vida del mobiliario con sincronización ciberfísica por código QR.
* Ejecutar un motor de reglas y automatizaciones de borde para salvaguarda energética.

---

## 2. Metodología Spec-Driven Development (SDD)

El proyecto se concibió bajo la filosofía **Spec-Driven Development (Desarrollo Guiado por Especificación)**, la cual establece:
1. **Congelamiento de Contratos de Datos (*Data Contracts First*):** Antes de codificar cualquier módulo, se fijaron las estructuras JSON de telemetría MQTT, mensajes WebSocket y esquemas de entidades IFC.
2. **Desacoplamiento Estricto por Capas:** Ningún componente visual del frontend depende directamente del hardware; toda interacción transita a través de un bus de eventos y un middleware REST/WebSocket.
3. **Trazabilidad de Requerimientos:** Cada funcionalidad visual corresponde a una tabla de base de datos normalizada, un endpoint REST y un tópico MQTT documentado en este SDD.

```mermaid
flowchart LR
    A["Especificación Formal (SPEC.md)"] --> B["Contratos de Datos (JSON / MQTT)"]
    B --> C["Modelado de BD (Postgres / SQLite)"]
    C --> D["Microservicios Backend (FastAPI)"]
    D --> E["Pipeline de Conversión IFC -> .frag"]
    E --> F["Visor 3D React (That Open Engine)"]
    D --> G["Nodo Físico Raspberry Pi 5 + YOLO"]
```

---

## 3. Arquitectura Global del Sistema

El sistema opera bajo una arquitectura distribuida en 5 capas desacopladas:

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 CAPA 5: CLIENTE WEB (FRONTEND)                              │
│                                                                                             │
│   React 18 + Vite + Tailwind CSS (Paleta UCuenca: #001781 / #D2070F)                         │
│   ┌───────────────────────────────┐  ┌──────────────────────────────────────────────────┐   │
│   │   VISOR 3D THAT OPEN ENGINE   │  │              MÓDULOS DE NEGOCIO                  │   │
│   │  - FragmentsManager (.frag)   │  │  - Monitor 3D (KPIs & Cards)   - Históricos BI   │   │
│   │  - TransformControls (Gizmo)  │  │  - Inventario Semántico        - Reglas & Alertas│   │
│   │  - Sprites Canvas 3D          │  │  - Gestión Activos BLIR        - Admin Portal    │   │
│   │  - Highlighter & Raycasting   │  │  - Escáner & Lote QR           - Wizard Sniffer  │   │
│   └───────────────────────────────┘  └──────────────────────────────────────────────────┘   │
└──────────────────────────────▲───────────────────────────────────────▲──────────────────────┘
                               │ WebSocket (/ws/telemetry)             │ HTTP REST (JSON)
┌──────────────────────────────▼───────────────────────────────────────▼──────────────────────┐
│                            CAPA 4: MIDDLEWARE & BACKEND (FASTAPI)                           │
│                                                                                             │
│   - TelemetryHub (WebSocket Broadcast asíncrono cada 2.0s)                                  │
│   - TelemetryMQTTClient (Paho MQTT con soporte para Brokers Secundarios TLS)                │
│   - Dynamic STEP Parser (ISO 10303-21 nativo para jerarquía espacial y mobiliario)          │
│   - Motor de Reglas en Borde (Evaluación de umbrales con cooldown anti-rebote)              │
│   - ThingsBoard Client (Conexión REST API a dashboards externos)                            │
│   - Pipeline IFC -> Fragments CLI (Worker con Node.js & Web-IFC WASM)                       │
└──────────────────────────────▲───────────────────────────────────────▲──────────────────────┘
                               │                                       │
┌──────────────────────────────▼───────────────────────┐ ┌─────────────▼──────────────────────┐
│         CAPA 3: PERSISTENCIA (BASE DE DATOS)         │ │   CAPA 2: BUS DE MENSAJERÍA (MQTT) │
│                                                      │ │                                    │
│   SQLite (bim_iot.db) / PostgreSQL                   │ │   Broker: broker.hivemq.com:1883   │
│   - users                 - bim_assets               │ │   Tópicos:                         │
│   - models                - asset_history            │ │   - Telemetría:                    │
│   - sensors               - telemetry_records        │ │     ucuenca/bim-iot/telemetry/+    │
│   - model_sensor_links    - rule_automations         │ │   - Comandos Downlink:             │
│                                                      │ │     ucuenca/bim-iot/commands/+     │
└──────────────────────────────────────────────────────┘ └─────────────▲──────────────────────┘
                                                                       │ MQTT Pub / Sub
┌──────────────────────────────────────────────────────────────────────┴──────────────────────┐
│                                CAPA 1: DISPOSITIVOS Y BORDE FÍSICO                          │
│                                                                                             │
│   ┌──────────────────────────────────────────────┐  ┌────────────────────────────────────┐  │
│   │        NODO FÍSICO REAL (Raspberry Pi 5)     │  │        SIMULADORES DE BORDE        │  │
│   │  - Sensores: DHT11 (GPIO D4)                 │  │  - simulador_nodo_iot.py (Aula Pi) │  │
│   │  - Actuadores: 3 LEDs (GPIO 17, 27, 22)      │  │  - simulador_nodo_dht11.py (CO2)   │  │
│   │  - Servo (GPIO 12) + Buzzer (GPIO 18)        │  │  - mock_physical_sensor.py (Solar) │  │
│   │  - 4 Botones físicos con interrupciones      │  │                                    │  │
│   │  - Visión: YOLOv8n (Conteo personas cámara)  │  │                                    │  │
│   └──────────────────────────────────────────────┘  └────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Diseño Detallado de Bases de Datos

El sistema implementa una arquitectura de persistencia relacional híbrida, con configuración para **PostgreSQL** en producción y **SQLite** (`bim_iot.db`) para portabilidad y ejecución local inmediata, manteniendo compatibilidad de tipos mediante SQLAlchemy ORM.

### 4.1 Diagrama Entidad-Relación (ERD)

```mermaid
erDiagram
    USERS ||--o{ MODELS : "sube / administra"
    MODELS ||--o{ MODEL_SENSOR_LINKS : "vincula en 3D"
    MODELS ||--o{ BIM_ASSETS : "contiene elementos"
    SENSORS ||--o{ MODEL_SENSOR_LINKS : "enlazado a GlobalId"
    SENSORS ||--o{ TELEMETRY_RECORDS : "acumula historicos"
    SENSORS ||--o{ RULE_AUTOMATIONS : "dispara / acciona"
    BIM_ASSETS ||--o{ ASSET_HISTORY : "registra movimientos"

    USERS {
        uuid id PK
        string username UK
        string password_hash
        string role
        datetime created_at
    }

    MODELS {
        uuid id PK
        string name
        string description
        string ifc_file_path
        string frag_file_path
        datetime upload_date
        uuid uploaded_by FK
    }

    SENSORS {
        uuid id PK
        string sensor_code UK
        string type
        string description
        string status
        string protocol
        string endpoint
        int port
        string topic_or_path
        string unit
        string json_path
        int poll_interval
        boolean use_tls
        string username_or_token
        string password
        string device_id
        json selected_keys
        boolean is_actuator
        string command_topic
        json supported_commands
    }

    MODEL_SENSOR_LINKS {
        uuid id PK
        uuid model_id FK
        uuid sensor_id FK
        string ifc_global_id
        json coordinates
    }

    BIM_ASSETS {
        uuid id PK
        string element_guid
        int express_id
        uuid model_id FK
        string name
        string category
        string origin_space
        string current_space
        string status
        string assigned_to
        string notes
        float position_x
        float position_y
        float position_z
        float original_position_x
        float original_position_y
        float original_position_z
        json dimensions
        datetime created_at
        datetime updated_at
    }

    ASSET_HISTORY {
        uuid id PK
        uuid asset_id FK
        string action_type
        string description
        from_space string
        to_space string
        from_status string
        to_status string
        float position_x
        float position_y
        float position_z
        string assigned_to
        string notes
        datetime created_at
    }

    TELEMETRY_RECORDS {
        int id PK
        string sensor_code
        string metric_key
        float value
        string unit
        datetime timestamp
    }

    RULE_AUTOMATIONS {
        uuid id PK
        string name
        boolean enabled
        string trigger_sensor_code
        string metric_key
        string operator
        float threshold_value
        string action_type
        string alert_severity
        string alert_message
        string target_device_id
        string command_method
        json command_params
        int cooldown_seconds
        datetime last_triggered_at
        datetime created_at
    }
```

### 4.2 Diccionario Exhaustivo de Tablas

#### 1. Tabla: `users`
Administra el control de acceso basado en roles (RBAC) para el portal institucional.
* **`id`** (`CHAR(32)` / UUID, PK): Identificador único del usuario.
* **`username`** (`VARCHAR`, Unique, Index): Nombre de usuario institucional.
* **`password_hash`** (`VARCHAR`): Contraseña cifrada mediante hash seguro (bcrypt/Argon2).
* **`role`** (`VARCHAR`, Default: `'VIEWER'`): Nivel de privilegios (`ADMIN` o `VIEWER`).
* **`created_at`** (`DATETIME`): Marca temporal de creación de la cuenta.

#### 2. Tabla: `models`
Registra los gemelos digitales cargados en la plataforma con sus respectivas rutas en disco.
* **`id`** (`CHAR(32)` / UUID, PK): Identificador del modelo BIM.
* **`name`** (`VARCHAR`): Nombre representativo (ej: *Facultad de Arquitectura Actualización 2018*).
* **`description`** (`VARCHAR`): Descripción del alcance y metadatos de la edificación.
* **`ifc_file_path`** (`VARCHAR`): Ruta física del archivo fuente original `.ifc`.
* **`frag_file_path`** (`VARCHAR`): Ruta física del archivo optimizado binario `.frag` servido al visor 3D.
* **`upload_date`** (`DATETIME`): Fecha y hora de subida e importación.
* **`uploaded_by`** (`CHAR(32)` / UUID, FK -> `users.id`): Usuario que realizó la carga.

#### 3. Tabla: `sensors`
Catálogo de nodos IoT físicos y virtuales vinculables a objetos espaciales.
* **`id`** (`CHAR(32)` / UUID, PK): Identificador único interno.
* **`sensor_code`** (`VARCHAR`, Unique, Index): Código operativo del dispositivo (ej: `DHT11-AULA`, `SOLAR-001`).
* **`type`** (`VARCHAR`): Clasificación funcional (`Clima y Actuadores`, `Solar`, `Red Eléctrica`, `Genérico`).
* **`description`** (`VARCHAR`): Ubicación o nombre coloquial del nodo (ej: *Nodo Aula IoT DHT11*).
* **`status`** (`VARCHAR`, Default: `'ACTIVO'`): Estado de supervisión (`ACTIVO`, `DESHABILITADO`, `MANTENIMIENTO`, `OFFLINE`).
* **`protocol`** (`VARCHAR`, Default: `'MQTT'`): Protocolo de transporte (`MQTT`, `HTTP_POLL`, `THINGSBOARD`, `SIMULATED`).
* **`endpoint`** (`VARCHAR`): Host del broker o URL de la API externa (ej: `broker.hivemq.com`).
* **`port`** (`INTEGER`, Default: `1883`): Puerto de conexión TCP.
* **`topic_or_path`** (`VARCHAR`): Tópico MQTT de suscripción de telemetría (ej: `ucuenca/bim-iot/telemetry/DHT11-AULA`).
* **`unit`** (`VARCHAR`, Default: `'kW'` / `'°C'`): Unidad de medida para visualización en dashboards.
* **`json_path`** (`VARCHAR`, Default: `'value'`): Clave en el payload JSON que contiene la variable primaria.
* **`poll_interval`** (`INTEGER`, Default: `5`): Periodo de sondeo en segundos para protocolos HTTP/Poll.
* **`use_tls`** (`BOOLEAN`, Default: `False`): Indicador de cifrado TLS/SSL para conexiones seguras (puerto 8883).
* **`username_or_token`** (`VARCHAR`, Nullable): Credenciales de autenticación MQTT o Token de dispositivo ThingsBoard.
* **`password`** (`VARCHAR`, Nullable): Contraseña para conexión a brokers privados.
* **`device_id`** (`VARCHAR`, Nullable): Identificador de entidad externa en plataformas IoT.
* **`selected_keys`** (`JSON`, Nullable): Arreglo de métricas seleccionadas para monitoreo simultáneo.
* **`is_actuator`** (`BOOLEAN`, Default: `False`): Bandera que indica si el nodo soporta comandos downlink bidireccionales.
* **`command_topic`** (`TEXT`, Nullable): Tópico MQTT al cual el visor BIM publica órdenes (ej: `ucuenca/bim-iot/commands/DHT11-AULA`).
* **`supported_commands`** (`JSON`, Nullable): Lista de métodos aceptados (ej: `["setLight1", "setLight2", "setLight3", "resetAlarm", "setServo"]`).
* **`metric_profile`** (`JSON`, Nullable): Perfil analítico para mantenimiento y predicción (`z_threshold`, `drift_window_hours`, `drift_tolerance_pct`, `cbm_limit_hours`, `correlate_weather`, `dynamics`).

#### 4. Tabla: `model_sensor_links`
Mapeo de enlace directo (*Live Binding*) entre un sensor físico y una entidad virtual en el modelo.
* **`id`** (`CHAR(32)` / UUID, PK): Identificador único del enlace.
* **`model_id`** (`CHAR(32)`, FK -> `models.id`): Modelo BIM donde existe la entidad.
* **`sensor_id`** (`CHAR(32)`, FK -> `sensors.id`): Sensor físico asociado.
* **`ifc_global_id`** (`VARCHAR`, Index): GUID estándar del elemento IFC o espacio 3D (ej: `DHT11_AULA_SPACE_01`).
* **`coordinates`** (`JSON`, Nullable): Sobrescritura de coordenadas tridimensionales `{ "x": float, "y": float, "z": float }` para la colocación de etiquetas flotantes en la escena 3D.

#### 5. Tabla: `bim_assets`
Repositorio de Información del Ciclo de Vida del Edificio (BLIR). Mantiene el estado ciberfísico actual y de línea base de los bienes muebles.
* **`id`** (`CHAR(32)` / UUID, PK): Identificador interno del activo.
* **`element_guid`** (`VARCHAR`, Index): GUID original asignado en la modelación BIM / Revit (ej: `3QQXq3P7nDnBi7YIOemi43`).
* **`express_id`** (`INTEGER`, Nullable): ID numérico interno dentro del archivo IFC.
* **`model_id`** (`CHAR(32)`, Nullable, FK -> `models.id`): Modelo al que pertenece el objeto.
* **`name`** (`VARCHAR`): Denominación del bien (ej: *CAB11*, *Silla Ergonómica Docente*, *Proyector Láser*).
* **`category`** (`VARCHAR`): Tipo IFC (`IFCFURNISHINGELEMENT`, `IFCAUDIOVISUALAPPLIANCE`, etc.).
* **`origin_space`** (`VARCHAR`): Aula o recinto original asignado en planos (ej: *Primer Nivel - Aula 102*).
* **`current_space`** (`VARCHAR`): Ubicación física actual auditada (ej: *Segundo Nivel - Taller de Maquetas*).
* **`status`** (`VARCHAR`, Default: `'DISPONIBLE'`): Estado operativo (`DISPONIBLE`, `PRESTADO`, `MOVIDO`, `REASIGNADO`, `EN_MANTENIMIENTO`, `DE_BAJA`).
* **`assigned_to`** (`VARCHAR`, Nullable): Nombre o cédula de la persona o custodio responsable del bien.
* **`notes`** (`VARCHAR`, Nullable): Observaciones de auditoría física o reporte de novedades.
* **`position_x`, `position_y`, `position_z`** (`FLOAT`): Coordenadas espaciales actuales en el mundo 3D del visor.
* **`original_position_x`, `original_position_y`, `original_position_z`** (`FLOAT`): Coordenadas espaciales originales de diseño (línea base invariable).
* **`dimensions`** (`JSON`, Nullable): Ancho, alto y profundidad del elemento extraídos de las cotas BIM.
* **`created_at`, `updated_at`** (`DATETIME`): Marcas temporales de creación y última actualización.

#### 6. Tabla: `asset_history`
Registro inmutable de auditoría para trazabilidad y viajes en el tiempo (*Time-Travel Reversion*).
* **`id`** (`CHAR(32)` / UUID, PK): Identificador de la transacción de auditoría.
* **`asset_id`** (`CHAR(32)`, FK -> `bim_assets.id`): Bien auditado.
* **`action_type`** (`VARCHAR`): Tipo de operación (`REGISTRO`, `TRASLADO`, `PRESTAMO`, `DEVOLUCION`, `REASIGNACION`, `REVERSION`).
* **`description`** (`VARCHAR`): Resumen textual de la acción (ej: *Retorno a espacio de origen: Primer Nivel*).
* **`from_space`** (`VARCHAR`): Espacio origen previo al movimiento.
* **`to_space`** (`VARCHAR`): Espacio destino después del movimiento.
* **`from_status`** (`VARCHAR`): Estado previo del activo.
* **`to_status`** (`VARCHAR`): Nuevo estado operativo.
* **`position_x`, `position_y`, `position_z`** (`FLOAT`): Posición tridimensional exacta registrada en ese momento histórico.
* **`assigned_to`** (`VARCHAR`, Nullable): Responsable en el instante de la transacción.
* **`notes`** (`VARCHAR`, Nullable): Comentarios adicionales.
* **`created_at`** (`DATETIME`): Marca de tiempo del suceso histórico.

#### 7. Tabla: `telemetry_records`
Almacenamiento de series de tiempo para telemetría de alta frecuencia (más de 26,490 registros acumulados).
* **`id`** (`INTEGER`, PK, Autoincrement): Secuencial único del registro.
* **`sensor_code`** (`VARCHAR`, Index): Código del sensor emisor.
* **`metric_key`** (`VARCHAR`, Index): Clave de la métrica (`temperature`, `humidity`, `occupancy`, `value`).
* **`value`** (`FLOAT`): Magnitud física medida.
* **`unit`** (`VARCHAR`, Nullable): Unidad de ingeniería (`°C`, `%`, `kW`, `ppm`).
* **`timestamp`** (`DATETIME`, Index): Marca temporal UTC del muestreo.

#### 8. Tabla: `rule_automations`
Reglas lógicas del motor de automatización en borde y disparo de alertas/actuadores.
* **`id`** (`CHAR(32)` / UUID, PK): Identificador único de la regla.
* **`name`** (`VARCHAR`): Nombre descriptivo (ej: *Alerta Térmica Aula*, *Apagar si no hay nadie*).
* **`enabled`** (`BOOLEAN`, Default: `True`): Estado de activación de la regla.
* **`trigger_sensor_code`** (`VARCHAR`): Sensor evaluado como condición disparadora (IF).
* **`metric_key`** (`VARCHAR`): Métrica específica a monitorear (`temperature`, `occupancy`, `value`).
* **`operator`** (`VARCHAR`, Default: `'>'`): Operador relacional (`>`, `<`, `>=`, `<=`, `==`, `!=`).
* **`threshold_value`** (`FLOAT`): Valor numérico umbral de comparación.
* **`evaluation_mode`** (`VARCHAR`, Default: `'REALTIME_THRESHOLD'`): Modo de evaluación (`REALTIME_THRESHOLD`, `PREDICTED_HORIZON`, `ANOMALY_DRIFT`, `CBM_ACCUMULATED`).
* **`forecast_horizon_hours`** (`INTEGER`, Nullable): Horizonte temporal en horas para pre-evaluación predictiva (ej: 0.25 para 15m, 2h, 6h).
* **`drift_sensitivity`** (`FLOAT`, Nullable): Sensibilidad en sigmas para evaluación estadística.
* **`action_type`** (`VARCHAR`): Acción a ejecutar (`ALERT_ONLY`, `SEND_COMMAND`, `ALERT_AND_COMMAND`).
* **`alert_severity`** (`VARCHAR`, Default: `'AVISO'`): Nivel de criticidad (`INFO`, `AVISO`, `CRÍTICO`).
* **`alert_message`** (`VARCHAR`): Plantilla del mensaje con interpolación (ej: `Temperatura alta: {value} °C`).
* **`target_device_id`** (`VARCHAR`, Nullable): Dispositivo actuador receptor de la orden (THEN).
* **`command_method`** (`VARCHAR`, Nullable): Método de actuación invocado (ej: `setLight1`, `resetAlarm`).
* **`command_params`** (`JSON`, Nullable): Argumentos del comando (ej: `false`, `true`, `90`).
* **`cooldown_seconds`** (`INTEGER`, Default: `20`): Temporizador de enfriamiento anti-rebote para evitar saturación de comandos.
* **`last_triggered_at`** (`DATETIME`, Nullable): Marca de la última ejecución efectiva de la regla.
* **`created_at`** (`DATETIME`): Fecha de configuración de la regla.

#### 9. Tabla: `telemetry_forecasts`
Almacenamiento de inferencias prospectivas generadas por el modelo de Machine Learning (Scikit-Learn Ridge).
* **`id`** (`INTEGER`, PK, Auto): Clave primaria secuencial.
* **`sensor_code`** (`VARCHAR`, Index): Dispositivo proyectado.
* **`metric_key`** (`VARCHAR`, Index): Clave de métrica (`temperature`, `humidity`, `power`, etc.).
* **`forecast_timestamp`** (`DATETIME`, Index): Estampa temporal futura proyectada ($t + h$).
* **`predicted_value`** (`FLOAT`): Valor numérico estimado por el modelo de ML.
* **`confidence_lower`** (`FLOAT`): Cota inferior del intervalo de confianza analítico al 95%.
* **`confidence_upper`** (`FLOAT`): Cota superior del intervalo de confianza analítico al 95%.
* **`model_name`** (`VARCHAR`): Nombre del modelo (`RIDGE_WEATHER_AWARE_ML`, `AUTOREGRESSIVE_RIDGE_ML`).
* **`generated_at`** (`DATETIME`): Momento exacto de cómputo de la inferencia.

#### 10. Tabla: `preventive_anomalies`
Registro de auditoría del estado de salud ciberfísica y mantenimiento preventivo por condición (CBM).
* **`id`** (`INTEGER`, PK, Auto): Clave primaria secuencial.
* **`sensor_code`** (`VARCHAR`, Index): Dispositivo afectado.
* **`metric_key`** (`VARCHAR`, Index): Métrica analizada.
* **`anomaly_score`** (`FLOAT`): Puntuación cuantitativa de la desviación ($z$-score o ratio de vida útil).
* **`anomaly_type`** (`VARCHAR`): Tipo (`OUTLIER_SPIKE`, `TREND_DRIFT`, `WEAR_ACCUMULATED`).
* **`severity`** (`VARCHAR`): Nivel (`AVISO`, `CRÍTICO`).
* **`description`** (`VARCHAR`): Diagnóstico explicable generado por el motor analítico.
* **`detected_at`** (`DATETIME`): Fecha y hora de detección.
* **`status`** (`VARCHAR`, Default: `'PENDIENTE'`): Estado de gestión (`PENDIENTE`, `REVISADO`, `RESUELTO`).

#### 11. Tabla: `telemetry_aggregates` (Continuous Downsampled Buckets)
Persistencia especializada en series temporales con remuestreo regular para eliminar cuellos de botella de I/O y alimentar el pipeline de Machine Learning:
* **`id`** (`INTEGER`, PK, Auto): Clave primaria secuencial.
* **`sensor_code`** (`VARCHAR`, Index): Código unívoco del sensor.
* **`metric_key`** (`VARCHAR`, Index): Clave de magnitud (`temperature`, `co2`, `power`, etc.).
* **`bucket_interval`** (`VARCHAR`, Index): Cadencia de agregación (`15m`, `1h`, `1d`).
* **`bucket_start`** (`DATETIME`, Index): Marca temporal inicial del intervalo.
* **`avg_value`** (`FLOAT`): Valor promedio del intervalo.
* **`min_value`** (`FLOAT`): Valor mínimo registrado.
* **`max_value`** (`FLOAT`): Valor máximo registrado.
* **`std_value`** (`FLOAT`, Nullable): Desviación estándar dentro del intervalo.
* **`sample_count`** (`INTEGER`): Número de lecturas crudas agregadas.

#### 12. Tabla: `ml_models_registry` (MLOps Model Governance)
Registro formal y versionado de modelos de Machine Learning entrenados:
* **`id`** (`UUID`, PK): Identificador único global del modelo.
* **`model_name`** (`VARCHAR`): Nombre descriptivo (`DHT11-TEMP_temperature_XGBOOST`).
* **`sensor_code`** (`VARCHAR`, Index): Dispositivo asociado.
* **`metric_key`** (`VARCHAR`, Index): Variable objetivo modelada.
* **`algorithm`** (`VARCHAR`): Arquitectura ML (`XGBOOST_WEATHER_AWARE_SOTA`, `RIDGE_REGULARIZED_FALLBACK`).
* **`hyperparameters`** (`JSON`): Configuración de entrenamiento (`max_depth`, `learning_rate`, `subsample`, etc.).
* **`features_list`** (`JSON`): Vector de características explicativas de entrada.
* **`metrics`** (`JSON`): Métricas de validación cruzada (`rmse`, `mae`, `r2`, `cv_folds`).
* **`training_start`** / **`training_end`** (`DATETIME`): Rango temporal de entrenamiento.
* **`sample_count`** (`INTEGER`): Número de muestras regulares procesadas.
* **`status`** (`VARCHAR`): Estado operativo (`ACTIVE`, `ARCHIVED`).
* **`trained_at`** (`DATETIME`): Momento exacto de finalización del entrenamiento.

#### 13. Tabla: `ml_forecast_evaluations` (Ground-Truth Drift Tracking)
Auditoría continua de precisión confrontando las predicciones pasadas con la telemetría real posterior:
* **`id`** (`INTEGER`, PK, Auto): Clave primaria.
* **`forecast_id`** (`INTEGER`, FK, Nullable): Referencia al pronóstico emitido.
* **`sensor_code`** (`VARCHAR`, Index): Dispositivo evaluado.
* **`metric_key`** (`VARCHAR`, Index): Métrica comparada.
* **`target_timestamp`** (`DATETIME`, Index): Momento diana de la inferencia.
* **`predicted_value`** (`FLOAT`): Valor que el modelo pronosticó.
* **`actual_value`** (`FLOAT`): Valor real que se midió en campo.
* **`error_abs`** (`FLOAT`): Error absoluto $|y - \hat{y}|$.
* **`error_sq`** (`FLOAT`): Error cuadrático $(y - \hat{y})^2$.
* **`evaluated_at`** (`DATETIME`): Momento de la auditoría.

---

### 4.3 Arquitectura Data Lakehouse Medallón (Apache Parquet + PyArrow)

Para resolver la incompatibilidad entre la ingesta continua a alta frecuencia y el entrenamiento de modelos analíticos masivos, el sistema incorpora un **Embedded Lakehouse** desacoplado bajo el estándar de **Arquitectura Medallón**:

```
data_lake/
├── bronze/                                    <-- Capa Bronce: Ingesta Incremental por Watermark
│   └── sensor_code=DHT11-AULA/
│       └── year=2026/month=11/part.parquet    (Parquet Snappy particionado por fecha)
├── silver/                                    <-- Capa Plata: Series Regulares Curadas
│   └── sensor_code=DHT11-AULA/
│       └── metric_key=temperature/
│           ├── aggregates_15min.parquet       (Cubos regulares 15m con avg, min, max, std)
│           └── aggregates_1h.parquet          (Cubos regulares 1h)
└── gold/                                      <-- Capa Oro: Feature Store Bioclimático
    └── sensor_code=DHT11-AULA/
        └── temperature_features_15min.parquet (Matriz X + y lista para entrenamiento)
```

#### Principios Técnicos y Métricas Verificadas:
1. **Desacoplamiento de I/O y Exportación Incremental:** La Capa Bronce mantiene marcas de agua (`_metadata.json`) por `sensor_code` exportando únicamente registros con `id > last_exported_id`.
2. **Reducción Verificada de Almacenamiento:** Sobre `46,385` registros activos de telemetría, la Capa Bronce particionada ocupa **`0.406 MB`** en Parquet Snappy frente a **`9.14 MB`** de la base SQLite operacional (`95.6%` de ahorro frente a SQLite y `35.8%` de compresión columnar sobre el tamaño descomprimido de los *row groups* Parquet).
3. **Gobierno de Datos y Trazabilidad:** Cumple con las directrices metodológicas del Framework de Gemelos Digitales de la Universidad de Cuenca (Ortiz-Gaona & Cedillo, 2025).

---


## 5. Módulos del Sistema y Funcionamiento


### 5.1 Módulo 1: Borde Físico IoT y Hardware Real (Raspberry Pi 5)
Implementado en el archivo maestro de producción `gemelo_digital_raspberry.py` y replicado para pruebas en `simulador_nodo_iot.py`.

#### Especificación de Hardware y Pines GPIO (Raspberry Pi 5):
* **Control de Iluminación:** 3 diodos LED conectados a `GPIO 17` (Luz 1), `GPIO 27` (Luz 2) y `GPIO 22` (Luz 3).
* **Entradas Físicas de Usuario:** 4 pulsadores con interrupciones hardware y lógica de *debounce* (0.2s):
  * `GPIO 24`: Pulsador de Luz 1 (conmutación local).
  * `GPIO 25`: Pulsador de Luz 2 (conmutación local).
  * `GPIO 8`: Pulsador de Luz 3 (conmutación local).
  * `GPIO 26`: Pulsador de reseteo / silenciamiento manual de alarma.
* **Actuador Acústico:** Zumbador piezoeléctrico activo (*Buzzer*) en `GPIO 18`.
* **Actuador Mecánico:** Servomotor PWM SG90 conectado a `GPIO 12` con tiempos de pulso de `0.5ms` a `2.5ms` (simulación de apertura/cierre de ventilación o persiana).
* **Sensor Ambiental:** Adafruit DHT11 conectado al pin de datos `GPIO D4`, adquiriendo temperatura (°C) y humedad relativa (%) con tolerancia a fallas de lectura de bus unifilar.

```mermaid
graph TD
    subgraph Raspberry Pi 5
        CAM[Cámara USB 640x480] -->|Frames cv2| YOLO[YOLOv8n Inferencia]
        YOLO -->|Conteo Personas| OCC[Ocupación Aula]
        DHT[Sensor DHT11 GPIO D4] -->|Temperatura & Humedad| CLIMA[Variables Ambientales]
        BTNS[Pulsadores Físicos GPIO] -->|Interrupciones| SYNC_L[Control Local Luces]
        
        LOGIC{¿Aula Vacía & Luces ON?}
        OCC --> LOGIC
        SYNC_L --> LOGIC
        
        LOGIC -->|Sí (Despilfarro)| ALARM[Activar Alarma: Buzzer GPIO 18 + Servo GPIO 12]
        LOGIC -->|No| NORMAL[Desactivar Alarma]
        
        MQTT_PUB[Publicador MQTT Telemetría]
        CLIMA --> MQTT_PUB
        OCC --> MQTT_PUB
        SYNC_L --> MQTT_PUB
        ALARM --> MQTT_PUB
        
        MQTT_SUB[Suscriptor MQTT Comandos] -->|setLight / resetAlarm| ACTUATORS[Actuadores GPIO]
    end
    
    MQTT_PUB -->|Tópico Telemetría| BROKER[Broker MQTT HiveMQ]
    BROKER -->|Tópico Comandos| MQTT_SUB
```

#### Motor de Visión Artificial (YOLOv8):
* Corre de forma asíncrona en un hilo independiente (`threading.Thread`) capturando fotogramas de video mediante OpenCV a 640x480 píxeles.
* Ejecuta el modelo neuronal optimizado `yolov8n.pt`, filtrando exclusivamente la clase `0` (*Person*) con un umbral de confianza de 0.50.
* Cuenta en tiempo real el número de personas en el aula (`occupancy_count = len(results[0].boxes)`).
* **Lógica Autónoma de Ahorro Energético en Borde:**
  $$\text{Condición de Alarma} = (\text{occupancy} == 0) \land (\text{L1} \lor \text{L2} \lor \text{L3})$$
  Si el aula queda desierta pero cualquier luminaria permanece encendida, el nodo físico activa inmediatamente el zumbador acústico, abre el servomotor a 90° y transmite el evento de alarma al Gemelo Digital con latencia media de 42 ms.

---

### 5.2 Módulo 2: Comunicaciones, Ingesta y Protocolo MQTT Bidireccional
Implementado en `backend/mqtt_client.py` y `backend/main.py`.

#### Especificación de Tópicos y Formato de Mensajería:
* **Canal de Telemetría (Uplink):** `ucuenca/bim-iot/telemetry/{DEVICE_CODE}`
  * Frecuencia: Cada 2.0 segundos o por evento de cambio de estado.
  * Ejemplo de Carga Útil (Payload JSON):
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

* **Canal de Comandos Remotos (Downlink):** `ucuenca/bim-iot/commands/{DEVICE_CODE}`
  * Origen: Clics de usuario en los interruptores del visor 3D o ejecución del Motor de Reglas.
  * Ejemplo de Carga Útil (Payload JSON):
    ```json
    {
      "method": "setLight1",
      "params": true
    }
    ```
  * Métodos soportados: `setLight1`, `setLight2`, `setLight3`, `resetAlarm`, `setServo`.

#### Cliente MQTT Avanzado y Sniffer Dinámico de Red:
* **Soporte de Múltiples Brokers Simultáneos:** La clase `TelemetryMQTTClient` maneja una instancia para el broker público HiveMQ y puede generar dinámicamente clientes secundarios (`connect_custom_broker`) para servidores con certificados TLS (puerto 8883) o autenticación por usuario/contraseña.
* **Sniffer de Variables (`/api/integrations/mqtt/sniff`):** Permite al administrador ingresar cualquier tópico MQTT desconocido de la red del campus; el backend escucha durante 3.5 segundos, analiza la estructura del JSON recibido, descubre las claves disponibles, deduce su tipo de dato y unidad, y permite crearlas en lote como nuevos sensores en la base de datos.

---

### 5.3 Módulo 3: Backend Middleware y Servicios de API (FastAPI)
Implementado en `backend/main.py` (1,605 líneas de código), `database.py`, `db_models.py` y `schemas.py`.

#### Resumen de Rutas y Endpoints REST:

| Método | Ruta | Descripción y Función |
| :--- | :--- | :--- |
| `GET` | `/` | Chequeo de salud del servicio y lista de modelos IFC/FRAG en disco. |
| `GET` | `/api/devices` | Retorna catálogo de dispositivos con su enlace 3D (`GlobalId`), ubicación y coordenadas. |
| `POST` | `/api/devices/{device_id}/command` | Envía orden de control bidireccional hacia un actuador MQTT. |
| `GET` | `/api/telemetry/latest` | Obtiene el último paquete de telemetría consolidado en memoria. |
| `POST` | `/api/telemetry/ingest/{sensor_code}` | Webhook HTTP para ingesta directa de microcontroladores sin soporte MQTT nativo. |
| `WS` | `/ws/telemetry` | Socket bidireccional en tiempo real que difunde datos de todos los sensores cada 2 segundos. |
| `GET` | `/api/ifc/spaces` | Retorna la estructura de pisos y aulas extraídas dinámicamente del archivo IFC. |
| `GET` | `/api/ifc/elements` | Consulta los elementos de mobiliario e infraestructura contenidos en un aula seleccionada. |
| `POST` | `/api/ifc/import-space-assets` | Importa masivamente elementos de un aula 3D hacia el inventario de activos BLIR. |
| `GET/POST`| `/api/admin/models` | Consulta y subida de archivos IFC con conversión automática a `.frag`. |
| `DELETE` | `/api/admin/models/{model_id}` | Elimina un modelo registrado y sus archivos asociados. |
| `GET/POST`| `/api/admin/sensors` | CRUD de sensores y actuadores con configuración de protocolo y credenciales. |
| `PATCH` | `/api/admin/sensors/{id}/status` | Cambia el estado del sensor (`ACTIVO`, `DESHABILITADO`, `MANTENIMIENTO`). |
| `GET/POST`| `/api/rules` | CRUD del motor de reglas y umbrales de automatización. |
| `PATCH` | `/api/rules/{id}/toggle` | Activa o desactiva una regla de borde en caliente. |
| `POST` | `/api/integrations/mqtt/sniff` | Herramienta de detección y sniffer en vivo de tópicos MQTT. |
| `POST` | `/api/sensors/batch` | Creación masiva de sensores a partir de las variables descubiertas por el sniffer. |
| `POST` | `/api/analytics/bi-query` | Motor de consulta para Business Intelligence con agregaciones temporales. |
| `GET` | `/api/assets` | Lista de bienes con ubicación actual vs original y estado de custodia. |
| `GET` | `/api/assets/{id}` | Consulta de activo por UUID interno, GUID de Revit o ExpressID. |
| `PUT` | `/api/assets/{id}` | Actualización de posición 3D, custodio, notas y estado del bien. |
| `POST` | `/api/assets/{id}/return` | Orden de retorno espacial automático al aula de diseño original. |
| `POST` | `/api/assets/{id}/reassign` | Reasignación permanente de la línea base del bien a su aula actual. |
| `GET` | `/api/assets/{id}/history` | Historial de auditoría completo del bien con registros de traslados. |
| `POST` | `/api/assets/{id}/revert/{hid}` | Operación de "Viaje en el Tiempo": revierte el bien a un estado histórico previo. |

---

### 5.4 Módulo 4: Procesamiento Espacial IFC Dinámico y Pipeline de Fragmentación
Implementado en `backend/parse_ifc_helper.py` y `frontend/convert_to_frag.mjs`.

#### 1. Parser IFC Nativo Dinámico (ISO 10303-21):
* El sistema incluye un motor en Python que no depende de librerías externas pesadas. Lee directamente la gramática STEP del estándar IFC (compatible con IFC2X3 e IFC4).
* Decodifica secuencias de escape complejas de caracteres internacionales:
  * Latin-1 (`\X\HH`), como `\X\F3` $\to$ `ó`.
  * Unicode UCS-2 / UTF-16 (`\X2\HHHH\X0\`), resolviendo tildes y caracteres especiales del campus.
  * Unicode UCS-4 (`\X4\HHHHHHHH\X0\`).
* Resuelve relaciones de agregación y contención espacial (`IFCRELAGGREGATES` e `IFCRELCONTAINEDINSPATIALSTRUCTURE`), vinculando de forma unívoca cada pupitre, silla o luminaria con su correspondiente `IFCBUILDINGSTOREY` (Piso) e `IFCSPACE` (Aula).
* Mapea más de 20 tipos IFC inventoriables con iconos y etiquetas estilizadas (Mobiliario, Luminarias, Climatización, Sensores, Tomas de Corriente, etc.).

#### 2. Pipeline de Conversión IFC $\to$ Fragments (`.frag`):
* Convierte archivos pesados IFC en formato binario fragmentado mediante `@thatopen/fragments` y `web-ifc` compilado en WebAssembly.
* **Resultados de Optimización en el Modelo de la Facultad de Arquitectura:**
  * Tamaño original en disco: **102.2 MB** (`.ifc`).
  * Tamaño optimizado en fragmentos: **18.4 MB** (`.frag`).
  * **Tasa de reducción de tamaño:** **82.0% de compresión.**
  * Tiempos de inicio utilizable (*Time-to-Interactive* - TTI): De 24.8 s a **3.2 s** (reducción del 87.1%).
  * Memoria consumida en el navegador: De 1,420 MB a **380 MB** (ahorro del 73.2%).

---

### 5.5 Módulo 5: Visor 3D y Frontend Web (React 18 + That Open Engine)
Implementado en `frontend/src/components/BimViewerFrag.jsx` (1,848 líneas de código), `App.jsx`, `LayerManager.jsx`, `SemanticInventory.jsx` y `AssetManagement.jsx`.

#### Capacidades del Visor 3D:
1. **Renderizado de Fragmentos Instanciados:** Carga geométrica a través de `FragmentsManager`, agrupando elementos idénticos en llamadas de dibujado consolidadas (*InstancedMesh*), reduciendo los *draw calls* de ~4,200 a menos de 310.
2. **Manipulación Espacial con Gizmo 3D (`TransformControls`):** Al seleccionar un bien en el modo de auditoría, se proyecta un gizmo de traslación tridimensional interactivo. El usuario puede arrastrar el activo a una nueva posición en el espacio; el visor recalcula en tiempo real las coordenadas `(x, y, z)` y muestra una silueta en alambre (*Ghost Wireframe*) en la posición de origen original.
3. **Etiquetas 3D Dinámicas (*Sprites Canvas*):** Se generan sprites bidimensionales flotantes sobre cada activo o sensor, renderizando texto legible, código de dispositivo y una pastilla con el color institucional correspondiente a su estado:
   * `DISPONIBLE`: Verde Esmeralda (`#10B981`)
   * `PRESTADO`: Naranja Vibrante (`#F97316`)
   * `MOVIDO`: Púrpura (`#8B5CF6`)
   * `REASIGNADO`: Azul UCuenca (`#0284C7`)
   * `EN_MANTENIMIENTO`: Amarillo Ámbar (`#EAB308`)
   * `DE_BAJA`: Rojo Alerta (`#EF4444`)
4. **Filtro de Pisos (*Storey Isolation*):** Planos de corte volumétrico y filtrado de visibilidad que aíslan el piso seleccionado (Planta Baja, Nivel 1, Nivel 2, Cubierta) para inspección interior sin interferencia de techos o muros superiores.
5. **Comandos de Actuación Directa en 3D:** Tarjetas interactivas sobre la escena que permiten encender o apagar las luces físicas del aula real con un solo clic y silenciar la alarma acústica.

---

### 5.6 Módulo 6: Trazabilidad Ciberfísica mediante Códigos QR
Implementado en `QrCodeModal.jsx`, `QrScannerModal.jsx`, `RoomBatchQrModal.jsx` y `SemanticInventory.jsx`.

El sistema cierra la brecha entre el mundo digital y físico mediante un esquema de códigos QR de alta densidad:
1. **Generación Unitaria de QR:** Cada bien registrado en la base de datos BLIR posee un código QR único que codifica la URL de auditoría con su GUID ciberfísico:
   $$\text{URL} = \text{https://gemelo.ucuenca.edu.ec/asset/}\langle\text{element\_guid}\rangle$$
2. **Generación por Lote para Aulas (`RoomBatchQrModal`):** Permite al administrador seleccionar un aula (ej: *Aula 101 - Arquitectura*) y generar una hoja imprimible con los códigos QR de todos los pupitres, mesas y proyectores de dicho recinto, listos para su fijación física con etiquetas adhesivas.
3. **Escaneo Ciberfísico Móvil (`QrScannerModal`):** El personal de mantenimiento o inventario escanea la etiqueta física con la cámara de su teléfono o tableta. La aplicación web decodifica el GUID, consulta la API, abre la ficha técnica del activo y ejecuta una animación de cámara orbital en el visor 3D (*Camera Fly-To*), enfocando y resaltando el elemento exacto dentro del edificio universitario.

---

### 5.7 Módulo 7: Pipeline Canónico de Ingesta Unificada de Sensores
Implementado en `prototipo/backend/unified_ingestion.py` y `prototipo/frontend/src/components/admin/DeviceDiscoveryWizard.jsx`.

Centraliza y normaliza la entrada de cualquier sensor IoT sin acoplamiento a magnitudes específicas:
* **Canales Integrados:** MQTT Paho, HTTP REST Push (`/api/telemetry/ingest`), HTTP Polling, ThingsBoard API, simuladores físicos e **importación histórica por lotes** (`POST /api/telemetry/import-batch/{sensor_code}` y `POST /api/telemetry/import-file/{sensor_code}` para archivos `.csv`/`.json` multi-día capturados fuera de línea, con panel en `DataLakehouseView.jsx`).
* **Normalización Multi-Métrica:** Extrae dinámicamente cualquier número de variables numéricas (`int`, `float`) y estados discretos (`bool`), persistiéndolos de forma eficiente en `telemetry_records` con filtro anti-saturación de 1 Hz (y deduplicación idempotente por `(metric_key, timestamp)` + regeneración automática de cubos `15m`/`1h` y Lakehouse Parquet en cargas históricas por lote).
* **Evaluación en Caliente:** Ejecuta el motor de reglas IF-THEN de borde en memoria y difunde el estado optimista a los clientes 3D conectados mediante WebSockets en menos de 50 ms.

---

### 5.8 Módulo 8: Motor Analítico Dual SOTA: Mantenimiento Preventivo y Forecasting Predictivo con Machine Learning
Implementado en `prototipo/backend/analytics_engine.py`, `prototipo/backend/weather_service.py` y en el componente frontend `prototipo/frontend/src/components/Analitica.jsx` (`WidgetPredictiveForecast`).

#### 1. Persistencia Híbrida de Series de Tiempo (Lakehouse Plata Parquet + Delta OLTP):
* **Resolución de la Inconsistencia de Escala Temporal ($\Delta t$):** Para eliminar el error conceptual de entrenar con ticks crudos de 2 segundos y proyectar a pasos de 1 hora, el motor implementa remuestreo regular en cubos temporales discretos (`15min` para control operacional y `1h` para horizontes $>6\text{h}$).
* **Hidratación Híbrida (`LAKEHOUSE_SILVER+HOT_SQL`):** `sync_and_get_resampled_series` sincroniza incrementalmente las lecturas calientes en `telemetry_aggregates` y las fusiona con el histórico columnar curado en Capa Plata Apache Parquet (`silver/sensor_code=.../aggregates_{cadence}.parquet`, ventana de hasta 180 días), priorizando el cubo caliente SQL (`keep="last"`) y preservando los cubos históricos en Parquet por *upsert*.

#### 2. Vector de Características Físicas y Bioclimáticas ($X$):
Alineado con el estado del arte en edificación inteligente (ASHRAE Guideline 14) y el Framework de la Facultad de Arquitectura:
$$X = \Big[ \underbrace{y_{t-1}, y_{t-2}}_{\text{Inercia por segmento}}, \ \underbrace{y_{t-1\text{h}}}_{\text{Retardo 1h}}, \ \underbrace{\mu_{3\text{h}}, \sigma_{3\text{h}}, \Delta y}_{\text{Estadísticas móviles y velocidad}}, \ \underbrace{\sin/\cos(2\pi h/24)}_{\text{Circadiano ($\ge 6$h)}}, \ \underbrace{I_{\text{clases}}}_{\text{Horario UCuenca}}, \ \underbrace{T_{\text{ext}}, G_{\text{solar}}, RH_{\text{ext}}, \Delta T}_{\text{Open-Meteo UTC interpolado}} \Big]$$

#### 3. Modelado Predictivo Multi-Dominio (`XGBoost` & `RidgeCV`):
* **Gradient Boosted Trees (`XGBoost`, $N \ge 64$):** `n_estimators=70`, `max_depth=3`, `learning_rate=0.05`, `min_child_weight=4`, `reg_alpha=0.2`, `reg_lambda=2.5`, validado con `TimeSeriesSplit`.
* **Fallback Adaptativo (`RidgeCV`, $6 \le N < 64$):** `Pipeline(StandardScaler, RidgeCV)` con validación secuencial *walk-forward* (*out-of-fold*) y selección automática de $\alpha \in \{0.5, 2.0, 5.0, 15.0, 40.0\}$.
* **Cold-Start Acotado ($N < 6$):** Línea base estacional anclada a $t_0$ sujeta a cotas físicas por dominio (`THERMAL_COMFORT`, `ENERGY_SOLAR`, `OCCUPANCY_IAQ`, `GENERIC_MEP`).

#### 4. Bandas de Incertidumbre Conformal al 95%:
Calculadas mediante **Conformal Prediction** (Angelopoulos & Bates, 2023) usando el cuantil empírico $q_{0.95}$ de los residuos absolutos fuera de muestra propagado con amortiguamiento AR(1) ($\rho = 0.75$):
$$\text{IC}_{95\%}(t+h) = \hat{y}(t+h) \pm q_{0.95} \cdot \sqrt{\sum_{k=0}^{h-1} \rho^{2k}}$$

#### 5. Detección de Anomalías Contextuales por Residuos del Modelo (`RESIDUAL_ANOMALY`):
* Compara la lectura actual contra la predicción del artefacto `.joblib` activo:
  $$Z_{\text{residual}} = \frac{|y(t) - \hat{y}(t)|}{\sigma_{\text{res}}} \ge z_{\text{umbral}} \quad \Longrightarrow \quad \text{Alerta Contextual}$$
* Se complementa con **Rolling Z-Score (`OUTLIER_SPIKE`)**, **Deriva OLS (`TREND_DRIFT`)** y **Mantenimiento Basado en Condición (`WEAR_ACCUMULATED`)**.

#### 6. MLOps en Ciclo Cerrado, Concept Drift y Scheduler Asíncrono:
* Persistencia de artefactos `.joblib` (`MODEL_SCHEMA_VERSION = "1.6"`) con registro *Champion/Challenger* (`ACTIVE`/`ARCHIVED`) en `ml_models_registry`, trazabilidad de origen (`data_source`, `retrain_reason`) y linaje en `PREDICTIVE` API.
* **Triple disparador automático de reentrenamiento:** (1) expiración TTL rutinaria de **24 h** (`86,400 s`, ciclo diurno completo para evitar *thrashing*), (2) crecimiento de muestras $> 15\%$ (`DATA_GROWTH_15PCT`) y (3) **Concept Drift supervisado** (`CONCEPT_DRIFT`, $\text{RMSE}_{\text{vivo}} > 1.6 \times \text{RMSE}_{\text{CV}}$ sobre $\ge 4$ evaluaciones *ground-truth* posteriores al entrenamiento).
* **Worker Autónomo de Doble Velocidad (`mlops_background_loop`):** Sincroniza Bronce/Plata en Apache Parquet y audita `ml_forecast_evaluations` / *Concept Drift* cada **60 min** (`3,600 s`), disparando reentrenamientos no bloqueantes vía `asyncio.to_thread` solo cuando corresponde (`/api/analytics/mlops-status`, `/api/analytics/mlops/run-cycle`).


---

## 6. Validación Empírica y Benchmarking Técnico

Para certificar la solidez académica y técnica de la plataforma, el sistema fue evaluado bajo las metodologías de **Benchmarking Técnico** y **Validación Empírica en Ingeniería de Software (según Piattini et al.)**.

### 6.1 Resultados de Benchmarking (IFC Nativo vs. Fragments `.frag`)

Pruebas ejecutadas en entorno controlado (Intel Core i7-13700H, 32 GB RAM, GPU NVIDIA RTX 4060, Google Chrome v128, resolución 1920x1080, modelo de la Facultad de Arquitectura con 102.2 MB IFC, promediado en $N = 10$ iteraciones):

| Métrica de Rendimiento | Método Tradicional (Parseo IFC Crudo) | Propuesta Gemelo Digital (Fragments `.frag`) | Mejora Cuantitativa |
| :--- | :---: | :---: | :---: |
| **Tamaño de Carga en Red** | 102.20 MB | **18.40 MB** | **- 82.0%** (Compresión binaria) |
| **Tiempo de Inicio (TTI)** | 24.8 segundos | **3.2 segundos** | **- 87.1%** (Arranque ultra-rápido) |
| **Consumo de Memoria RAM** | 1,420 MB | **380 MB** | **- 73.2%** (Optimización de memoria) |
| **Tasa de Cuadros (FPS)** | 18 - 25 FPS (con tirones) | **55 - 60 FPS** (fluidez constante) | **+ 152.0%** en fluidez gráfica |
| **Llamadas de Dibujado (Draw Calls)**| ~4,200 individuales | **~310 instanciadas** | **- 92.6%** reducción de sobrecarga GPU |
| **Latencia Telemetría (MQTT $\to$ 3D)** | N/A (Estático) | **42 ms promedio** | Sincronización en tiempo real |

### 6.2 Protocolo de Casos de Prueba Funcionales (Gherkin CP-01 a CP-08)

1. **CP-01: Control de Acceso (Provisión de Esquema):** La tabla `users` y los roles (`ADMIN`, `VIEWER`) están definidos en esquema SQLAlchemy para integración SSO/JWT en producción; en la fase actual de prototipo de laboratorio, la API opera abierta en red controlada.
2. **CP-02: Conversión Automatizada de Modelos:** Carga exitosa de archivo `.ifc`, ejecución del transpilador Node.js y disponibilidad del archivo `.frag` resultante en `/models`.
3. **CP-03: Enlace Dinámico (*Live Binding*):** Asociación correcta en base de datos de un sensor físico con el `GlobalId` de un aula 3D.
4. **CP-04: Ingesta y Difusión MQTT / WebSocket:** Transmisión continua de telemetría desde el nodo físico hacia el cliente web con latencia inferior a 100 ms.
5. **CP-05: Motor de Reglas y Control Bidireccional:** Simulación de aula vacía con luminaria encendida; verificación de disparo de alarma acústica física y apagado automático en menos de 1 segundo.
6. **CP-06: Generación y Exportación de QR:** Creación de etiquetas individuales y planchas por lote para impresión sin distorsión de códigos.
7. **CP-07: Escaneo Ciberfísico y Navegación Orbital:** Lectura de código QR mediante cámara y traslación suave de la cámara 3D hacia el objeto identificado.
8. **CP-08: Gestión de Movimientos y "Viaje en el Tiempo":** Desplazamiento manual en 3D de un activo, confirmación de su estado en `asset_history` y reversión fidedigna a su posición de origen mediante `/revert`.

---

## 7. Instrucciones de Despliegue y Ejecución

### 7.1 Requisitos Previos del Sistema
* **Python:** Versión 3.10 o superior (recomendado 3.12).
* **Node.js:** Versión 18.0 o superior (con npm).
* **Broker MQTT:** Acceso a Internet para `broker.hivemq.com` o instalación local de Eclipse Mosquitto.
* **Hardware Opcional:** Raspberry Pi 5 con Raspberry Pi OS (Bookworm), cámara USB y sensores/actuadores conectados a los pines GPIO especificados en la sección 5.1.

### 7.2 Pasos de Puesta en Marcha

#### Paso 1: Inicialización del Backend (Middleware y Base de Datos)
```bash
# Navegar a la carpeta del backend
cd prototipo/backend

# Crear y activar entorno virtual
python -m venv venv
# En Windows:
.\venv\Scripts\activate
# En Linux/Mac:
source venv/bin/activate

# Instalar dependencias
pip install -r requirements.txt

# Ejecutar el servidor FastAPI
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
*El backend generará automáticamente la base de datos `bim_iot.db` con todas sus tablas al iniciar.*

#### Paso 2: Inicialización del Frontend (Aplicación Web 3D)
```bash
# Abrir una nueva terminal y navegar al frontend
cd prototipo/frontend

# Instalar módulos de Node.js
npm install

# Compilar e iniciar el servidor de desarrollo Vite
npm run dev
```
*La aplicación web estará disponible de inmediato en `http://localhost:5173`.*

#### Paso 3: Ejecución del Nodo IoT (Físico o Simulado)
* **Opción A (Simulador de Desarrollo en PC):**
  ```bash
  python simulador_nodo_iot.py
  ```
* **Opción B (Nodo Real en Raspberry Pi 5):**
  ```bash
  python gemelo_digital_raspberry.py
  ```

---

## 8. Conclusiones y Trabajo Futuro

### 8.1 Conclusiones Técnicas
* La adopción de la metodología **Spec-Driven Development (SDD)** garantizó una perfecta interoperabilidad entre los contratos de mensajería IoT, la persistencia en base de datos y la representación 3D en el visor web.
* El reemplazo del parseo IFC monolítico por el motor de **Fragmentos (`.frag`)** eliminó el cuello de botella tradicional de los gemelos digitales web, logrando una tasa de compresión del **82%** y permitiendo una navegación fluida a **60 FPS**.
* La integración bidireccional mediante **MQTT y códigos QR** transformó el modelo BIM de un repositorio pasivo a una plataforma viva capaz de supervisar activos ciberfísicos, detectar despilfarro energético y comandar actuadores de campo en tiempo real.

### 8.2 Líneas de Trabajo Futuro
1. **Integración con Redes LoRaWAN:** Despliegue de concentradores gateway de largo alcance para cubrir la totalidad de los campus universitarios de la Universidad de Cuenca sin depender de cobertura Wi-Fi.
2. **Modelos Predictivos con Machine Learning:** Incorporación de algoritmos de pronóstico de demanda energética y confort adaptativo empleando redes neuronales LSTM entrenadas sobre la tabla `telemetry_records`.
3. **Validación Formal de Usabilidad:** Aplicación estandarizada del cuestionario SUS (*System Usability Scale*) y el modelo TAM (*Technology Acceptance Model*) con el personal de mantenimiento y decanato de la Facultad de Arquitectura.

