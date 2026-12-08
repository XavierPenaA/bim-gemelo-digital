# Bosquejo Maestro de Escritura e Inventario Completo de Artefactos
## Artículo Científico: Metodología Constructiva (SDD) y Aplicación Web de Gemelo Digital Open-BIM + IoT — Universidad de Cuenca

> **Propósito de este documento:** Servir como guía única para redactar, adaptar a revista (IEEE / MDPI *Buildings* / Elsevier *Developments in the Built Environment*) y defender ante revisores tanto el enfoque metodológico (**cómo construir la app con Spec-Driven Development**) como la estrategia empírica (**validación con dataset histórico offline de 1 semana + pruebas deterministas**), reuniendo en un solo índice **todos los artefactos ya construidos y verificados**.

---

## 1. Veredicto Científico: ¿Es válido usar 1 semana de datos históricos (no tiempo real)?

**Sí, es totalmente válido y publicable** siempre que el artículo esté enmarcado correctamente (como ya lo está): un trabajo de **Ingeniería de Software / Arquitectura Constructiva Open-BIM bajo *Design Science Research* (DSR) + *Spec-Driven Development* (SDD)**, y **NO** como un benchmark competitivo de redes neuronales de clima a escala multi-anual.

### ¿Por qué 1 semana (`672` cubos cada `15 min`) funciona perfectamente aquí?
1. **Activa el escalado completo del motor ML implementado:** En `analytics_engine.py`, el umbral para pasar de `RidgeCV` regularizado ($6 \le N < 64$) a `XGBoost` con validación cruzada temporal `TimeSeriesSplit` es $N \ge 64$ cubos. Una semana continua en resolución de 15 minutos aporta **$7 \times 96 = 672$ cubos**, es decir, **10.5 veces** el mínimo requerido para validar todo el árbol de decisión $\mathcal{M}(N)$, los armónicos circadianos ($\ge 6$ horas distintas), la ventana semanal ($\ge 7$ días distintos), la hidratación híbrida Capa Plata Parquet + OLTP y la calibración Conformal al 95%.
2. **Tu app ya procesa datos históricos offline por el mismo pipeline canónico:** Con el nuevo importador histórico por lotes (`POST /api/telemetry/import-file/{sensor_code}` y `POST /api/telemetry/import-batch/{sensor_code}` en `unified_ingestion.py` + panel gráfico en `DataLakehouseView.jsx`), el archivo CSV/JSON de 1 semana atraviesa **exactamente la misma cadena** que un sensor MQTT en vivo (normalización canónica $\rightarrow$ cubos `15min`/`1h` $\rightarrow$ Bronce/Plata Parquet $\rightarrow$ Open-Meteo UTC $\rightarrow$ `XGBoost` + Conformal 95%).
3. **Separación honesta entre dos tipos de evidencia:**
   - **Evidencia A (Telemetría real offline de 1 semana):** Valida almacenamiento Lakehouse Parquet vs. SQLite, hidratación Plata, selección `XGBoost`/`RidgeCV`, RMSE/MAE/R² fuera de muestra y amplitud/cobertura conformal en el edificio real.
   - **Evidencia B (Pruebas controladas de protocolo y estrés):** Valida latencia WebSocket/MQTT en vivo, reglas IF-THEN cinéticas, conversión `.ifc -> .frag`, rendimiento WebGL (FPS) y reversión BLIR-QR mediante la suite determinista `test_system_verification.py` y el simulador de nodos.
4. **Regla de oro ante revisores:** **Nunca afirmes generalización estacional interanual** (invierno vs. verano). Decláralo explícitamente en *Amenazas a la Validez / Trabajo Futuro* como validación longitudinal multi-mes pendiente; de ese modo un revisor no puede acusar sobreventa de resultados.

---

## 2. Inventario Completo de Todos los Artefactos del Proyecto

### 2.1 Ingeniería de Software, SDD y Gobernanza IA
| Artefacto | Ruta en Workspace | Rol en el Paper y Defensa | Estado Verificado |
|---|---|---|---|
| **SDD Completo (IEEE Std 1016-2009)** | `DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md` | Contrato maestro v1.6.1 (ERD, API, módulos, MLOps 24h/60m, ingesta batch CSV/JSON) | Actualizado (`v1.6.1`) |
| **Declaración IA y Prompts SDD** | `docs/INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md` | Sustento de auditoría ética, contraste SDD vs. *Vibe Coding*, protocolos SDD-01 a SDD-07 y taxonomía CRediT | Listo (ES/EN) |
| **Guía Matemática ML y MLOps** | `GUIA_MOTOR_PREDICTIVO_Y_MACHINE_LEARNING.md` | Referencia detallada de $\mathcal{M}(N)$, segmentación contigua, Conformal AR(1) y *Concept Drift* | Sincronizado (`24h/60m`) |
| **Manual Integral del Sistema** | `MANUAL_SISTEMA_COMPLETO_BIM_IOT.md` | Guía operativa de instalación, hardware Raspberry Pi 5 + YOLOv8n, EMQX MQTT y flujo usuario | Disponible |
| **Contratos Tipados Pydantic / OpenAPI** | `prototipo/backend/schemas.py` | Contratos formales entre backend, Lakehouse, ML y React (`PredictiveForecastResponse`, `HistoricalBatchImportResponse`, etc.) | Verificado |
| **Orquestación Contenerizada** | `docker-compose.yml` | Despliegue reproducible multi-servicio (PostgreSQL 16 + EMQX 5.8 + FastAPI + Vite/Node) | Disponible |
| **Suite Automatizada E2E** | `prototipo/backend/tests/test_system_verification.py` | 5 grupos deterministas: WAL/Postgres, Open-Meteo UTC, Lakehouse+Drift, REST API y **CSV 1 semana (672 cubos -> XGBoost)** | **5/5 PASS** |

### 2.2 Código Operativo de la Aplicación Web (Listo para Reproducción)
| Capa | Archivo(s) Clave | Función Demostrable | Estado |
|---|---|---|---|
| **Nodo de Borde Físico (RP5)** | `gemelo_digital_raspberry.py` + `prototipo/simulador_nodo_iot.py` | Raspberry Pi 5 (DHT11 + cámara USB OpenCV/YOLOv8n + GPIO LEDs/servo/buzzer + Growatt HTTPS) sobre EMQX MQTT QoS 1; simuladores Python solo para pruebas cuando la RP5 está apagada | Compilación OK |
| **Backend API + Lifespan** | `prototipo/backend/main.py` | FastAPI + WebSockets `/ws/telemetry` + *scheduler* MLOps cada 60 min + endpoints REST & Importador Batch | Compilación y tests OK |
| **Ingesta Canónica + Batch** | `prototipo/backend/unified_ingestion.py` | Normalización continua/booleana, 1 Hz streaming y carga histórica idempotente CSV/JSON | Verificado E2E (1,344 filas 1W) |
| **Lakehouse Medallón Parquet** | `prototipo/backend/data_lake_manager.py` | Exportación Bronce por *watermark*, *upsert* idempotente en Plata (`15m`/`1h`) e inspección Snappy | Verificado |
| **Motor ML + Drift + Conformal** | `prototipo/backend/analytics_engine.py` | Hidratación híbrida (`LAKEHOUSE_SILVER+HOT_SQL`), `RidgeCV`/`XGBoost`, Conformal IC 95% y *Concept Drift* `1.6x RMSE` | Verificado (`TTL 24h`) |
| **Clima Exógeno UTC** | `prototipo/backend/weather_service.py` | Open-Meteo `past_days=14&forecast_days=3` con interpolación lineal sub-horaria | Verificado |
| **Conversión Open-BIM** | `prototipo/backend/parse_ifc_helper.py` + `prototipo/frontend/convert_to_frag.mjs` | Extracción espacial `IfcSpace` y transpilación *non-blocking* `.ifc -> .frag` (`-82.0%`) | Verificado |
| **Frontend 3D + Lakehouse + BI** | `prototipo/frontend/src/components/` (`BimViewerFrag.jsx`, `Analitica.jsx`, `DataLakehouseView.jsx`, `AssetManagement.jsx`, `SemanticInventory.jsx`) | Visor WebGL, tablero conformal, importador CSV/JSON 1 semana + playground ML, BLIR-QR y `Ctrl+K` | `vite build` + `oxlint` 0 errores |

### 2.3 Figuras Vectoriales y Capturas Reales de la Plataforma
| Figura | Archivos Generados | Contenido y Uso en el Paper |
|---|---|---|
| **Fig. 1** | `docs/figuras/fig1_metodologia_arquitectura.{pdf,png}` | Arquitectura en 4 capas y flujo constructivo de las 6 fases (F1–F6) |
| **Fig. 2** | `docs/figuras/fig2_pipeline_ml_conformal.{pdf,png}` | Pipeline matemático F5–F6 (Hidratación Plata, Clima UTC, $\mathcal{M}(N)$, Conformal 95% y MLOps 24h/60m) |
| **Fig. 3** | `docs/figuras/fig3_pronostico_conformal_comparativa.{pdf,png}` | Estabilización anti-oscilación + banda conformal e importancia de covariables |
| **Fig. 4** | `docs/figuras/fig4_compresion_bim_lakehouse.{pdf,png}` | Benchmarks `.ifc -> .frag`, compresión Parquet vs. SQLite y latencia `.joblib` |
| **Fig. 5** | `docs/figuras/fig5_capturas_plataforma_real.{pdf,png}` | Mosaico 2x2 con **4 capturas reales 1440x900** de la app en navegador (`docs/figuras/capturas/cap1..cap4.png`) |
| **Generador** | `docs/figuras/generate_paper_figures.py` | Script Python reproducible (paleta azul institucional uniforme) |

### 2.4 Manuscritos, Plantillas de Revista y Literatura SOTA (2023–2025)
| Elemento | Ruta en Workspace | Notas |
|---|---|---|
| **Paper IEEE (6 págs. limpio)** | `paper_gemelo_digital_ucuenca.tex` y `paper_gemelo_digital_ucuenca.pdf` | Compila con 0 errores y 0 citas indefinidas; Tabla I actualizada a **2020–2025** |
| **Versión Markdown Espejo** | `Paper_Gemelo_Digital_BIM_IoT_UCuenca.md` | Útil para traducir/adaptar rápido a Word o Overleaf |
| **Plantillas MDPI *Buildings*** | `Revisión sistemática-20260929T162332Z-1-001/Revisión sistemática/Formatos de revistas/Buildings/` | `buildings-template.dot` y `MDPI_template_lyx.zip` |
| **Guía Elsevier *Dev. Built Env.*** | `Revisión sistemática-20260929T162332Z-1-001/Revisión sistemática/Formatos de revistas/Developments in the Built Environment/` | PDF *Guide for authors* |
| **Papers SOTA 2024–2025 locales** | `Revisión sistemática-20260929T162332Z-1-001/Revisión sistemática/Marco teórico/` | AlBalkhy et al. (2024), Parracho et al. (2025), Laohaviraphap & Waroonkun (2024), Seo & Yoon (2025) |

---

## 3. Bosquejo Maestro de Escritura (Sección por Sección)

> Este bosquejo sirve tanto para ampliar el borrador IEEE actual (`6` páginas) como para redactar la versión extensa de revista (`12–18` páginas en MDPI *Buildings* o Elsevier *Developments in the Built Environment*).

### Sección 0 · Título, Resumen (*Abstract*) y Palabras Clave
* **Idea central del título:** Poner en primer plano el **cómo construir** (*constructive methodology / spec-driven web architecture*) un Gemelo Digital Open-BIM, antes que un modelo climático aislado.
* **Fórmula del Abstract (~200–250 palabras):**
  1. *Problema:* Alto costo O&M universitario y brecha práctica entre marcos conceptuales DT y aplicaciones web reproducibles sin licencias propietarias.
  2. *Método:* DSR (Hevner/Peffers) + SDD (`IEEE Std 1016-2009`), concretado en **6 fases** y **5 ADRs** sobre Open-BIM (`.frag`), QR BLIR, ingesta dual (streaming + batch CSV), Lakehouse Medallón Parquet y ML conformal + MLOps `24h/60m`.
  3. *Validación:* Instanciación web completa en la Facultad de Arquitectura (UCuenca) + compresión `.ifc -> .frag` (`-82.0%`), ahorro Parquet (`-95.6%`), latencia (`~105–125 ms`) y replay/validación de dataset de 1 semana.
* **Qué NO afirmar:** No decir *"despliegue continuo de varios años en todo el campus"* ni *"ahorro energético medido en factura eléctrica"*; hablar de *prototipo web operacional y validación piloto controlada*.

### Sección 1 · Introducción (~10–12% del artículo)
* **Párrafo 1 (Contexto):** Peso del O&M en edificaciones universitarias y limitación del BIM estático (`ISO 16739-1:2024`).
* **Párrafo 2 (Problema desde tu RSL):** Hallazgos de tu propia revisión sistemática (65 estudios 2019–2025) reforzados con AlBalkhy et al. (2024) y Parracho et al. (2025): abundan taxonomías conceptuales, faltan guías implementables *on-premise* y hay vacíos de trazabilidad física y Open-BIM en Sudamérica.
* **Párrafo 3 (5 Obstáculos de Ingeniería):** (1) parseo STEP $>100$ MB en cliente, (2) desconexión aula–BIM de bienes, (3) mezcla de magnitudes/booleanos/unidades, (4) inestabilidad ML ante series fragmentadas y clima escalonado, (5) desarrollo *ad-hoc* sin contratos SDD.
* **Párrafo 4 (Contribuciones explícitas — máximo 2 o 3):**
  * **C1:** Metodología constructiva abierta en 6 fases con **5 ADRs** formalizados bajo SDD.
  * **C2:** Artefacto web completo reproducible (Open-BIM WebGL + BLIR-QR + Lakehouse Medallón + Conformal MLOps) con código, contenedores y pruebas E2E abiertas.
  * **C3:** Validación empírica en edificio real universitario (benchmarks geométricos/almacenamiento + serie histórica de 1 semana y verificación automatizada).

### Sección 2 · Estado del Arte (2020–2025) y Brecha Constructiva (~15% del artículo)
* **Bloque 2.1 · Evolución conceptual y normas:** Grieves & Vickers (2017), Tao et al. (2019), Sepasgozar (2021), Deng et al. (2021), más ISO 19650-1 e ISO 23247-1 (explicar qué cubren y por qué no bastan para programar una app web).
* **Bloque 2.2 · Evidencia de revisiones recientes (2024–2025):**
  * **AlBalkhy et al. (2024)** (*Automation in Construction*, 228 estudios): confirma arquitectura de 4 capas y ambigüedad de diseño/mantenimiento.
  * **Parracho et al. (2025)** (*Buildings*): confirma baja adopción de `openBIM/IFC` y subrepresentación latinoamericana.
* **Bloque 2.3 · Comparativa de plataformas/frameworks (2020–2024) + Tabla I:**
  * Contrastar Lu et al. (2020), Hosamo et al. (2023), **OpenTwins** (Robles et al., 2023), **Kang & Mo (2024)**, **Hu & Assaad (2024)**, **Ma, Flanigan & Bergés (2024)** y soluciones Cloud comerciales frente a nuestra propuesta en 6 criterios técnicos verificables.
* **Cierre de sección:** Enunciar exactamente la brecha constructiva que resuelve el resto del paper.

### Sección 3 · Metodología Constructiva SDD, Arquitectura y ADRs (~25–30% — EL CORAZÓN DEL PAPER)
* **Artefactos obligatorios aquí:** `Fig. 1` (4 capas + F1–F6), `Tabla II` (regla constructiva + artefacto verificable por fase), `Fig. 2` (flujo ML Conformal), Ec. (1) selector $\mathcal{M}(N)$ y Ec. (2) propagación conformal AR(1).
* **Subsección 3.1 · Proceso Spec-Driven Development (SDD vs. Vibe Coding):**
  * Explicar brevemente cómo se fijaron contratos Pydantic/OpenAPI (`schemas.py`), SDD (`IEEE Std 1016-2009`) y pruebas deterministas antes/durante el desarrollo asistido por IA (citando `INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md` como material complementario en el repositorio).
* **Subsección 3.2 · Las 6 Fases Constructivas (F1 a F6):**
  * F1: Auditoría IFC e instanciación `.frag`.
  * F2: Trazabilidad física BLIR-QR y reversión *Time-Travel*.
  * F3: Ingesta canónica dual (**streaming MQTT/REST + carga histórica CSV/JSON**) con separación escalar/booleano.
  * F4: Persistencia políglota OLTP (`WAL` / PostgreSQL 16) + Lakehouse Medallón Parquet (Bronce *watermark* + Plata *upsert* idempotente).
  * F5: Hidratación híbrida Plata+SQL, interpolación climática UTC, segmentación contigua y $\mathcal{M}(N)$ + Conformal 95%.
  * F6: Lazo MLOps de doble velocidad (**60 min** auditoría/drift + **24 h** TTL diurno) y reglas prescriptivas.
* **Subsección 3.3 · Decisiones Arquitectónicas (ADR-1 a ADR-5):**
  * Estructurar cada ADR como **Decisión — Alternativa descartada — Justificación técnica**.
* **Subsección 3.4 · Protocolo Anti-Oscilación y Calibración Conformal:**
  * Explicar por qué fallaban los prototipos ingenuos (huecos temporales, clima horario escalonado, series con $N<64$) y cómo lo corrigen las ecuaciones (1) y (2).

### Sección 4 · Caso de Estudio e Implementación de la Aplicación Web (~20–25%)
* **Contexto físico e instrumentación real:** Edificio principal de la Facultad de Arquitectura y Urbanismo, Universidad de Cuenca (`UTC-5`, modelo IFC de `102.2 MB`). Borde físico real sobre **Raspberry Pi 5** (Debian + Python multihilo) con **DHT11**, cámara USB (`640×480`) con **OpenCV + YOLOv8n** (ocupación real), GPIO (`gpiozero`: 3 LEDs, 4 pulsadores, buzzer, servomotor) y telemetría solar real **Growatt/ShinePhone** (HTTPS cada `60 s`).
* **Qué excluir y cómo enmarcar los simuladores:** Excluir **ThingsBoard** del núcleo del paper (pertenecía a la maqueta previa sin 3D; el sistema actual conecta directo por **MQTT QoS 1** sobre **EMQX 5.8**) y explicar en una línea que `simulador_nodo_iot.py` se usa solo como banco de pruebas cuando la Raspberry Pi está apagada.
* **Stack tecnológico real y contenerización:** Python 3.12 / FastAPI / PyArrow / Scikit-Learn / XGBoost + React 19 / Vite / That Open Engine + Docker Compose (`PostgreSQL 16` + `EMQX 5.8`).
* **Recorrido por los módulos construidos con capturas reales (`Fig. 5`):**
  * **(a) Monitor 3D WebGL:** carga rápida `.frag`, mapa de calor por espacio IFC, selección de propiedades.
  * **(b) Analítica Predictiva & BI:** separación por `(sensor, metric_key)`, pronóstico conformal y acciones bioclimáticas.
  * **(c) Consola Lakehouse & MLOps:** compresión Parquet, **importador histórico CSV/JSON**, botones de auditoría Drift `24h/60m` y registro de modelos.
  * **(d) Activos BLIR-QR:** vinculación física con `GlobalId`, generación de stickers por aula e historial reversible.
* **Reproducibilidad y Verificación Automatizada:** Explicar los **5 grupos de prueba** en `test_system_verification.py` (resaltando el test E2E de carga CSV de 1 semana con `672` cubos, idempotencia y escalado a `XGBoost`).

### Sección 5 · Evaluación Empírica y Resultados (~15%)
* **Organizar los resultados en 4 bloques medibles (no solo precisión ML):**
  1. **Eficiencia Geométrica Open-BIM (F1):** Peso `.ifc` vs. `.frag` (`102.2 -> 18.4 MB`, `-82.0%`), tiempo de carga y FPS en navegador (`Fig. 4a`).
  2. **Eficiencia de Almacenamiento Lakehouse (F4):** Bronce/Plata Parquet Snappy vs. SQLite (`0.406 MB` vs `9.14 MB`, `-95.6%`), tiempos de consulta e hidratación híbrida tras podas OLTP (`Fig. 4b`).
  3. **Desempeño Predictivo y Latencia (F5–F6):**
     * Comparativa antes vs. después del control anti-oscilación (`Fig. 3`).
     * Resultados sobre tus datos reales disponibles (`N=12..16` con `RidgeCV` y **tus métricas reales al subir el CSV de 1 semana** con `XGBoost` `N=672`!). Reportar `MAE`, `RMSE`, `R²`, amplitud promedio del intervalo Conformal 95% y latencia de inferencia (`~105–125 ms`, `Fig. 4c`).
  4. **Confiabilidad de Software (SDD):** Resultado de los 5 grupos de `test_system_verification.py`, cero errores de compilación Vite y validación en vivo sin errores de consola.

### Sección 6 · Discusión, Amenazas a la Validez y Declaración de IA (~8%)
* **Hallazgos constructivos:** Qué ADRs tuvieron mayor impacto práctico al pasar de un prototipo roto a una aplicación estable.
* **Amenazas a la validez (transparencia obligatoria bajo Runeson & Höst / Piattini):**
  * *Validez interna/constructo:* El dataset de validación física corresponde a captura de **1 semana** cargada mediante ingesta histórica por lotes más sesiones piloto en vivo (suficiente para validar ciclo diurno y semanal en $15\text{ min}$, pero no variaciones estacionales multi-mes).
  * *Validez externa:* Instanciado en un edificio académico; transferencia a hospitales/plantas industriales requiere adaptar reglas físicas.
  * *Usabilidad y seguridad operacional:* Evaluación formal SUS/TAM con personal de mantenimiento; a nivel de transporte IoT, el cliente MQTT ya implementa credenciales y **TLS (puerto 8883)** (ejecutado en LAN aislada por 1883 en piloto), requiriendo en campus solo configurar certificados TLS/SSL + modo no anónimo en EMQX y JWT/SSO sobre `users`.
* **Declaración de Uso de IA Generativa:** Usar el texto oficial listo de `docs/INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md`.

### Sección 7 · Conclusiones (~5%)
* Responder directamente a las contribuciones C1–C3 sin repetir datos crudos ni inventar logros futuros como actuales; cerrar con 2 líneas claras de trabajo futuro (campaña estacional multi-mes con cálculo empírico PICP/MPIW + estudio SUS/TAM + SSO campus).

---

## 4. Guía Rápida en 5 Pasos: Qué hacer en cuanto tengas tu CSV de 1 semana

1. **Prepara tu CSV** con una columna de fecha/hora (`timestamp` en ISO-8601 o `YYYY-MM-DD HH:MM:SS`) y tus variables numéricas como columnas, por ejemplo:
   ```csv
   timestamp,temperature,humidity,co2
   2026-11-20T00:00:00Z,18.4,63.2,420
   2026-11-20T00:15:00Z,18.2,64.0,418
   ```
   *(También puedes descargar la plantilla directamente desde el botón **"Descargar Plantilla CSV"** en la vista `Data Lakehouse & MLOps`).*
2. **Carga el archivo en la app:** Entra a `Analítica` $\rightarrow$ `Data Lakehouse & MLOps`, selecciona el sensor (ej. `DHT11-AULA` o crea uno nuevo como `AULA-1W`), sube el `.csv` con la casilla **"Sincronizar automáticamente Lakehouse Medallón"** activada y haz clic en **"Importar Dataset Histórico"**.
3. **Verifica el escalado automático a XGBoost:** En el **Probador de Inferencia** de la misma pantalla, elige ese sensor, horizonte `6h` (cadencia `15min`) y `24h` (cadencia `1h`) y presiona **"Ejecutar Pronóstico de Prueba"**. Comprueba que el modelo usado sea `XGBoost SOTA + Clima Exógeno`, anota `training_sample_count` ($\approx 672$ si la semana está completa), `RMSE`, `R²`, `elapsed_ms` y la importancia de variables.
4. **Actualiza el paper:** Actualiza `Tabla IV` y `Figura 4` (en `paper_gemelo_digital_ucuenca_IEEE_LATAM.tex` y su espejo de 6 páginas) y regenera con `generate_paper_figures.py`, compilando luego `pdflatex` para verificar las páginas.
5. **Revisa el tablero visual (`Analítica`):** Comprueba cómo el widget predictivo y el módulo de consultas BI muestran automáticamente la serie de 7 días sin mezclar unidades ni oscilar.

---

## 5. Estado Congelado (`v5 — 90/100`) y Checklist Pendiente para la Campaña de 7 Días

**Decisión de congelamiento:** La arquitectura del software y la estructura de [paper_gemelo_digital_ucuenca_IEEE_LATAM.tex](paper_gemelo_digital_ucuenca_IEEE_LATAM.tex) (8 págs., 40 referencias, 5 modelos IFC, 100 repeticiones en caché, FlatBuffers `30.80 ms` y cota por rangos `88.9%–90.9%` explicada) quedan **congeladas** hasta completar la captura de campo. **No agregar nuevos módulos ni cambiar la arquitectura.**

### Qué NO se vuelve a tocar
* Título, las 6 fases constructivas, los 5 ADRs y la arquitectura en 4 capas.
* Metodología DSR + IEEE Std 1016-2009 (*Inactive-Reserved*) y Tabla II.
* Estado del arte (40 citas incluyendo Rolle [18], Cabral [19]–[20], Eneyew [21], Ma [25]) y Tabla I.
* Benchmark de portabilidad BIM sobre los 5 modelos IFC2X3/IFC4 (`Tabla III`).

### Checklist Pendiente Únicamente de la Campaña Semanal y Trámite Editorial
- [ ] **Captura continua de 7 días reales (`672` cubos de `15 min`):** Mantener encendida la Raspberry Pi 5 sin mezclar simulador; documentar interrupciones de red/energía si ocurren.
- [ ] **Partición cronológica predefinida (sin fuga de información):** Días 1–4 entrenamiento (`384` cubos), Día 5 calibración conformal (`96` cubos, $n_{\text{cal}} \ge 19$), Días 6–7 evaluación fuera de muestra (`192` cubos).
- [ ] **Métricas predictivas reales (`15 min`, `1 h` y `6 h`):** Reportar `MAE`, `RMSE`, `PICP` (cobertura empírica real) y `MPIW` (ancho promedio) frente a línea base de persistencia, porcentaje real de cubos válidos y activaciones reales de auditoría/drift `MLOps (24h/60m)`.
- [ ] **Validación física en lazo cerrado (`MQTT → GPIO`):** Ejecutar ~20–30 órdenes reales (`setLight` / `setServo`) durante la campaña registrando comando, hora de envío, cambio físico observado y confirmación de estado/latencia.
- [ ] **Actualización final del manuscrito:**
  - Actualizar **Tabla IV** y **Figura 4** (y si aplica, la mención de `XGBoost` sobre datos reales).
  - Precisar en el *Abstract* y *Conclusiones* que el `100%` de conservación de `GlobalId` corresponde específicamente a los **`3,110` elementos inventariables evaluados**.
  - Resolver con **Priscila** el archivo `LICENSE` (MIT/institucional), coautoría/revisión del manuscrito, versión etiquetada del repositorio y foto de autor(es) para envío final a *IEEE Latin America Transactions*.
