# Documentación Técnica Completa del Sistema
## Gemelo Digital Predictivo Open-BIM + IoT — Facultad de Arquitectura y Urbanismo, Universidad de Cuenca

> **Código fuente:** `https://github.com/XavierPenaA/bim-gemelo-digital` (rama `main`)  
> **Edificio de referencia:** Facultad de Arquitectura y Urbanismo, Universidad de Cuenca (Cuenca, Ecuador, `UTC-5`)  
> **Equipo de desarrollo e investigación:** Xavier Peña · Pedro Garrido · Priscila Cedillo, Ph.D.  
> **Manuscrito asociado:** `paper_gemelo_digital_ucuenca_IEEE_LATAM.pdf` (8 páginas, 35 referencias, 5 tablas, 5 figuras)

---

## 1. Descripción General y Alcance Técnico

El **Gemelo Digital Predictivo Open-BIM + IoT** es una plataforma web local e integrable que enlaza modelos tridimensionales estandarizados bajo **ISO 16739-1:2024 (IFC)** con telemetría ambiental y energética en tiempo real, gestión física de activos mediante códigos QR (**BLIR-QR**), persistencia políglota (**OLTP + Data Lakehouse Medallón en Apache Parquet**) y pronóstico adaptativo de series de tiempo con cuantificación de incertidumbre (**Conformal Prediction**).

### Capacidades técnicas implementadas
1. **Motor Open-BIM WebGL de alto rendimiento:** conversión asíncrona `.ifc → .frag` mediante `@thatopen/fragments` (`FlatBuffers` + `zlib` + instanciado de geometrías `InstancedMesh`), preservando jerarquía espacial (`Project → Site → Building → Storey → IfcSpace`) e identificadores `GlobalId`.
2. **Trazabilidad ciberfísica BLIR-QR (*Building-Level Inventory Repository*):** catálogo de activos anclados al `GlobalId` IFC, generación/escaneo de códigos QR individuales y por lote de aula, préstamos temporales, reasignaciones definitivas y bitácora de auditoría con reversión exacta (*time-travel*).
3. **Ingesta canónica dual:** unificación de telemetría en tiempo real (**MQTT QoS 1** / **REST**) y cargas históricas por lotes (**CSV / JSON**) con separación de magnitudes escalares frente a estados booleanos, inferencia automática de unidades físicas y deduplicación idempotente.
4. **Persistencia políglota OLTP + Data Lakehouse Medallón:** separación entre base relacional transaccional (**SQLite WAL** en modo local o **PostgreSQL 16** en Docker) y almacén columnar **Apache Parquet (Snappy)** en tres capas (**Bronce**, **Plata** y **Oro**).
5. **Analítica predictiva adaptativa y MLOps de doble cadencia:** remuestreo uniforme (`15 min` / `1 h`), interpolación lineal sub-horaria de clima externo (Open-Meteo UTC), segmentación en tramos continuos, selector automático según disponibilidad (**Línea base** `< 6`, **RidgeCV** `6–63`, **XGBoost** `≥ 64`), bandas conformales al `95%` nominal y auditoría horaria de deriva conceptual (*Concept Drift*).
6. **Adquisición de borde y privacidad:** nodo físico **Raspberry Pi 5** con sensor **DHT11**, actuadores GPIO, conteo local de ocupación mediante **YOLOv8n** (sin grabar ni transmitir imágenes), respaldo duradero `JSONL`, integración con **5 inversores solares Growatt** vía `HTTPS` y publicación `MQTT`.

### Distribución de aportes técnicos
| Integrante | Afiliación | Rol y módulos técnicos |
| :--- | :--- | :--- |
| **Xavier Peña** | Facultad de Ingeniería, Universidad de Cuenca | Arquitectura en 4 capas (DSR + SDD), 5 ADRs, backend FastAPI/SQLAlchemy, normalizador canónico, Lakehouse Parquet Medallón, motor ML/Conformal/MLOps, frontend React 19 + That Open Engine (`.frag`) + BLIR-QR, benchmarks multi-IFC y redacción del artículo IEEE LATAM. |
| **Pedro Garrido** | Facultad de Ingeniería, Universidad de Cuenca | Diseño, ensamblaje y operación del nodo físico **Raspberry Pi 5**: lectura `DHT11` (`GPIO 4`), control de `3 LEDs`, `3 pulsadores` y alarma (`GPIO 18`) con `gpiozero`, conteo local `YOLOv8n`, cliente `paho-mqtt`, respaldo `JSONL` y ejecución de la campaña real de campo. |
| **Priscila Cedillo, Ph.D.** | Departamento de Ciencias de la Computación, Universidad de Cuenca | Dirección metodológica, revisión de estructura científica, estilo académico IEEE, coherencia de estándares ISO/IEEE y auditoría de calidad del manuscrito. |

---

## 2. Arquitectura en Cuatro Capas y Protocolos

![Figura 1: Arquitectura de referencia en cuatro capas](docs/figuras/fig1_metodologia_arquitectura.png)

### Matriz de estándares, protocolos y formatos por capa
| Capa / enlace | Estándar / protocolo | Librería / herramienta | Función técnica |
| :--- | :--- | :--- | :--- |
| **Modelo BIM base** | `ISO 16739-1:2024` (`IFC2X3`/`IFC4`) | `web-ifc` / `ifcopenshell` | Geometría 3D, jerarquía `IfcSpace` e identidad `GlobalId`. |
| **Serialización 3D web** | `FlatBuffers` + `zlib` | `@thatopen/fragments` v3.4.8 | Compilación asíncrona a binario `.frag` con `InstancedMesh`. |
| **Adquisición de borde** | `GPIO` / `USB Video` | `adafruit_dht`, `gpiozero`, `ultralytics` | Lectura `DHT11` (`GPIO 4`), actuadores (`GPIO 18`), conteo `YOLOv8n`. |
| **Borde ↔ bróker** | `MQTT` (`QoS 1`) + `JSON` | `paho-mqtt`, `EMQX 5.8.0` | Telemetría *uplink* (`60 s`) y comandos *downlink* de actuación. |
| **Respaldo en borde** | `JSONL` (`UTF-8`) | Python stdlib (`json`) | Persistencia local duradera ante desconexión de red. |
| **Energía y clima** | `HTTPS` + `REST/JSON` | `growattServer`, `httpx` | Inversores Growatt (`300 s`) y Open-Meteo UTC (`ISO 8601`). |
| **Tiempo real web** | `WebSocket` + `ISO 8601 UTC` | FastAPI WS + `socket.js` | Difusión instantánea de lecturas, estados y alarmas al navegador. |
| **API de aplicación** | `HTTP/REST` + `OpenAPI` | FastAPI + Pydantic v2 | Contratos tipados entre React 19 y el servidor Python. |
| **Persistencia OLTP** | `SQL` (`WAL` / ACID) | SQLite 3 / PostgreSQL 16 + SQLAlchemy | Catálogo, activos BLIR, reglas, telemetría reciente y registros ML. |
| **Histórico analítico** | Apache Parquet (`Snappy`) | PyArrow + Pandas | Capas **Bronce** (crudos), **Plata** (`15m`/`1h`) y **Oro** (*feature store*). |
| **Diseño arquitectónico** | `IEEE Std 1016-2009` | Markdown SDD + ADRs | Documentación de vistas, entidades, contratos y decisiones. |

### Las 5 Decisiones Arquitectónicas de Diseño (ADR-1 a ADR-5)
| ID | Decisión | Alternativa descartada | Justificación técnica | Compromiso asumido |
| :--- | :--- | :--- | :--- | :--- |
| **ADR-1** | Compilación asíncrona `.ifc → .frag` (`FlatBuffers + zlib`, `InstancedMesh`) | Parseo STEP en navegador o exportación `glTF` sin semántica | Reduce hasta **96.4%** el tamaño en red y evita agotar memoria RAM en cliente manteniendo `GlobalId`. | Requiere paso previo de conversión por cada modelo IFC cargado. |
| **ADR-2** | Normalizador canónico dual JSON/OpenAPI con inferencia de unidades | Grafos RDF/SPARQL completos (Brick/SAREF4BLDG) desde el arranque | Baja curva de adopción, menor latencia y unificación inmediata de MQTT/REST/CSV/JSON. | Carece de inferencia ontológica nativa sobre relaciones semánticas complejas. |
| **ADR-3** | Persistencia políglota (`OLTP` + Lakehouse Parquet Medallón) | Base relacional única o plataforma nube propietaria | Desacopla escritura transaccional de consultas vectoriales históricas (**-97.3%** en disco). | Introduce sincronización incremental periódica entre almacenes. |
| **ADR-4** | Caché ML `24 h` + auditoría horaria `60 min` (*Concept Drift*) | Reentrenar en cada solicitud HTTP (*model thrashing*) | Mantiene respuestas en **`147–179 ms`** y solo reentrena si los datos crecen `>15%` o `RMSE > 1.6×`. | La detección ante derivas abruptas opera en ventanas de `60 min`. |
| **ADR-5** | Contratos SDD (`IEEE Std 1016-2009`/OpenAPI) + trazabilidad `BLIR-QR` | Inventario manual desconectado del modelo 3D | Vincula físicamente aulas y bienes al `GlobalId` con bitácora reversible de traslados. | Exige etiquetado QR físico inicial en el edificio y disciplina de escaneo. |

---

## 3. Estructura Completa del Repositorio

```text
bim-gemelo-digital/
├── docker-compose.yml                         # Orquestación local (PostgreSQL 16, EMQX 5.8, API, frontend)
├── README.md                                  # Guía de entrada rápida al repositorio
├── DOCUMENTACION_ENTREGA_FINAL_PROYECTO.md    # Documentación técnica completa (fuente)
├── DOCUMENTACION_ENTREGA_FINAL_PROYECTO.pdf   # Documentación técnica completa (PDF)
├── DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md  # Especificación SDD detallada (IEEE Std 1016-2009)
├── MANUAL_SISTEMA_COMPLETO_BIM_IOT.md         # Manual operativo de subsistemas
├── BOSQUEJO_Y_ARTEFACTOS_PAPER.md             # Trazabilidad de artefactos científicos
├── paper_gemelo_digital_ucuenca_IEEE_LATAM.tex/.pdf  # Artículo oficial IEEE LATAM (8 pp., 35 refs)
├── docs/
│   ├── INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md
│   └── figuras/
│       ├── generate_paper_figures.py          # Generador reproducible (PDF vectorial + PNG 300 DPI)
│       ├── fig1_metodologia_arquitectura.*    # Arquitectura en 4 capas
│       ├── fig2_pipeline_ml_conformal.*       # Pipeline ML adaptativo y MLOps
│       ├── fig3_pronostico_conformal_comparativa.* # Ground-truth real + ganancia +6 h
│       ├── fig4_compresion_bim_lakehouse.*    # Portabilidad + huella 7d + latencias
│       ├── fig5_capturas_plataforma_real.*    # 4 capturas reales de la interfaz web
│       └── capturas/cap1..cap4_*.png          # Capturas fuente
└── prototipo/
    ├── backend/                               # 14 módulos Python (~7,223 líneas)
    │   ├── main.py                            # 2,228 líneas · 65 endpoints REST + WS + scheduler
    │   ├── analytics_engine.py                # 1,757 líneas · ML adaptativo, Conformal, Drift, MLOps
    │   ├── unified_ingestion.py               #   860 líneas · Normalizador canónico dual e idempotencia
    │   ├── parse_ifc_helper.py                #   471 líneas · Extractor espacial IfcSpace + GlobalId
    │   ├── data_lake_manager.py               #   421 líneas · Lakehouse Medallón Parquet (Snappy)
    │   ├── schemas.py                         #   415 líneas · Esquemas tipados Pydantic v2
    │   ├── mqtt_client.py                     #   284 líneas · Cliente MQTT EMQX (uplink/downlink)
    │   ├── db_models.py                       #   272 líneas · 13 modelos ORM SQLAlchemy
    │   ├── thingsboard_client.py              #   231 líneas · Integración opcional ThingsBoard REST
    │   ├── weather_service.py                 #   208 líneas · Open-Meteo UTC + interpolación lineal
    │   ├── database.py                        #    77 líneas · Motor SQLite WAL / PostgreSQL 16
    │   ├── simulator.py                       #    57 líneas · Generador de pruebas offline
    │   ├── test_spaces.py                     #   108 líneas · Utilidad de verificación espacial IFC
    │   ├── reset_db.py                        #    43 líneas · Reinicio controlado de esquema
    │   ├── models/                            # Binarios .frag compilados y muestras IFC
    │   └── tests/test_system_verification.py  # Suite determinista E2E (5 grupos funcionales)
    └── frontend/src/                          # React 19 + Vite + Tailwind + That Open Engine
        ├── App.jsx / App.css / index.css / main.jsx
        ├── components/                        # 20 vistas principales (visor 3D, BI, Lakehouse, BLIR-QR)
        │   └── admin/                         # 3 módulos (AdminPortal, DiscoveryWizard, RulesView)
        ├── services/                          # api.js, ifcService.js, socket.js, telemetryStore.js
        ├── shims/BufferGeometryUtils.js
        └── utils/commandHelper.js
```

---

## 4. Arquitectura del Backend (`prototipo/backend/`)

### 4.1 Módulos principales
| Módulo | Líneas | Responsabilidad técnica |
| :--- | :---: | :--- |
| `main.py` | `2,228` | Servidor FastAPI, enrutamiento de **65 endpoints**, gestión de conexiones **WebSocket** (`/ws/telemetry`), carga asíncrona `.ifc → .frag`, motor de reglas IF-THEN y ciclo automático MLOps (`24 h` / `60 min`). |
| `analytics_engine.py` | `1,757` | Backfill de agregados (`15 min` / `1 h`), ingeniería de características causales (retardos `y_{t-1}`, `y_{t-2}`, medias móviles `3 h`, armónicos diurnos/semanales), selector adaptativo (`Base` / `RidgeCV` / `XGBoost`), calibración **Conformal Prediction** (`95%` nominal), detección de anomalías residuales y auditoría de *Concept Drift*. |
| `unified_ingestion.py` | `860` | Normalización de cargas heterogéneas (MQTT/REST/CSV/JSON), separación automática de escalares vs. booleanos, inferencia de unidades físicas y deduplicación idempotente por clave compuesta `(sensor_code, metric_key, timestamp)`. |
| `parse_ifc_helper.py` | `471` | Extracción de niveles (`IfcBuildingStorey`), espacios (`IfcSpace`, generando espacios representativos cuando un IFC carece de ellos), filtrado de **23 clases inventariables BLIR** y verificación de `GlobalId`. |
| `data_lake_manager.py` | `421` | Exportación incremental por *watermark* (`id > last_exported_id`) a **Bronce** (`sensor_code=.../year=.../month=.../part.parquet`), *upsert* remuestreado en **Plata** (`15 min` / `1 h`) y *feature store* en **Oro**, con auditoría real de compresión `Snappy` desde *row-groups* Parquet. |
| `mqtt_client.py` | `284` | Suscripción a tópicos de telemetría (`QoS 1`), publicación de comandos *downlink* (`setLight1/2/3`, `resetAlarm`, `setServo`) y pruebas de diagnóstico/sniffing desde el portal de administración. |
| `weather_service.py` | `208` | Consulta meteorológica externa (**Open-Meteo**, Cuenca `UTC-5 → UTC`), caché local e interpolación lineal sub-horaria (`w = min/60`) entre `t⌊h⌋` y `t⌊h⌋+1`. |
| `database.py` & `db_models.py` | `349` | Configuración dual **SQLite WAL** (claves foráneas activas, índices compuestos) o **PostgreSQL 16** vía `DATABASE_URL`, y definición de las **13 tablas ORM**. |

### 4.2 Esquema relacional completo (13 tablas en `db_models.py`)
| Tabla | Modelo SQLAlchemy | Función en el sistema |
| :--- | :--- | :--- |
| `users` | `User` | Cuentas y perfiles de acceso administrativo. |
| `models` | `Model` | Registro de modelos BIM (`.ifc` fuente, binario `.frag`, metadatos de compilación). |
| `sensors` | `Sensor` | Catálogo de dispositivos IoT/actuadores, protocolo, endpoint, tópicos MQTT, `selected_keys` y `metric_profile`. |
| `model_sensor_links` | `ModelSensorLink` | Vínculos espaciales entre sensores y elementos/recintos del modelo BIM. |
| `bim_assets` | `BimAsset` | Inventario **BLIR-QR**: activos vinculados a `GlobalId`, estado (`Disponible` / `En préstamo` / `Reasignado`), coordenadas 3D y ubicación de origen/actual. |
| `asset_history` | `AssetHistory` | Bitácora auditable y reversible (*time-travel*) de préstamos, traslados y reversiones. |
| `telemetry_records` | `TelemetryRecord` | Serie histórica operacional `(sensor_code, metric_key, value, unit, timestamp)`. |
| `telemetry_aggregates` | `TelemetryAggregate` | Cubos/intervalos regulares (`15 min` / `1 h`) sincronizados con la capa **Plata** Parquet. |
| `rule_automations` | `RuleAutomation` | Reglas IF-THEN reactivas/preventivas con comandos MQTT *downlink*. |
| `telemetry_forecasts` | `TelemetryForecast` | Pronósticos persistidos (`predicted`, `ci_lower`, `ci_upper`, horizonte y modelo). |
| `preventive_anomalies` | `PreventiveAnomaly` | Alertas preventivas generadas por desviación residual o umbral físico. |
| `ml_models_registry` | `MLModelRegistry` | Registro MLOps de artefactos `.joblib`, hiperparámetros, versión de esquema y métricas `TimeSeriesSplit`. |
| `ml_forecast_evaluations` | `MLForecastEvaluation` | Auditoría histórica de predicciones frente al valor real observado (*ground-truth*) para detección de deriva. |

### 4.3 Catálogo completo de endpoints FastAPI (`65` rutas en `main.py`)
| Dominio | Método | Ruta | Propósito |
| :--- | :---: | :--- | :--- |
| **Sistema / red** | `GET` | `/` | Estado base del servicio API. |
| | `GET` | `/api/system/network-info` | Información de red local para escaneo QR móvil. |
| | `GET` | `/api/devices` | Lista consolidada de dispositivos y estado actual. |
| **Ingesta y telemetría** | `POST` | `/api/telemetry/ingest` | Ingesta canónica genérica. |
| | `POST` | `/api/telemetry/ingest/{sensor_code}` | Ingesta en vivo para un sensor específico. |
| | `POST` | `/api/telemetry/import-batch/{sensor_code}` | Importación idempotente por lotes JSON. |
| | `POST` | `/api/telemetry/import-file/{sensor_code}` | Importación de archivos CSV/JSON históricos. |
| | `GET` | `/api/telemetry/latest` | Última lectura válida por sensor y métrica. |
| | `WS` | `/ws/telemetry` | Canal WebSocket de eventos en tiempo real. |
| **Comandos ciberfísicos** | `POST` | `/api/devices/{device_id}/command` | Envío de comando *downlink* MQTT por ID de dispositivo. |
| | `POST` | `/api/sensors/{device_id}/command` | Envío de comando *downlink* MQTT por sensor. |
| **Clima, ML y MLOps** | `GET` | `/api/weather/forecast` | Pronóstico meteorológico Open-Meteo normalizado en UTC. |
| | `POST` | `/api/analytics/forecast` | Generación/caché de pronóstico conformal adaptativo. |
| | `GET` | `/api/analytics/preventive-anomalies` | Lista de anomalías residuales activas. |
| | `POST` | `/api/analytics/check-anomalies/{sensor_code}` | Evaluación bajo demanda de anomalías. |
| | `GET` | `/api/analytics/models` | Registro de modelos ML entrenados. |
| | `GET` | `/api/analytics/evaluations` | Historial de auditorías contra *ground-truth*. |
| | `POST` | `/api/analytics/models/retrain` | Reentrenamiento forzado controlado. |
| | `POST` | `/api/analytics/aggregates/backfill` | Regeneración de agregados regulares `15m`/`1h`. |
| | `GET` | `/api/analytics/mlops-status` | Estado del planificador MLOps (`24 h` / `60 min`). |
| | `POST` | `/api/analytics/mlops/run-cycle` | Ejecución manual de ciclo completo MLOps + *drift*. |
| | `GET` | `/api/analytics/sensors` | Sensores disponibles para consultas analíticas. |
| | `GET` | `/api/analytics/history/{sensor_code}` | Serie histórica de un sensor (hidratación híbrida). |
| | `POST` | `/api/analytics/bi-query` | Consulta analítica multi-métrica para tablero BI. |
| | `DELETE` | `/api/analytics/history/purge-orphans` | Limpieza de series huérfanas. |
| **Data Lakehouse** | `GET` | `/api/datalake/summary` | Métricas de capas Bronce/Plata/Oro y compresión real. |
| | `POST` | `/api/datalake/sync` | Sincronización incremental SQL → Parquet Medallón. |
| **Open-BIM / IFC** | `GET` | `/api/ifc/models` | Modelos BIM registrados y estado `.frag`. |
| | `GET` | `/api/ifc/spaces` | Jerarquía espacial (`IfcBuildingStorey` / `IfcSpace`). |
| | `GET` | `/api/ifc/elements` | Elementos inventariables filtrados por clase/espacio. |
| | `POST` | `/api/ifc/import-space-assets` | Alta masiva de activos BLIR desde un recinto IFC. |
| **Inventario BLIR-QR** | `GET` | `/api/assets` | Listado filtrable de activos inventariados. |
| | `GET` | `/api/assets/{identifier}` | Búsqueda por ID interno o `GlobalId` (usado al escanear QR). |
| | `POST` | `/api/assets` | Registro de nuevo activo vinculado a `GlobalId`. |
| | `PUT` | `/api/assets/{asset_id}` | Edición de metadatos de activo. |
| | `POST` | `/api/assets/{asset_id}/return` | Devolución a ubicación de origen. |
| | `POST` | `/api/assets/{asset_id}/reassign` | Préstamo temporal o reasignación definitiva. |
| | `GET` | `/api/assets/{asset_id}/history` | Bitácora cronológica del activo. |
| | `POST` | `/api/assets/{asset_id}/revert/{history_id}` | Reversión exacta (*time-travel*) a un evento previo. |
| | `DELETE` | `/api/assets/{asset_id}` | Eliminación de activo. |
| **Reglas IF-THEN** | `GET` / `POST` | `/api/rules` | Listado y creación de reglas de automatización. |
| | `PUT` / `DELETE` | `/api/rules/{rule_id}` | Edición y eliminación de regla. |
| | `PATCH` | `/api/rules/{rule_id}/toggle` | Activación/desactivación inmediata. |
| **Administración** | `GET` / `POST` | `/api/admin/models` · `/upload` | Gestión y carga de nuevos modelos `.ifc`. |
| | `POST` / `DELETE` | `/api/admin/models/{model_id}/reconvert` · `` | Recompilación `.frag` o eliminación de modelo. |
| | `GET`/`POST`/`PUT` | `/api/admin/sensors` · `/{sensor_id}` | CRUD completo de sensores/actuadores. |
| | `PATCH` / `DELETE` | `/api/admin/sensors/{sensor_id}/status` · `/{sensor_id}` · `/all` | Cambio de estado y depuración de sensores. |
| | `GET`/`POST`/`DELETE` | `/api/admin/bindings` · `/{binding_id}` | Vínculos modelo BIM ↔ sensor IoT. |
| | `POST` | `/api/sensors/batch` | Alta masiva de sensores. |
| **Integraciones** | `POST` | `/api/integrations/thingsboard/{login,devices,keys,latest}` | Conector REST opcional con ThingsBoard. |
| | `POST` | `/api/integrations/mqtt/{test,sniff}` | Prueba de conexión y escucha en vivo de tópicos MQTT. |

---

## 5. Arquitectura del Frontend (`prototipo/frontend/src/`)

Construido con **React 19**, **Vite**, **Tailwind CSS** y **That Open Engine** (`@thatopen/components`, `@thatopen/components-front`, `three`), consume la API REST documentada y escucha `/ws/telemetry`.

| Módulo / componente | Tamaño aprox. | Función en la interfaz web |
| :--- | :---: | :--- |
| `BimViewerFrag.jsx` / `BimViewer.jsx` | `75.7 KB` / `13.4 KB` | Visor WebGL 3D de binarios `.frag`, navegación orbital/vuelo, rayos X, *wireframe*, corte por piso, selección por `GlobalId` y gizmo BLIR. |
| `Analitica.jsx` | `113.3 KB` | Tablero predictivo conformal (`+6 h`, `+12 h`, `+24 h`), métricas `MAE`/`R²`/`sMAPE`, estado de caché `.joblib`, variables influyentes y alertas residuales. |
| `DataLakehouseView.jsx` | `48.2 KB` | Consola de gobernanza **Bronce / Plata / Oro**, métricas de compresión real, botón de sincronización incremental y control del planificador MLOps (`24 h` / `60 min`). |
| `HistoricosBI.jsx` | `37.1 KB` | Consultas analíticas multi-métrica personalizables y exportación CSV. |
| `SemanticInventory.jsx` & `AssetManagement.jsx` | `59.1 KB` / `19.8 KB` | Inventario **BLIR-QR**, filtros por estado/recinto, préstamos, reasignaciones, bitácora y reversión a origen. |
| `QrCodeModal.jsx` / `QrScannerModal.jsx` / `RoomBatchQrModal.jsx` | `15–24 KB` c/u | Generación individual y por lote de etiquetas QR imprimibles y escaneo mediante cámara (`html5-qrcode`). |
| `PropertyPanel.jsx` / `SpatialTree.jsx` / `LayerManager.jsx` | `54.1 / 14.0 / 4.5 KB` | Inspección de propiedades IFC, árbol espacial jerárquico y visibilidad de capas. |
| `AdminPortal.jsx` / `DeviceDiscoveryWizard.jsx` / `RulesView.jsx` | `126.6 / 31.9 / 71.1 KB` | Carga de modelos IFC, asistente de descubrimiento MQTT/ThingsBoard y editor visual de reglas IF-THEN. |
| `CommandPalette.jsx` (`Ctrl+K`), `Header.jsx`, `ToolBar3D.jsx`, `AlarmsTable.jsx` | `4–13 KB` c/u | Navegación rápida por teclado, controles 3D, barra superior e historial de alarmas. |
| `services/` (`api.js`, `ifcService.js`, `socket.js`, `telemetryStore.js`) | `27.4 KB` total | Cliente REST centralizado, carga de artefactos IFC/FRAG, cliente WebSocket con reconexión y almacén reactivo de telemetría. |

### Capturas reales de la aplicación en operación (campaña de 7 días)
![Figura 2: Capturas reales de los cuatro módulos de la plataforma web](docs/figuras/fig5_capturas_plataforma_real.png)

---

## 6. Nodo de Borde Físico (Raspberry Pi 5) e Inversores Solares

Implementado en el script de adquisición de campo (`gemelo_thingsboard_v7_1.py`), ejecuta recolección continua desacoplada de la conectividad externa:

- **Hardware del aula instrumentada:**
  - **Raspberry Pi 5** (procesamiento local Linux).
  - **Sensor ambiental DHT11** en `GPIO 4` (`board.D4`), leído mediante `adafruit_dht` (`use_pulseio=False`). Precisión nominal de fábrica: `±2 °C` y `±5 %HR`.
  - **Actuadores e indicadores físicos** vía `gpiozero`: `3 LEDs` de estado (`light_1/2/3`), `3 pulsadores físicos` y `1 LED de alarma` (`GPIO 18`).
  - **Cámara USB (`640×480`)** con **OpenCV + Ultralytics YOLOv8n** ejecutándose **100% en el borde**. No graba video ni transmite imágenes ni rasgos faciales: únicamente emite el conteo entero de ocupantes (`personas`).
- **Cadencias y comunicación:**
  - **Bucle de aula:** captura y empaquetado **cada `60 s`** en `JSON` con marca temporal `UTC` (`ISO 8601`).
  - **Respaldo duradero:** escritura inmediata en disco en formato **`JSONL`** (`datos_semana_v7/muestras_*.jsonl`), garantizando cero pérdida de datos ante desconexiones.
  - **Mensajería MQTT:** publicación `paho-mqtt` (`QoS 1`) hacia un bróker MQTT configurable (**EMQX 5.8.0** en el despliegue local con Docker) en tópico de telemetría (`uplink`) y suscripción a tópico de comandos (`downlink`) para actuación física.
  - **Sistema fotovoltaico Growatt:** consulta `HTTPS` mediante `growattServer` **cada `300 s`** (`5 min`) sobre **5 inversores reales** del edificio (`4` con potencia activa reportada en vivo: `EKDUCG9070`, `FPH2B110D9`, `THG2BDT05K`, `YDDQD4B08K`, más `ZMG3BMD00C` con energía acumulada).
  - **Contexto meteorológico externo:** **Open-Meteo** (`DOI: 10.5281/zenodo.7970649`) normalizado a `UTC` con interpolación lineal sub-horaria.

---

## 7. Motor Predictivo Adaptativo, Conformal Prediction y MLOps

![Figura 3: Flujo del módulo predictivo adaptativo, calibración conformal y MLOps](docs/figuras/fig2_pipeline_ml_conformal.png)

### Etapas técnicas del pipeline (`analytics_engine.py`)
1. **Remuestreo uniforme e interpolación externa:** fusión híbrida de capa **Plata** Parquet + registros recientes SQL en intervalos regulares de `15 min` o `1 h`. Variables horarias externas se interpolan linealmente entre `t⌊h⌋` y `t⌊h⌋+1` con peso `w = min/60`.
2. **Segmentación temporal continua:** los retardos `yₜ₋₁`, `yₜ₋₂` y medias móviles de `3 h` se calculan únicamente dentro de tramos continuos (`Δt_obs ≤ 2.5 × Δt`), impidiendo propagar diferencias a través de cortes prolongados. Los armónicos diurnos requieren `≥ 6` horas distintas y los semanales `≥ 7` días distintos.
3. **Selector adaptativo según disponibilidad (`N` intervalos):**
   - `N < 6`: línea base estacional anclada (arranque en frío sin fallos).
   - `6 ≤ N ≤ 63`: regresión lineal regularizada **`RidgeCV`** con estandarización `StandardScaler`.
   - `N ≥ 64`: árboles potenciados **`XGBoost`** (`TimeSeriesSplit` cronológico) con variables de retardo, media móvil, clima y calendario.
4. **Calibración Conformal de muestra finita (`α = 0.05`, nominal `95%`):**
   - Se calculan residuos absolutos fuera de muestra `|rᵢ| = |yᵢ − ŷᵢ|` sobre `n_cal` observaciones cronológicas.
   - Cuantil ajustado: `p_cal = min(1, ⌈(n_cal + 1)(1 − α)⌉ / n_cal)` y `q̂₁₋ₐ = Quantile({|rᵢ|}, p_cal)`.
5. **Lazo MLOps de doble cadencia:**
   - **Caché `.joblib` (`TTL 24 h`):** evita reentrenamientos innecesarios en cada consulta HTTP.
   - **Auditoría horaria (`60 min`):** sincroniza Lakehouse, evalúa predicciones pasadas contra *ground-truth* y fuerza reentrenamiento anticipado solo si los datos crecen **`> 15%`** o si ocurre ***Concept Drift*** (`RMSE_vivo > 1.6 × RMSE_val`).

---

## 8. Resultados Experimentales Verificados

### 8.1 Portabilidad Open-BIM (5 modelos `IFC2X3` / `IFC4`)
| Modelo IFC (procedencia) | Esquema / disciplina | IFC (MB) | `.frag` (MB) | Reducción | Conv. / parseo (s) | Pisos / espacios | Elementos | `GlobalId` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| UCuenca Fac. Arq. (propio) | `IFC2X3` / arquitectura | `102.21` | `3.67` | **`-96.4%`** | `15.03 / 3.79` | `5 / 5*` | `2,784` | `100%` |
| Revit ARC Building (público) | `IFC4` / arquitectura | `13.01` | `1.92` | `-85.3%` | `2.87 / 0.31` | `6 / 6*` | `115` | `100%` |
| Duplex Apartment (público) | `IFC2X3` / arquitectura | `2.27` | `0.24` | `-89.6%` | `1.20 / 0.06` | `4 / 21 IfcSpace` | `101` | `100%` |
| Sample House (público) | `IFC4` / arquitectura | `2.17` | `0.19` | `-91.2%` | `1.14 / 0.07` | `2 / 4 IfcSpace` | `10` | `100%` |
| Duplex Electrical (público) | `IFC2X3` / instal. MEP | `1.53` | `0.17` | `-88.7%` | `1.02 / 0.04` | `3 / 1 IfcSpace` | `100` | `100%` |
| **Total / rango** | **2 esquemas / 2 discip.** | **`1.53–102.21`** | **`0.17–3.67`** | **`-85.3% a -96.4%`** | **`1.02–15.03 s`** | **`26 IfcSpace + 11* (37)`** | **`3,110`** | **`3,110 / 3,110`** |

- Desglose interno del `.frag` de UCuenca (`@thatopen/fragments` v3.4.8): `102.21 MB` ASCII STEP → `12.464 MB` `FlatBuffers` sin comprimir → **`3.667 MB`** comprimido con `zlib`. Conserva `12,042` representaciones instanciadas en `52,452` muestras, `17,467 GlobalId` totales y `33,574 localId`. Deserialización cliente (`20` repeticiones): mediana **`30.80 ms`** (`p95: 33.59 ms`).

### 8.2 Campaña real de campo de 7 días (`2026-12-11` → `2026-12-18`)
- **Capturas únicas (`1 min`):** **`9,986`** (`166.84 h / 6.95 días`).
- **Registros cargados en `bim_iot.db` limpia:** **`78,351` filas totales** (`38,407` escalares + `39,944` booleanos de actuadores).
- **Intervalos contiguos de `15 min`:** **`669`** (0 huecos vacíos).
- **Disponibilidad:** `temperature` `99.99%` (`18.9–24.9 °C`), `humidity` `99.99%` (`48–60 %HR`), `occupancy` `100.00%` (`0–6 pers.`), `total_power_w` `84.63%` (`0–61.65 kW`, `572/669` intervalos).
- **Conmutaciones reales de actuadores:** `led_1` (`6`), `led_2` (`2`), `led_3` (`4`), `alarm_status` (`22`) — **`34` transiciones**.

#### Evaluación predictiva fuera de muestra (Días 1–4 entreno `384` / Día 5 calibración `96` / Días 6–7 prueba `189`)
![Figura 4: Pronóstico +1 h con ground-truth real y reducción de MAE a +6 h](docs/figuras/fig3_pronostico_conformal_comparativa.png)

| Variable | Horizonte | Persistencia MAE/RMSE | `RidgeCV` MAE/RMSE | `XGBoost` MAE/RMSE | `PICP / MPIW` (mejor MAE) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Temperatura (`°C`) | `+15 min` | `0.049 / 0.078` | **`0.046 / 0.070`** | `0.051 / 0.074` | `93.1% / 0.23` |
| Temperatura (`°C`) | `+1 h` | `0.130 / 0.196` | `0.125 / 0.171` | **`0.107 / 0.172`** | `91.9% / 0.58` |
| Temperatura (`°C`) | `+6 h` | `0.462 / 0.564` | `0.352 / 0.387` | **`0.124 / 0.170`** | `91.5% / 0.60` |
| Humedad (`%HR`) | `+15 min` | **`0.217 / 0.431`** | `0.244 / 0.426` | `0.352 / 0.616` | `95.2% / 2.01` |
| Humedad (`%HR`) | `+1 h` | **`0.543 / 0.937`** | `0.669 / 0.906` | `0.753 / 1.060` | `94.1% / 3.62` |
| Humedad (`%HR`) | `+6 h` | `1.408 / 1.639` | `1.292 / 1.478` | **`0.889 / 1.167`** | `66.7%* / 2.09` |
| Ocupación (`pers.`) | `+15 min` | **`0.102 / 0.354`** | `0.162 / 0.361` | `0.118 / 0.342` | `97.3% / 1.19` |
| Ocupación (`pers.`) | `+1 h` | `0.292 / 0.884` | `0.370 / 0.734` | **`0.192 / 0.484`** | `93.0% / 1.04` |
| Ocupación (`pers.`) | `+6 h` | `0.581 / 1.337` | `0.676 / 0.860` | **`0.334 / 0.648`** | `91.5% / 0.99` |
| Solar (`kW`) | `+15 min` | `2.066 / 4.207` | **`1.894 / 3.836`** | `2.072 / 4.216` | `96.7% / 15.14` |
| Solar (`kW`) | `+1 h` | `4.119 / 7.638` | `2.396 / 4.752` | **`2.258 / 5.013`** | `98.9% / 24.18` |
| Solar (`kW`) | `+6 h` | `12.099 / 18.734` | **`1.269 / 3.015`** | `1.803 / 4.778` | `94.1% / 8.45` |

*\*Subcobertura en humedad `+6 h` causada por cambio brusco de régimen térmico en la madrugada del día 18.*

### 8.3 Almacenamiento y latencias computacionales (`Intel Core i5-12450H, 15.7 GB RAM, Windows 11`)
![Figura 5: Portabilidad multi-IFC, huella real de 7 días y latencias ML](docs/figuras/fig4_compresion_bim_lakehouse.png)

| Métrica | Escenario / muestra | Resultado mediano | Percentil 95 (`p95`) |
| :--- | :--- | :---: | :---: |
| SQLite indexado (referencia OLTP) | `38,407` filas escalares reales | `4.562 MB` | — |
| Apache Parquet **Bronce** (`Snappy`) | `38,407` filas escalares reales | **`0.124 MB` (`-97.3%`)** | — |
| Apache Parquet **Plata** (`15 min`) | `669` intervalos contiguos | `0.015 MB` | — |
| `XGBoost` entrenamiento + CV (frío) | `n = 15` (`669` intervalos reales) | `330.8 ms` | `1,075.5 ms` |
| `XGBoost` inferencia en caché (`.joblib`) | `n = 100` (`669` intervalos reales) | **`147.4 ms`** | `185.4 ms` |
| `RidgeCV` entrenamiento *walk-forward* | `n = 15` | `249.7 ms` | `268.9 ms` |
| `RidgeCV` inferencia en caché (`.joblib`) | `n = 100` | **`179.3 ms`** | `231.5 ms` |
| Ciclo completo mantenimiento MLOps | Sincronización + evaluación de `4` pares | `0.76 s` | — |
| Deserialización binaria `.frag` UCuenca | `n = 20` (`3.667 MB` zlib) | **`30.80 ms`** | `33.59 ms` |

---

## 9. Guía de Despliegue, Operación y Verificación

### Despliegue local para desarrollo
```powershell
# Terminal 1 — Backend FastAPI (http://127.0.0.1:8000 · Swagger: /docs)
cd prototipo\backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend React 19 / Vite (http://127.0.0.1:5173/)
cd prototipo\frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

### Despliegue contenerizado (`docker-compose.yml`)
Servicios levantados: `PostgreSQL 16`, `EMQX 5.8.0` (bróker MQTT privado puerto `1883` + dashboard web), `Backend FastAPI` y `Frontend web`.
```bash
docker compose up --build -d
```

### Suite de verificación determinista (`prototipo/backend/tests/test_system_verification.py`)
```powershell
python prototipo\backend\tests\test_system_verification.py
```
Cubre **5 grupos de prueba**:
1. **Persistencia relacional:** PRAGMAs `WAL` y `foreign_keys`, índices compuestos y construcción de motor PostgreSQL.
2. **Servicio meteorológico:** normalización UTC, caché y exactitud de interpolación lineal sub-horaria.
3. **Ingesta y Lakehouse:** normalizador canónico, exportación incremental Bronce/Plata, hidratación híbrida, *Concept Drift* y anomalías residuales.
4. **Contratos REST FastAPI:** validación de esquemas OpenAPI y enmascaramiento de credenciales.
5. **Carga semanal end-to-end:** importación CSV idempotente (`672` intervalos, `1,344` filas, `0` duplicados), escalado automático a `XGBoost` y bandas conformales nominales del `95%`.

### Regeneración de figuras y compilación del artículo IEEE LATAM
```powershell
python docs\figuras\generate_paper_figures.py
pdflatex -interaction=nonstopmode paper_gemelo_digital_ucuenca_IEEE_LATAM.tex
pdflatex -interaction=nonstopmode paper_gemelo_digital_ucuenca_IEEE_LATAM.tex
```

### Política de seguridad y `.gitignore`
El repositorio excluye explícitamente secretos, archivos privados y binarios pesados: `gemelosinenv/` (`.env`, `.ap_private_key`, `.ap_identity_key`, pesos `yolov8n.pt`, `.jsonl` crudos), `*.7z`, `*.zip`, archivos `.ifc` mayores al límite de GitHub (conservando `.frag` compilados y muestras `sample_*.ifc`), bases SQLite en ejecución (`*.db`, `*.bak`), particiones `data_lake/`, artefactos `*.joblib` y archivos intermedios de LaTeX (`*.aux`, `*.log`, `*.out`).

---

## 10. Resumen del Manuscrito Científico (`IEEE Latin America Transactions`)

- **Archivos:** `paper_gemelo_digital_ucuenca_IEEE_LATAM.tex` y `paper_gemelo_digital_ucuenca_IEEE_LATAM.pdf`.
- **Formato oficial:** `\documentclass[journal]{IEEEtran}`, `Title`/`Abstract`/`Index Terms`/`References`/`Biographies` en inglés, cuerpo técnico en español (**8 páginas**, dentro del rango `6–9 pp.` de IEEE LATAM, **0 errores**, **0 warnings**).
- **Estructura completa:**
  - *Abstract* (reloj de arena, frases ≤ 3 líneas, métricas reales de 7 días).
  - **I. Introducción** (contexto amplio → BIM/GD → dificultades → brecha → contribución con DSR, SDD, `ISO 16739-1:2024`, `ISO 19650-1:2018` e `IEEE Std 1016-2009`).
  - **II. Marco Conceptual y Trabajos Relacionados** (`II-A` Conceptos Fundamentales + `II-B` Trabajos Relacionados + **Tabla I** comparativa).
  - **III. Metodología Constructiva y Decisiones de Diseño** (**Tabla II**, **Fig. 1**, `ADR-1` a `ADR-5`, `III-B` módulo predictivo/conformal + **Fig. 2**).
  - **IV. Caso de Estudio y Evaluación Experimental** (`IV-A` Construcción web, **Tabla III** de estándares/protocolos y comunicación Raspberry Pi 5 + **Fig. 3**; `IV-B` Protocolo y portabilidad multi-IFC + **Tabla IV**; `IV-C` Campaña real de 7 días + **Tabla V** + **Fig. 4**; `IV-D` Almacenamiento, latencia y reproducibilidad + **Fig. 5**).
  - **V. Discusión y Amenazas a la Validez** (constructo, interna, externa y operacional según Runeson y Höst).
  - **VI. Conclusiones** y **Declaración de Uso de IA Generativa**.
  - **Referencias (`[1]–[35]`):** estrictamente verificadas y en orden monótono (`29` acceso abierto/PDF gratuito + `2` PDFs completos en la carpeta local de SLR + `4` normas oficiales ISO/IEEE).
