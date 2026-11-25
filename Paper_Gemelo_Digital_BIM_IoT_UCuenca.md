# Plataforma de Gemelo Digital basada en Open-BIM, Lakehouse Medallón y Analítica Predictiva Conformal para Edificaciones Universitarias: Arquitectura e Implementación en la Universidad de Cuenca

**Autores:** Xavier Peña, Raúl Ortiz-Gaona, Priscila Cedillo  
**Afiliación:** Facultad de Ingeniería / Facultad de Arquitectura y Urbanismo, Universidad de Cuenca, Cuenca 010107, Ecuador  
**Correspondencia:** xavier.pena@ucuenca.edu.ec

---

### Resumen
Los Gemelos Digitales (GD) constituyen un paradigma clave para optimizar la operación, eficiencia energética y gestión patrimonial en edificaciones universitarias (AECO-FM). Sin embargo, su despliegue bajo estándares abiertos enfrenta cuatro limitaciones recurrentes: (1) sobrecarga computacional en navegadores al procesar archivos *Industry Foundation Classes* (IFC) en formato texto STEP; (2) acoplamiento monolítico entre la telemetría IoT de alta frecuencia y las bases de datos transaccionales; (3) sesgo entrenamiento-inferencia (*train-serve skew*) en modelos predictivos sin calibración de incertidumbre; y (4) desconexión operativa entre el activo físico en campo y su representación tridimensional. 

Este artículo presenta la arquitectura de software, implementación e instrumentación analítica de una plataforma de Gemelo Digital Open-BIM e IoT desplegada para el caso de estudio de la **Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca**, alineada con el marco institucional de seis fases propuesto por Ortiz-Gaona y Cedillo (2025). La solución integra cuatro contribuciones técnicas verificadas en código: (1) un visor web 3D basado en fragmentos binarios (`.frag` con That Open Engine), reduciendo el modelo IFC institucional de 102.2 MB a 18.4 MB (-82.0%); (2) una arquitectura de persistencia políglota que combina SQLite WAL / PostgreSQL 16 con un Data Lakehouse Medallón incremental en Apache Parquet (Bronce particionado por fecha, Plata remuestreada a 15 min/1 h y Oro como *Feature Store*); (3) un motor predictivo-prescriptivo multi-dominio (`XGBoost` con `TimeSeriesSplit` y `RidgeCV` adaptativo) acoplado a covariables climáticas históricas y futuras de Open-Meteo (Cuenca, UTC-5), con bandas de confianza al 95% mediante *Conformal Prediction*, evaluación *ground-truth* y detección contextual de anomalías por residuos; y (4) trazabilidad ciber-física bidireccional mediante códigos QR vinculados al `GlobalId` IFC y control de actuadores sobre MQTT y WebSockets.

**Palabras clave:** Gemelo Digital; Open-BIM; Industry Foundation Classes (IFC); IoT; Data Lakehouse; XGBoost; Conformal Prediction; Trazabilidad QR; That Open Engine.

---

## 1. Introducción

Las instituciones de educación superior administran complejos edilicios heterogéneos con aulas, talleres, laboratorios y redes de climatización e iluminación de demanda variable [1]. Tradicionalmente, la gestión operativa y de mantenimiento (O&M) depende de inventarios aislados y planos CAD estáticos, dificultando la auditoría de bienes patrimoniales y la detección temprana de derroches energéticos [2].

Aunque el estándar abierto **ISO 16739-1:2024 (IFC)** [3] resuelve la interoperabilidad geométrica y paramétrica en diseño, un archivo BIM por sí solo es estático. La literatura distingue entre *Modelo Digital*, *Sombra Digital* y *Gemelo Digital* según la automatización y bidireccionalidad del flujo de datos [4], [5], [6]. No obstante, llevar un Gemelo Digital de Nivel 4 (predictivo y prescriptivo) a un edificio universitario existente exige superar barreras técnicas concretas:
1. **Latencia de renderizado web:** El parseo cliente de archivos STEP (`ISO 10303-21`) mayores a 100 MB satura la memoria RAM del navegador [7].
2. **Saturación de bases transaccionales por telemetría:** Almacenar series de tiempo a 1 Hz junto con entidades de inventario degrada las consultas analíticas y bloquea escrituras concurrentes [8].
3. **Modelos predictivos frágiles:** Aplicar regresiones sin remuestreo uniforme ($\Delta t$), sin clima histórico real o sin cuantificación rigurosa de incertidumbre produce pronósticos inestables y cotas no calibradas [9], [10].
4. **Brecha campo-modelo:** La ausencia de enlaces directos entre el equipo físico en sitio y su objeto virtual 3D ralentiza las inspecciones de mantenimiento.

Con base en el marco metodológico institucional de Ortiz-Gaona y Cedillo [11], este trabajo documenta el diseño e implementación reproducible de una plataforma abierta que integra Open-BIM (`.frag`), mensajería MQTT/WebSocket, Data Lakehouse Medallón en Apache Parquet y analítica predictiva-prescriptiva con cuantificación conformal de incertidumbre.

---

## 2. Marco Teórico y Trabajos Relacionados

### 2.1 Del BIM al Gemelo Digital Predictivo
Grieves y Vickers [4] establecieron el paradigma del Gemelo Digital como contraparte virtual acoplada dinámicamente a su sistema físico. En el sector AECO-FM, Sepasgozar [5] y Deng et al. [6] delimitan la evolución desde modelos estáticos hasta gemelos ciber-físicos bidireccionales, mientras que Boje et al. [2] y Huang et al. [8] destacan la necesidad de desacoplar los flujos de fusión BIM-IoT y dotarlos de capacidades analíticas. Asimismo, la norma ISO 23247 [12] e ISO 19650 [13] formalizan el ciclo de vida de la información operacional.

### 2.2 Visualización Web Open-BIM mediante Fragmentación
Los archivos IFC describen la jerarquía `IfcProject` $\rightarrow$ `IfcSite` $\rightarrow$ `IfcBuilding` $\rightarrow$ `IfcBuildingStorey` $\rightarrow$ `IfcSpace`, asignando a cada entidad un `GlobalId` único de 22 caracteres. Para evitar la triangulación repetitiva en cada sesión web, el ecosistema That Open Engine [14] transpila el archivo STEP a buffers binarios fragmentados (`.frag`) compatibles con renderizado instanciado en GPU (*InstancedMesh*), reduciendo drásticamente las llamadas de dibujado (*draw calls*).

### 2.3 Analítica Predictiva, Detección de Fallos e Incertidumbre
De Wilde [9] y Zhang et al. [15] señalan que la brecha entre simulación térmica clásica (BEM) y operación real puede mitigarse combinando telemetría continua con aprendizaje automático supervisado. Hosamo et al. [10] demuestran la eficacia de modelos basados en datos para detección automática de fallos y predicción de confort térmico en edificios no residenciales. Para series tabulares con datos exógenos climáticos y estacionales, los árboles potenciados por gradiente (*XGBoost*) [16] ofrecen alta precisión no lineal, mientras que la regresión *Ridge* con regularización $L_2$ [17] evita sobreajuste en escenarios de arranque en frío (*cold-start*). Para calibrar intervalos de confianza sin supuestos gaussianos rígidos, *Conformal Prediction* [18] permite acotar errores futuros mediante cuantiles empíricos de residuos fuera de muestra.

---

## 3. Arquitectura del Sistema

La plataforma implementa una arquitectura modular desacoplada en cuatro capas principales (desplegable localmente o mediante Docker Compose con PostgreSQL 16 y broker EMQX privado):

1. **Capa Física y Borde IoT:** Nodos ambientales y de ocupación basados en Raspberry Pi 5 + sensor DHT11 + visión artificial YOLOv8n (`gemelo_digital_raspberry.py`), simuladores físicos térmicos (`simulador_nodo_iot.py`) e inversores fotovoltaicos (`GROWATT-FACULTAD`), además de etiquetas QR adheridas a bienes patrimoniales.
2. **Capa de Comunicación e Ingesta Canónica (`unified_ingestion.py`):** Broker MQTT (EMQX en Docker o HiveMQ configurable por entorno), webhook REST (`POST /api/telemetry/ingest`) y cliente ThingsBoard/HTTP Poll. El normalizador separa magnitudes numéricas continuas de estados booleanos y metadatos, evita duplicación de métricas y ejecuta un motor de reglas IF-THEN reactivo y cinético (`PREDICTED_HORIZON`) antes de difundir por WebSocket (`/ws/telemetry`).
3. **Capa de Persistencia Políglota (OLTP + Data Lakehouse Medallón):**
   * **OLTP (`database.py`, `db_models.py`):** SQLAlchemy ORM compatible con SQLite en modo `WAL` (local) y PostgreSQL 16 (producción Docker), con índices compuestos en `(sensor_code, metric_key, timestamp)` y restricciones `UNIQUE` en cubos agregados y pronósticos. La tabla `users` y roles (`ADMIN`, `VIEWER`) están modelados en esquema para futura integración con SSO institucional; el prototipo experimental actual opera en red controlada sin muro de autenticación activo.
   * **Data Lakehouse Medallón (`data_lake_manager.py`) [19]:**
     * *Capa Bronce:* Ingesta incremental por *watermark* (`id > last_exported_id`) en Apache Parquet Snappy particionado como `bronze/sensor_code={id}/year={YYYY}/month={MM}/part.parquet`.
     * *Capa Plata:* Cubos temporales uniformes (`15min` y `1h`) sincronizados por *upsert* sin pérdida de lecturas recientes.
     * *Capa Oro:* *Feature Store* precalculado para entrenamiento y trazabilidad.
4. **Capa de Aplicación Web y Visor 3D (React 19 + Vite + That Open Engine):**
   * `BimViewerFrag.jsx`: Visor WebGL instanciado con corte por pisos, gizmo 3D (`TransformControls`), marcadores canvas flotantes y comandos *downlink* directos.
   * `Analitica.jsx`, `HistoricosBI.jsx` y `DataLakehouseView.jsx`: Tablero modular con asistente NLU local, consultas BI con agregación temporal real (`5m`, `15m`, `1h`, `1d`), monitoreo del Lakehouse, registro MLOps y widget predictivo interactivo.
   * `AssetManagement.jsx`, `RoomBatchQrModal.jsx` y `QrScannerModal.jsx`: Trazabilidad ciber-física BLIR con generación QR por lote, escaneo móvil (*Camera Fly-To*) y reversión histórica (*Time-Travel*).

---

## 4. Motor Predictivo, Prescriptivo y de Detección de Anomalías

### 4.1 Remuestreo Uniforme e Ingeniería de Características por Dominio
Para resolver la inconsistencia de escala temporal ($\Delta t$ de 2 s en ingesta frente a horizontes de horas), `analytics_engine.py` remuestrea la serie en cubos regulares de `15min` (horizontes $\le 6$ h) o `1h` ($> 6$ h) y clasifica cada variable en cuatro dominios físicos: `THERMAL_COMFORT`, `ENERGY_SOLAR`, `OCCUPANCY_IAQ` y `GENERIC_MEP`.

Para cada instante $t$ convertido a hora local de Cuenca (`UTC-5`), se construye el vector de entrada $\mathbf{x}_t$ integrando:
* **Dinámica autorregresiva:** Retardos $y_{t-1}, y_{t-2}$, diferencia de primer orden $\Delta y_t = y_{t-1} - y_{t-2}$, y estadísticos móviles de 3 horas escalados a la cadencia ($\mu_{3\text{h}}, \sigma_{3\text{h}}$ con ventana de 12 pasos a `15min` o 3 pasos a `1h`).
* **Codificación cíclica y calendario académico:** $\sin(2\pi h_{\text{local}}/24)$, $\cos(2\pi h_{\text{local}}/24)$, armónicos semanales y bandera binaria de horario lectivo UCuenca (`07:00–19:00` lunes a viernes).
* **Covariables meteorológicas reales (`weather_service.py`):** Open-Meteo consultado en UTC con `past_days=14&forecast_days=3`, eliminando el sesgo entrenamiento-inferencia al proveer temperatura exterior, irradiancia solar GHI, humedad, nubosidad y probabilidad de precipitación reales tanto para el historial de entrenamiento como para el horizonte futuro.

### 4.2 Selección Adaptativa de Modelos e Incertidumbre Conformal
El entrenador (`train_and_validate_forecaster`) selecciona el algoritmo según disponibilidad muestral y cachea artefactos `.joblib` con política *Champion/Challenger* en `ml_models_registry`:
1. **$N \ge 24$ cubos:** `XGBRegressor` (`max_depth=3`, `learning_rate=0.07`, regularización $L_1/L_2$) validado mediante `TimeSeriesSplit` (*walk-forward*).
2. **$6 \le N < 24$ cubos:** `Pipeline(StandardScaler, RidgeCV)` con selección automática de penalización $\alpha \in \{0.1, 1, 5, 10, 25\}$ y validación *walk-forward*.
3. **$N < 6$ cubos:** Línea base estacional (*cold-start*) anclada estrictamente en el dominio físico de la variable y acotada mediante `clamp_to_physical_bounds`.

A partir de los residuos absolutos fuera de muestra $R = \{|y_i - \hat{y}_i|\}$, se calcula el cuantil conformal al 95% $q_{0.95}$ [18] y se propaga al paso $h \ge 1$ mediante acumulación amortiguada AR(1) ($\rho = 0.75$):
$$\text{IC}_{95\%}(t+h) = \hat{y}(t+h) \pm q_{0.95} \sqrt{\sum_{k=0}^{h-1} \rho^{2k}}$$

### 4.3 Auditoría Ground-Truth, Anomalías Contextuales y Prescripción
El sistema ejecuta verificación continua (`ml_forecast_evaluations`) contrastando pronósticos vencidos contra las mediciones reales observadas, y combina cuatro detectores preventivos: (a) **Anomalía Contextual por Residuos ML** ($|y_t - \hat{y}_t| / \sigma_{\text{res}} \ge z_{\text{umbral}}$), (b) **Rolling Z-Score** (`OUTLIER_SPIKE`), (c) **Deriva OLS** (`TREND_DRIFT`) y (d) **Desgaste Basado en Condición** (`WEAR_ACCUMULATED`). Finalmente, cada curva proyectada se coteja contra `rule_automations` para emitir recomendaciones prescriptivas sin lógica cableada.

---

## 5. Resultados Técnicos Verificados en el Prototipo

### 5.1 Conversión Geométrica y Almacenamiento Políglota
* **Compresión BIM:** El modelo institucional `Facultad de Arquitectura Actualización 2018.ifc` (`102.2 MB`) fue compilado mediante `@thatopen/fragments` a `18.4 MB` (`.frag`), logrando una **reducción de peso del 82.0%**.
* **Data Lakehouse Medallón:** Tras sanear `46,385` registros de telemetría activa de 3 sensores (`DHT11-AULA`, `GROWATT-FACULTAD`, `PUMP-01`), la Capa Bronce particionada ocupa **`0.406 MB`** en Parquet Snappy frente a `9.14 MB` de la base SQLite operacional (`95.6%` de reducción en disco frente a SQLite y `35.8%` de compresión columnar sobre el tamaño descomprimido de los *row groups* Parquet). El Lakehouse completo (43 archivos entre Bronce y Plata) ocupa `0.662 MB`.

### 5.2 Desempeño del Motor Predictivo Multidominio
Ejecutado sobre la serie piloto almacenada en `bim_iot.db`:
* **`DHT11-AULA :: temperature` (`THERMAL_COMFORT`, 26 muestras, 3 pliegues CV):** Activa `XGBOOST_WEATHER_AWARE_SOTA`, alcanzando `MAE = 1.024 °C`, `RMSE = 1.169 °C`, `sMAPE = 4.80%` y $q_{0.95} = 2.042\ ^\circ\text{C}$, destacando como variables explicativas `thermal_jump` (24.3%), `trend_diff` (15.8%), `lag_1` (12.9%) y `cos_hour` (10.7%).
* **`DHT11-AULA :: humidity` (`THERMAL_COMFORT`, 18 muestras):** Activa `RIDGE_CV_REGULARIZED` ($\alpha=10.0$), con `MAE = 1.103%`, `RMSE = 1.460%`, $R^2 = 0.732$ y `sMAPE = 2.03%`.
* **`DHT11-AULA :: occupancy` (`OCCUPANCY_IAQ`, 18 muestras):** Activa `RIDGE_CV_REGULARIZED` ($\alpha=25.0$), con `MAE = 0.95` personas y `RMSE = 1.286`.
* **`GROWATT-FACULTAD :: total_power_w` (`ENERGY_SOLAR`, arranque en frío):** Activa `COLD_START_SEASONAL_NAIVE` manteniendo coherencia física (`26,919.5 W`) sin contaminación térmica.
* El caching de modelos en `.joblib` redujo la latencia total de respuesta end-to-end de `~1,299 ms` (entrenamiento + validación cruzada + persistencia) a `~105–125 ms` (inferencia desde disco + evaluación *ground-truth* + *upsert* en BD).

---

## 6. Conclusiones y Trabajo Futuro

Se consolidó una plataforma abierta, modular y reproducible de Gemelo Digital para edificaciones universitarias que integra visualización 3D fragmentada, ingesta IoT bidireccional, persistencia Lakehouse incremental en Apache Parquet y analítica predictiva con cuantificación conformal de incertidumbre y explicabilidad por dominio físico.

Como trabajo futuro inmediato se plantea: (1) activar autenticación JWT/SSO institucional sobre la tabla `users` y políticas RBAC; (2) desplegar nodos físicos permanentes LoRaWAN/MQTT en la Facultad de Arquitectura para acumular series continuas multi-mes y ejecutar validación longitudinal del *drift* en `ml_forecast_evaluations`; y (3) completar el estudio de caso empírico con el personal técnico de la facultad aplicando encuestas estandarizadas SUS y TAM según las directrices de Runeson & Höst [20] y Piattini et al. [21].

---

## Referencias

* **[1]** Q. Lu, A. K. Parlikad, P. Woodall, G. Don Ranasinghe, X. Xie, Z. Liang, E. Konstantinou, J. Heaton, y J. Schooling, "Digital Twin-driven smart campus management: A case study of West Cambridge campus," *IEEE Access*, vol. 8, pp. 151828–151841, 2020, doi: `10.1109/ACCESS.2020.3017449`.
* **[2]** C. Boje, A. Guerriero, S. Kubicki, y Y. Rezgui, "Towards a semantic Construction Digital Twin: Directions for future research," *Automation in Construction*, vol. 114, p. 103179, 2020, doi: `10.1016/j.autcon.2020.103179`.
* **[3]** ISO 16739-1:2024, *Industry Foundation Classes (IFC) for data sharing in the construction and facility management industries — Part 1: Data schema*, International Organization for Standardization, Ginebra, Suiza, 2024.
* **[4]** M. Grieves y J. Vickers, "Digital twin: Mitigating unpredictable, undesirable emergent behavior in complex systems," en *Transdisciplinary Perspectives on Complex Systems*, Springer, 2017, pp. 85–113, doi: `10.1007/978-3-319-38756-7_4`.
* **[5]** S. M. E. Sepasgozar, "Differentiating Digital Twin from Digital Shadow: Elucidating a Paradigm Shift to Expedite a Smart, Sustainable Built Environment," *Buildings*, vol. 11, no. 4, p. 151, 2021, doi: `10.3390/buildings11040151`.
* **[6]** M. Deng, C. C. Menassa, y V. R. Kamat, "From BIM to digital twins: A systematic review of the evolution of intelligent building representations in the AEC-FM industry," *Journal of Information Technology in Construction (ITcon)*, vol. 26, pp. 58–83, 2021, doi: `10.36680/j.itcon.2021.005`.
* **[7]** S. Tang, D. R. Shelden, C. M. Eastman, P. Pishdad-Bozorgi, y X. Gao, "A review of building information modeling (BIM) and the internet of things (IoT) devices integration," *Automation in Construction*, vol. 101, pp. 127–139, 2019, doi: `10.1016/j.autcon.2019.01.020`.
* **[8]** X. Huang, Y. Liu, L. Huang, E. Onstein, y C. Merschbrock, "BIM and IoT data fusion: The data process model perspective," *Automation in Construction*, vol. 149, p. 104792, 2023, doi: `10.1016/j.autcon.2023.104792`.
* **[9]** P. de Wilde, "Building performance simulation in the brave new world of artificial intelligence and digital twins: A systematic review," *Energy and Buildings*, vol. 292, p. 113171, 2023, doi: `10.1016/j.enbuild.2023.113171`.
* **[10]** H. H. Hosamo, H. K. Nielsen, D. Kraniotis, P. R. Svennevig, y K. Svidt, "Digital Twin framework for automated fault source detection and prediction for comfort performance evaluation of existing non-residential Norwegian buildings," *Energy and Buildings*, vol. 281, p. 112732, 2023, doi: `10.1016/j.enbuild.2022.112732`.
* **[11]** R. Ortiz-Gaona y P. Cedillo, *Framework para implementar un Gemelo Digital en la Facultad de Arquitectura*, Informe Técnico, Facultad de Ingeniería, Universidad de Cuenca, Cuenca, Ecuador, feb. 2025.
* **[12]** ISO 23247-1:2021, *Automation systems and integration — Digital twin framework for manufacturing — Part 1: Overview and general principles*, ISO, 2021.
* **[13]** ISO 19650-1:2018, *Organization and digitization of information about buildings and civil engineering works, including building information modelling (BIM)*, ISO, 2018.
* **[14]** That Open Company, *That Open Engine (`@thatopen/components` & `@thatopen/fragments`): Open-Source 3D BIM Processing*, Documentación técnica oficial, 2024. Disponible en: https://thatopen.com.
* **[15]** F. Zhang, A. P. C. Chan, A. Darko, Z. Chen, y D. Li, "Integrated applications of building information modeling and artificial intelligence techniques in the AEC/FM industry," *Automation in Construction*, vol. 139, p. 104289, 2022, doi: `10.1016/j.autcon.2022.104289`.
* **[16]** T. Chen y C. Guestrin, "XGBoost: A scalable tree boosting system," en *Proc. 22nd ACM SIGKDD Int. Conf. Knowledge Discovery and Data Mining*, 2016, pp. 785–794, doi: `10.1145/2939672.2939785`.
* **[17]** A. E. Hoerl y R. W. Kennard, "Ridge regression: Biased estimation for nonorthogonal problems," *Technometrics*, vol. 12, no. 1, pp. 55–67, 1970, doi: `10.1080/00401706.1970.10488634`.
* **[18]** A. N. Angelopoulos y S. Bates, "Conformal prediction: A gentle introduction," *Foundations and Trends in Machine Learning*, vol. 16, no. 4, pp. 494–591, 2023, doi: `10.1561/2200000101`.
* **[19]** M. Armbrust, A. Ghodsi, R. Xin, y M. Zaharia, "Lakehouse: A new generation of open platforms that unify data warehousing and advanced analytics," en *Proc. 11th Conf. Innovative Data Systems Research (CIDR)*, 2021.
* **[20]** P. Runeson y M. Höst, "Guidelines for conducting and reporting case study research in software engineering," *Empirical Software Engineering*, vol. 14, no. 2, pp. 131–164, 2009, doi: `10.1007/s10664-008-9102-8`.
* **[21]** M. Piattini, F. García, M. Genero, y F. Ruiz, *Métodos de Investigación en Ingeniería del Software*, Editorial Ra-Ma, Madrid, España, 2014.
