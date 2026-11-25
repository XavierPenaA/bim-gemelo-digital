# Informe de Declaración de Uso de IA Generativa y Trazabilidad Mediante *Spec-Driven Development* (SDD)

**Proyecto:** Plataforma Abierta de Gemelo Digital Open-BIM + IoT (`UCUENCA-BIM-IOT-DT-2026`)  
**Institución:** Universidad de Cuenca — Facultad de Ingeniería / Facultad de Arquitectura y Urbanismo  
**Autores:** Xavier Peña, Raúl Ortiz-Gaona, Priscila Cedillo  
**Documento de Referencia:** [DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md](../DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md) (`IEEE Std 1016-2009`)

---

## 1. Propósito del Informe y Marco Editorial

Las revistas científicas indexadas (**IEEE**, **Elsevier**, **MDPI**) y los comités de ética (**COPE**) exigen transparencia explícita sobre el uso de herramientas de Inteligencia Artificial (IA) generativa en la investigación y en el desarrollo de software experimental.

Este informe documenta dos aspectos clave para defensa ante revisores y comités académicos:
1. **Cómo se gobernó el desarrollo mediante *Spec-Driven Development (SDD)* en lugar de *vibe coding*:** cada módulo implementado deriva de especificaciones formales, contratos de datos (`Pydantic` / `SQLAlchemy`), restricciones físicas y pruebas automatizadas deterministas ([test_system_verification.py](../prototipo/backend/tests/test_system_verification.py)).
2. **Protocolo de *Prompting* Técnico Estructurado (SDD-01 a SDD-07):** catálogo reproducible de las instrucciones técnicas orientadas por arquitectura, ecuaciones y criterios de aceptación que permiten reconstruir y auditar cada subsistema hasta la versión `v1.6.0`.

---

## 2. Textos Oficiales de Declaración de Uso de IA (Listos para Incluir)

### 2.1 Versión en Español (Congresos IEEE LatAm / Memoria Técnica / Tesis)
> **Declaración de Uso de Inteligencia Artificial Generativa:** Durante el desarrollo del prototipo de software y la preparación editorial de este manuscrito, los autores emplearon herramientas de asistencia basadas en modelos de lenguaje como soporte de codificación bajo una metodología de *Spec-Driven Development* (SDD) anclada en contratos formales de datos (`IEEE Std 1016-2009`), refactorización guiada por pruebas y revisión bibliográfica. Todas las decisiones arquitectónicas, la formulación matemática del motor predictivo conformal, la verificación experimental sobre la base de datos operacional y la redacción científica final fueron concebidas, auditadas, probadas y validadas íntegramente por los autores humanos, quienes asumen plena responsabilidad por la exactitud técnica y científica del trabajo.

### 2.2 Versión en Inglés (Revistas Elsevier / IEEE / MDPI — *Declaration of Generative AI*)
> **Declaration of Generative AI and AI-assisted Technologies in the Writing and Software Development Process:** During the implementation of the software prototype and preparation of this work, the authors used generative AI coding assistants strictly under a *Spec-Driven Development* (SDD) workflow governed by explicit data contracts, software design specifications (`IEEE Std 1016-2009`), and automated verification suites. All system architecture decisions, mathematical formulations for domain-aware conformal forecasting, experimental validation on the operational dataset, and scientific claims were designed, reviewed, executed, and verified by the human authors, who take full responsibility for the content of the publication.

---

## 3. Contraste Metodológico: *Spec-Driven Development* (SDD) vs. *Vibe Coding*

El *vibe coding* consiste en solicitar código de forma abierta sin contratos previos ni validación determinista, generando deuda técnica, esquemas inconsistentes, duplicación de lógica y sesgos silenciosos en modelos analíticos. En contraste, este proyecto aplicó **SDD acoplado a DSR (*Design Science Research*)**:

```mermaid
flowchart LR
    SDD["1. Especificación Formal<br/>(DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md)"] --> CTR["2. Contratos Rígidos<br/>(db_models.py + schemas.py + OpenAPI)"]
    CTR --> PRM["3. Prompt Técnico Acotado<br/>(Rol + Restricciones + Criterio de Aceptación)"]
    PRM --> IMP["4. Implementación Incremental<br/>(FastAPI / Parquet / ML / React)"]
    IMP --> VER["5. Verificación Determinista<br/>(test_system_verification.py + vite build + pdflatex)"]
    VER -->|"Desviación o falla"| PRM
    VER -->|"Aprobado"| DOC["6. Trazabilidad y Commit Git<br/>(Versionado Semántico en GitHub)"]
```

| Dimensión de Ingeniería | *Vibe Coding* (Evitado) | Metodología SDD Aplicada en el Proyecto |
|---|---|---|
| **Origen del requerimiento** | Solicitudes ad-hoc ambiguas sin arquitectura previa. | Especificación formal en [DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md](../DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md) y marco de Ortiz-Gaona & Cedillo (2025). |
| **Contratos de datos** | Payloads JSON cambiantes; métricas mezcladas con metadatos. | Esquemas estrictos en [schemas.py](../prototipo/backend/schemas.py) y separación canónica en [unified_ingestion.py](../prototipo/backend/unified_ingestion.py). |
| **Persistencia y rendimiento** | Base única monolítica SQLite bloqueada bajo concurrencia. | SQLite modo `WAL` + `PostgreSQL 16` + Data Lakehouse Medallón en Parquet Snappy ([data_lake_manager.py](../prototipo/backend/data_lake_manager.py)). |
| **Rigor matemático en ML** | Entrenamiento ingenuo con saltos temporales y clima estático (*train-serve skew*). | Interpolación lineal UTC en Open-Meteo, retardos por segmentos contiguos, selector $\mathcal{M}(N)$, amortiguamiento inercial y *Conformal Prediction* 95%. |
| **Visualización y UX** | Gráficos con escalas arbitrarias y mezcla de unidades (`°C` + `ppm`). | Inferencia de unidad por variable (`metrics_detail`), ejes redondeados y consultas BI separadas por `(sensor_code, metric_key)`. |
| **Verificación** | "Parece que compila" sin pruebas de regresión. | Suite automatizada [test_system_verification.py](../prototipo/backend/tests/test_system_verification.py), `vite build` y compilación `pdflatex`. |

---

## 4. Catálogo de Prompts Técnicos Estructurados (Protocolo SDD-01 a SDD-07)

Cada bloque documenta la estructura técnica exacta de especificación $\rightarrow$ restricción $\rightarrow$ verificación utilizada para dirigir la implementación asistida sin perder control ingenieril.

### Protocolo SDD-01 · Saneamiento de Persistencia Políglota y Contratos OLTP
* **Artefactos SDD:** `database.py`, `db_models.py`, `schemas.py`
* **Prompt Técnico de Especificación:**
  > *"Audita `database.py`, `db_models.py` y `schemas.py` conforme al esquema relacional del SDD. Refactoriza `create_configured_engine()` para soportar tanto SQLite operacional (`journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=10000`) como `PostgreSQL 16` sin argumentos incompatibles (`check_same_thread`). Agrega índices compuestos en `(sensor_code, metric_key, timestamp)` y restricciones `UNIQUE` en `telemetry_aggregates` y `telemetry_forecasts`. Elimina bloques Pydantic duplicados en `schemas.py`, enmascara credenciales en `SensorResponse` y añade verificación determinista de `PRAGMA` y dialecto PostgreSQL en `tests/test_system_verification.py`."*
* **Verificación Exigida:** `PRAGMA journal_mode == 'wal'`, `PRAGMA foreign_keys == 1`, índices presentes y `password is None` en `/api/admin/sensors`.

### Protocolo SDD-02 · Pipeline Asíncrono Open-BIM (`.ifc` $\rightarrow$ `.frag`) y Trazabilidad QR BLIR
* **Artefactos SDD:** `main.py`, `BimViewerFrag.jsx`, `AssetManagement.jsx`, `RoomBatchQrModal.jsx`, `QrScannerModal.jsx`
* **Prompt Técnico de Especificación:**
  > *"Evita bloqueos del event loop de FastAPI durante la transpilación de modelos IFC (`ISO 16739-1`) superiores a 100 MB a buffers binarios `.frag` mediante `@thatopen/fragments`, ejecutando el subproceso Node en `await asyncio.to_thread(...)`. Preserva la trazabilidad bidireccional `GlobalId` entre `bim_assets`, `asset_history` (*Time-Travel*) y las rutas `?asset=<GUID>` sin exponer contraseñas almacenadas al actualizar sensores mediante `PUT`."*
* **Verificación Exigida:** Reducción `102.2 MB -> 18.4 MB (-82.0%)` en `.frag` y renderizado instanciado WebGL sin congelar el backend.

### Protocolo SDD-03 · Ingesta Canónica Multi-Métrica e Inferencia Individual de Unidades
* **Artefactos SDD:** `unified_ingestion.py`, `main.py` (`get_analytics_sensors`, `get_analytics_history`)
* **Prompt Técnico de Especificación:**
  > *"En `unified_ingestion.py`, separa estrictamente magnitudes numéricas continuas, estados booleanos (`*_status`, `main_state`, `servo_open`) y metadatos descartables; corrige el emparejamiento erróneo cuando `topic_or_path` es `None` en REST Push; y evita persistir claves `value` redundantes. En `/api/analytics/sensors` y `/api/analytics/history/{sensor_code}`, prioriza métricas continuas sobre banderas booleanas, añade `metrics_detail` con conteo y unidad física inferida por variable (evitando heredar `°C` del nodo padre para `humidity`, `co2`, `lux` o `occupancy`), e incorpora remuestreo opcional (`1m`, `5m`, `15m`, `1h`)."*
* **Verificación Exigida:** Prueba aislada verifica `stored_metrics_count == 2` (`temperature`, `humidity`) excluyendo metadatos, y `GET /api/analytics/history/DHT11-AULA?metric_key=humidity` retorna `unit == "%"`.

### Protocolo SDD-04 · Data Lakehouse Medallón Incremental e Hidratación Híbrida Parquet Plata
* **Artefactos SDD:** `data_lake_manager.py`, `analytics_engine.py`, `DataLakehouseView.jsx`
* **Prompt Técnico de Especificación:**
  > *"Implementa en `data_lake_manager.py` exportación incremental por marca de agua (`id > last_exported_id` persistido en `_metadata.json`) hacia Capa Bronce Apache Parquet con compresión Snappy particionada por `sensor_code={id}/year={YYYY}/month={MM}/part.parquet`. Asegura upsert idempotente en Capa Plata (`15min`/`1h`) conservando cubos antiguos tras podas OLTP, conecta `load_from_lake('SILVER', ...)` en `sync_and_get_resampled_series` para hidratar el entrenamiento de manera híbrida (`LAKEHOUSE_SILVER+HOT_SQL`) y mide la compresión columnar real sobre row groups."*
* **Verificación Exigida:** Segunda ejecución consecutiva exporta `0` registros antiguos (idempotencia); tras podar `telemetry_records`/`telemetry_aggregates`, el entrenamiento sigue alcanzando `XGBOOST_WEATHER_AWARE_SOTA` gracias a la fusión con Capa Plata Parquet.

### Protocolo SDD-05 · Motor Predictivo Anti-Oscilación, Clima Interpolado y Conformal IC 95%
* **Artefactos SDD:** `weather_service.py`, `analytics_engine.py`
* **Prompt Técnico de Especificación:**
  > *"Elimina el train-serve skew consultando Open-Meteo en UTC con `past_days=14&forecast_days=3` e interpola linealmente minuto a minuto entre `t_floor` y `t_next` para suprimir escalones horarios en pasos de 15 min. En `analytics_engine.py` (schema `v1.5`), restringe los retardos (`lag_1`, `lag_2`, `rolling_3h`) a segmentos temporalmente contiguos sin cruzar huecos multi-día, condiciona armónicos diarios a $\ge 6$ horas distintas y semanales a $\ge 7$ días distintos, y parametriza el selector adaptativo: Cold-Start anclado a $t_0$ ($N<6$), `StandardScaler+RidgeCV` walk-forward ($6 \le N < 64$) y `XGBRegressor` regularizado con `TimeSeriesSplit` ($N \ge 64$). Aplica filtro inercial de primer orden en rollout multi-paso y propaga el cuantil conformal $q_{0.95}$ con factor AR(1) ($\rho=0.75$)."*
* **Verificación Exigida:** Interpolación `:30` acotada entre `:00` y `+1:00`, ausencia de ciclos límite en `DHT11-AULA::temperature` y activación de `XGBOOST_WEATHER_AWARE_SOTA` con 72 cubos sintéticos.

### Protocolo SDD-06 · Ciclo Cerrado MLOps (*Concept Drift*), Auditoría *Ground-Truth* y BI Multivariable
* **Artefactos SDD:** `analytics_engine.py` (`_detect_concept_drift`, `run_mlops_maintenance_cycle`, `evaluate_past_forecasts_against_truth`), `main.py` (`mlops_background_loop`, `/api/analytics/mlops-status`), `Analitica.jsx`, `DataLakehouseView.jsx`, `CommandPalette.jsx`
* **Prompt Técnico de Especificación:**
  > *"Implementa evaluación continua contra verdad-terreno en `ml_forecast_evaluations` y detección supervisada de Concept Drift (`live_rmse > 1.6 * baseline_rmse` con >=4 evaluaciones post-entrenamiento) para anticipar el reentrenamiento antes del TTL rutinario de 24 h (86,400 s). Añade un worker autónomo de doble velocidad (`mlops_background_loop` cada 60 min vía `asyncio.to_thread`) que sincronice Parquet, audite verdad-terreno y reentrene solo por TTL, >15% datos o deriva, exponiendo `/api/analytics/mlops-status`. Separa `POST /api/analytics/bi-query` por `(sensor_code, metric_key)` y muestra el linaje Lakehouse Silver+SQL y motivo de reentrenamiento en UI."*
* **Verificación Exigida:** Detección verificada de `RESIDUAL_ANOMALY` ante `+38 °C`, reentrenamiento automático `CONCEPT_DRIFT` antes del TTL en la suite, `run_mlops_maintenance_cycle` con `status == "success"` y `vite build` sin errores.

### Protocolo SDD-07 · Contenerización Reproducible, Seguridad TLS y Alineación Científica del Paper
* **Artefactos SDD:** `docker-compose.yml`, `prototipo/backend/Dockerfile`, `mqtt_client.py`, `paper_gemelo_digital_ucuenca.tex`, `docs/figuras/generate_paper_figures.py`
* **Prompt Técnico de Especificación:**
  > *"Configura `docker-compose.yml` con PostgreSQL 16, broker EMQX 5.8 privado, conversor Node `@thatopen/fragments` en el contenedor backend y validación estricta `ssl.CERT_REQUIRED` por defecto en TLS MQTT. Estructura el artículo científico bajo Design Science Research (Hevner et al., 2004; Peffers et al., 2007) centrado en la metodología abierta de seis fases y el caso de estudio UCuenca, con citas verificadas por DOI y figuras vectoriales reproducibles en paleta azul."*
* **Verificación Exigida:** Compilación limpia a PDF con `pdflatex` (0 errores), suite `test_system_verification.py` en código `0` y control de versiones limpio en GitHub.

---

## 5. Matriz de Autoría y Supervisión Humana (Taxonomía CRediT)

| Rol / Actividad | Responsable | Mecanismo de Auditoría |
|---|---|---|
| **Conceptualización, Marco de 6 Fases y Diseño DSR** | Autores humanos (Xavier Peña, Raúl Ortiz-Gaona, Priscila Cedillo) | Documento base institucional (Feb 2025) y SDD IEEE 1016. |
| **Definición de Contratos, Ecuaciones Conformal y Reglas Físicas** | Autores humanos | Especificación matemática en `GUIA_MOTOR_PREDICTIVO` y `schemas.py`. |
| **Implementación Asistida de Código y Diagramas Vectoriales** | IA Generativa bajo especificación SDD | Inspección línea por línea, diff en Git y QA visual de PNGs. |
| **Validación Experimental, Ejecución de Pruebas y Responsabilidad Final** | Autores humanos | `test_system_verification.py`, `vite build`, `pdflatex` y revisión de amenazas a la validez. |
