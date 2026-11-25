# Metodología Abierta para el Diseño e Implementación de Gemelos Digitales Predictivos basados en Open-BIM, Lakehouse Medallón y Predicción Conformal: Caso de Estudio en la Universidad de Cuenca

**Autores:** Xavier Peña, Raúl Ortiz-Gaona, Priscila Cedillo  
**Afiliación:** Facultad de Ingeniería / Facultad de Arquitectura y Urbanismo, Universidad de Cuenca, Cuenca 010107, Ecuador  
**Correspondencia:** xavier.pena@ucuenca.edu.ec

---

### Resumen
La transición de modelos estáticos *Building Information Modeling* (BIM) hacia Gemelos Digitales (GD) ciber-físicos predictivos y prescriptivos carece frecuentemente de una metodología técnica reproducible que opere íntegramente sobre estándares abiertos sin licencias propietarias. Este artículo propone una **metodología de ingeniería en seis fases**, fundamentada en *Design Science Research* (DSR) y alineada con el marco institucional de Ortiz-Gaona y Cedillo (2025), que detalla el "cómo hacer" reproducible para construir un Gemelo Digital de Nivel 4 sobre edificaciones existentes. Cada fase define entradas formales, reglas de decisión arquitectónica y artefactos verificables: (1) auditoría semántica IFC (`ISO 16739-1:2024`) y transpilación a fragmentos binarios WebGL (`.frag`); (2) instrumentación espacial bidireccional mediante códigos QR vinculados al `GlobalId` IFC (BLIR); (3) ingesta canónica multiprotocolo desacoplada por tipo de señal; (4) persistencia políglota SQLite WAL / PostgreSQL 16 acoplada a un Data Lakehouse Medallón incremental en Apache Parquet; (5) modelado predictivo multi-dominio (`Cold-Start`, `RidgeCV`, `XGBoost`) con interpolación climática sub-horaria, retardos por segmentos contiguos y calibración de incertidumbre mediante *Conformal Prediction*; y (6) lazo prescriptivo cerrado y gobernanza MLOps *ground-truth*. La metodología se valida mediante un **caso de estudio completo** implementado en la Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca, logrando comprimir el modelo arquitectónico de 102.2 MB a 18.4 MB (`-82.0%`), reducir la huella histórica en disco en un `95.6%` (`0.406 MB` en Parquet Bronce frente a `9.14 MB` en SQLite) y estabilizar pronósticos multi-variable con latencia cacheada de `~105–125 ms`.

**Palabras clave:** Metodología Open-BIM; Gemelo Digital; Design Science Research; Data Lakehouse; Conformal Prediction; Trazabilidad QR; Estudio de Caso Universitario.

---

## 1. Introducción

Las universidades públicas operan edificaciones académicas con aulas, talleres y sistemas electromecánicos heterogéneos cuya operación y mantenimiento (O&M) suele depender de inventarios desconectados y planimetría estática [1], [2]. Aunque el estándar abierto **ISO 16739-1:2024 (IFC)** [3] codifica la geometría y taxonomía espacial del edificio, un archivo BIM aislado no refleja el estado físico en tiempo real ni anticipa desviaciones operativas [4], [5], [6].

El reto actual para equipos de ingeniería e investigación en el sector AECO-FM no radica únicamente en el concepto de Gemelo Digital, sino en **cómo implementarlo de forma sistemática y libre de dependencia de proveedor (*vendor lock-in*)** resolviendo cuatro cuellos de botella transversales:
1. **Sobrecarga geométrica en cliente web:** Parsear archivos texto STEP (`ISO 10303-21`) $>100\text{ MB}$ en el navegador agota la memoria WebAssembly y bloquea el hilo principal [7].
2. **Acoplamiento OLTP-Telemetría:** Almacenar series continuas junto con catálogos relacionales sin separación analítica ni normalización de variables mixtas degrada las consultas y mezcla unidades incompatibles [8].
3. **Inestabilidad predictiva en entornos piloto reales:** Aplicar modelos sin interpolación climática sub-horaria, sin control de retardos a través de huecos temporales (*gaps*) o sin regularización adaptativa al tamaño muestral produce pronósticos oscilatorios y cotas de error no calibradas [9], [10].
4. **Ruptura campo-modelo:** Carecer de enlaces físicos auditable en sitio impide reflejar en el modelo 3D traslados de mobiliario y mantenimiento de equipos.

Guiados por la ciencia del diseño (*Design Science Research*, DSR) de **Hevner et al. [11]** y **Peffers et al. [12]**, y tomando como base conceptual el marco de seis pasos de **Ortiz-Gaona y Cedillo [13]**, el presente trabajo contribuye con: (i) una **metodología generalizable paso a paso** en seis fases constructivas para levantar Gemelos Digitales Open-BIM con capacidades predictivas conformales; y (ii) su **aplicación y verificación empírica mediante un caso de estudio** completo en la Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca.

---

## 2. Marco Teórico y Trabajos Relacionados

### 2.1 Del Modelo BIM al Gemelo Digital y Enfoque Metodológico DSR
Grieves y Vickers [4] definieron el Gemelo Digital como la tríada entidad física, contraparte virtual y flujo bidireccional de datos. Sepasgozar [5] y Deng et al. [6] taxonomizan la evolución desde el *Modelo Digital* hasta el gemelo ciber-físico autónomo, mientras que Huang et al. [8] sistematizan los patrones de fusión BIM-IoT. A nivel normativo, **ISO 19650-1** [14] e **ISO 23247-1** [15] definen los principios de gestión de información y arquitectura de referencia, pero dejan abiertas las decisiones concretas de implementación de software, almacenamiento y ML. El paradigma DSR [11], [12] permite estructurar dichas decisiones como artefactos metodológicos reproducibles y evaluables en un caso de estudio real [16].

### 2.2 Fragmentación WebGL, Lakehouse Medallón y Predicción Conformal
Para evitar la triangulación repetitiva de archivos STEP, la arquitectura de fragmentos binarios `.frag` de That Open Engine [17] permite renderizado instanciado directo en GPU. En el plano analítico, Armbrust et al. [18] establecieron el patrón *Data Lakehouse* sobre tablas columnares abiertas (Apache Parquet) para unificar analítica histórica y *Feature Stores*. Para pronóstico operativo de edificios, de Wilde [9] y Hosamo et al. [10] evidencian la utilidad de modelos supervisados alimentados con clima exógeno; **XGBoost** [19] y **RidgeCV** [20] cubren regímenes de datos grandes y pequeños respectivamente, mientras **Conformal Prediction** [21] calibra intervalos de confianza sin supuestos gaussianos estrictos.

---

## 3. Metodología Abierta Propuesta (Enfoque Constructivo de 6 Fases)

La metodología prescribe **seis fases secuenciales e iterativas** desplegadas sobre una arquitectura modular en cuatro capas (Figura 1) que cualquier institución puede adoptar para transformar un modelo BIM estático en un Gemelo Digital Nivel 4. La Tabla 1 sintetiza las entradas, reglas técnicas de diseño y artefactos verificables de cada fase.

![Arquitectura de referencia en cuatro capas y trazabilidad de las seis fases metodológicas](docs/figuras/fig1_metodologia_arquitectura.png)
*Figura 1. Arquitectura políglota en 4 capas y flujo ciber-físico de las seis fases metodológicas (F1–F6).*

| Fase | Nombre Metodológico | Entradas Requeridas | Regla de Diseño / Mecanismo Técnico | Artefacto Verificable |
|---|---|---|---|---|
| **Fase 1** | Auditoría IFC y Fragmentación WebGL | Archivo fuente `.ifc` (`ISO 16739-1`) | Extraer jerarquía espacial (`IfcProject`$\rightarrow$`IfcSpace`), validar `GlobalId` de 22 caracteres y transpilar geometría en *worker* no bloqueante a buffers binarios `.frag`. | Árbol espacial JSON + modelo binario `.frag` instanciado en WebGL. |
| **Fase 2** | Trazabilidad Ciber-Física (BLIR-QR) | Inventario de espacios `IfcSpace` y bienes | Vincular cada activo o sensor a su `GlobalId` y coordenadas 3D; generar lotes de códigos QR con ruta profunda (`?asset=<GlobalId>`) para localización y traslado en 3D con historial reversible. | Planillas QR por aula, tabla `bim_assets` y bitácora *Time-Travel*. |
| **Fase 3** | Ingesta Canónica y Normalización Multi-Métrica | Tramas heterogéneas MQTT / REST / Polling | Clasificar cada clave en **magnitud continua**, **estado booleano** o **metadato descartable**; inferir unidad por variable individual (evitando heredar la unidad del nodo padre); evaluar reglas cinéticas en caliente. | Flujo normalizado WebSocket `/ws/telemetry` y catálogo `metrics_detail`. |
| **Fase 4** | Persistencia Políglota y Lakehouse Medallón | Stream validado de telemetría | Mantener estado operacional en SQLite WAL / PostgreSQL 16 con índices compuestos; exportar por *watermark* (`id > last_id`) a **Parquet Bronce** (año/mes) y ejecutar *upsert-merge* idempotente en **Plata** (`15m`/`1h`) conservando históricos tras podas OLTP. | Particiones Apache Parquet Snappy + tablas `telemetry_aggregates`. |
| **Fase 5** | Motor Predictivo Híbrido y Conformal | Cubos Plata Parquet + Delta SQL + Clima UTC | Hidratar series de entrenamiento fusionando Capa Plata Parquet (hasta 180 días) con cubos calientes SQL (`LAKEHOUSE_SILVER+HOT_SQL`); interpolar clima linealmente por minuto; restringir retardos a segmentos contiguos; seleccionar $\mathcal{M}(N)$ y calibrar bandas conformales AR(1). | Pronósticos acotados `IC 95%`, linaje `data_lineage` y artefactos `.joblib`. |
| **Fase 6** | Cierre Prescriptivo, Concept Drift y MLOps | Curvas `IC 95%` + reglas `rule_automations` | Ejecutar `mlops_background_loop` cada 60 min (sincroniza Parquet y audita *ground-truth* `ml_forecast_evaluations`), disparando reentrenamiento por TTL rutinario de **24 h**, $+15\%$ muestras o *Concept Drift* ($\text{RMSE}_{\text{vivo}} > 1.6\times\text{RMSE}_{\text{CV}}$ [23]), y emitir comandos MQTT. | Tablero prescriptivo, métricas `live_mae` y registro *Champion/Challenger*. |

### 3.1 Protocolo Técnico de la Fase 5 (Prevención de Oscilaciones y Sesgos)
Una contribución central de esta metodología es la formalización del pipeline predictivo (Figura 2) para evitar tres patologías frecuentes en despliegues reales con capturas intermitentes:

![Flujo del motor predictivo adaptativo multi-dominio y calibración conformal](docs/figuras/fig2_pipeline_ml_conformal.png)
*Figura 2. Protocolo matemático de la Fase 5 y Fase 6: remuestreo por continuidad, interpolación climática UTC, selector adaptativo M(N) y Conformal Prediction AR(1).*
1. **Interpolación climática sub-horaria en UTC:** Las covariables externas (temperatura exterior, irradiancia solar, humedad, nubosidad, precipitación) consultadas en UTC (`past_days=14&forecast_days=3`) se interpolan linealmente entre las horas $t_{\lfloor h \rfloor}$ y $t_{\lfloor h \rfloor + 1}$ con peso $w = \text{minuto}/60$. Esto elimina discontinuidades escalonadas cada cambio de hora en pronósticos de paso $\Delta t = 15\text{ min}$.
2. **Ingeniería de retardos por segmentos contiguos:** Los retardos $y_{t-1}, y_{t-2}$ y medias móviles de 3 horas se calculan agrupando la serie por continuidad temporal ($\Delta t_{\text{obs}} \le 2.5\,\Delta t$, o $\le 6\text{ h}$ en series muy fragmentadas), prohibiendo retardos entre huecos de varios días. Asimismo, los armónicos circadianos ($\sin/\cos 24\text{h}$) requieren $\ge 6$ horas distintas observadas y los semanales $\ge 7$ días distintos.
3. **Selección adaptativa $\mathcal{M}(N)$, amortiguamiento inercial y Conformal Prediction:**
   $$\mathcal{M}(N) = \begin{cases} \text{XGBRegressor regularizado} + \text{TimeSeriesSplit}, & N \ge 64 \\ \text{StandardScaler} + \text{RidgeCV walk-forward}, & 6 \le N < 64 \\ \text{Línea Base Estacional Anclada a } t_0, & N < 6 \end{cases}$$
   Durante la proyección recursiva multi-paso en dominios inerciales (`THERMAL_COMFORT`, `OCCUPANCY_IAQ`), se aplica un filtro de primer orden y amortiguamiento de velocidad entre pasos ($0.55$) para suprimir ciclos límite, seguido de acotamiento físico (`clamp_to_physical_bounds`). La incertidumbre al 95% se calibra mediante el cuantil empírico conformal $q_{0.95}$ [21] de residuos fuera de muestra propagado con factor amortiguado AR(1) ($\rho = 0.75$):
   $$\text{IC}_{95\%}(t+h) = \hat{y}(t+h) \pm q_{0.95}\sqrt{\sum_{k=0}^{h-1} \rho^{2k}}$$

---

## 4. Caso de Estudio: Facultad de Arquitectura y Urbanismo — Universidad de Cuenca

Siguiendo las guías empíricas de Runeson y Höst [16] y Piattini et al. [22], la metodología se instanció íntegramente en el edificio principal de la **Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca** (Cuenca, Ecuador, zona horaria local `UTC-5`).

### 4.1 Instanciación Tecnológica de las Fases 1–6
* **Backend & Persistencia (Fases 3–6):** Python 3.12, FastAPI, SQLAlchemy (SQLite `WAL` local / PostgreSQL 16 en Docker Compose con broker privado EMQX), PyArrow (Apache Parquet Snappy), Scikit-Learn y XGBoost.
* **Frontend & Visor 3D (Fases 1–2):** React 19, Vite y That Open Engine (`@thatopen/components`, `@thatopen/fragments`, `web-ifc`) con paleta rápida de navegación (`Ctrl+K`), constructor multi-métrica de tableros e inspección interactiva por hover.
* **Nodos Instrumentados:** Estación multiparamétrica de aula `DHT11-AULA` (`temperature`, `humidity`, `occupancy`, `co2`, `lux`, `open_pct` y actuadores de luminarias/servo/alarma vía Raspberry Pi 5 + YOLOv8n + simulador térmico Lumped-Capacitance), inversor fotovoltaico `GROWATT-FACULTAD` (`total_power_w`) y bomba MEP `PUMP-01`.

### 4.2 Resultados Cuantitativos Verificados del Caso de Estudio
La Tabla 2 y las Figuras 3 y 4 reportan las mediciones reales extraídas tras ejecutar la suite de verificación end-to-end y auditar la base operacional saneada (`bim_iot.db` con `46,385` registros activos de telemetría):

![Estabilización de pronóstico térmico +6h e importancia de variables](docs/figuras/fig3_pronostico_conformal_comparativa.png)
*Figura 3. (a) Pronóstico térmico estabilizado v1.5 con Conformal IC 95% frente al ciclo límite previo; (b) importancia normalizada de covariables reales.*

![Benchmarks verificados de compresión Open-BIM, Lakehouse Parquet y latencia MLOps](docs/figuras/fig4_compresion_bim_lakehouse.png)
*Figura 4. Eficiencia técnica verificada en el caso de estudio: compresión `.frag`, reducción de huella en Apache Parquet y caching `.joblib`.*

| Subsistema / Serie Evaluada | Instanciación Metodológica | Resultado Cuantitativo Verificado |
|---|---|---|
| **Fase 1 (Compresión Open-BIM)** | Transpilación IFC $\rightarrow$ `.frag` | `102.2 MB` $\rightarrow$ `18.4 MB` (**`-82.0%`**, render WebGL instanciado) |
| **Fase 4 (Lakehouse Bronce)** | Parquet Snappy particionado (`46,385` filas) | **`0.406 MB`** vs `9.14 MB` SQLite (**`-95.6%`** en disco; `35.8%` compresión columnar) |
| **Fase 4 (Lakehouse Total)** | Capas Bronce + Plata (43 archivos / `46,639` filas) | **`0.662 MB`** totales en almacenamiento analítico abierto |
| **Fase 5 (`DHT11-AULA :: temperature`)** | `RidgeCV` por segmentos ($N=16$ cubos contiguos) | `MAE = 0.920 °C`, `RMSE = 1.014 °C`, curva suave `21.30 → 20.95 → 23.94 °C` |
| **Fase 5 (`DHT11-AULA :: humidity`)** | `RidgeCV` por segmentos ($N=12$ cubos contiguos) | `MAE = 1.754%`, `RMSE = 2.169%` (unidad `%` inferida por variable) |
| **Fase 5 (`DHT11-AULA :: occupancy`)** | `RidgeCV` por segmentos ($N=12$ cubos contiguos) | `MAE = 0.861 pers.`, `RMSE = 1.086` |
| **Fase 5 (`CO2` y `GROWATT :: total_power_w`)** | `COLD_START_SEASONAL_NAIVE` ($N<6$) | `688.55 ppm` y `26,919.5 W` sin contaminación entre dominios |
| **Fase 5 (Escalado $N \ge 64$ en suite)** | `XGBoost` regularizado + `TimeSeriesSplit` ($72$ cubos) | Entrenamiento, artefacto `.joblib` y detección automática `RESIDUAL_ANOMALY` verificados |
| **Fase 6 (Latencia MLOps)** | Caching `.joblib` + verificación `ml_forecast_evaluations` | Descenso de `~1,299 ms` (entrenamiento completo) a `~105–125 ms` en inferencia |

---

## 5. Discusión y Amenazas a la Validez

### 5.1 Contribución y Replicabilidad Metodológica
Al desacoplar la lógica normativa en seis fases independientes de licencias comerciales, cualquier facultad o municipio que disponga de un modelo `.ifc` puede replicar el despliegue mediante los contenedores Docker provistos. La separación estricta entre estado booleano y magnitudes continuas, junto con la inferencia automática de unidades y la calibración conformal por segmento contiguo, evita fallos silenciosos comunes al conectar sensores multiparamétricos reales.

### 5.2 Amenazas a la Validez del Estudio de Caso
Con transparencia científica se identifican cuatro limitaciones actuales que delimitan el alcance del caso de estudio piloto:
1. **Validez estadística por tamaño muestral piloto:** Aunque el motor está verificado con series continuas sintéticas de $N=72$ cubos (`XGBoost`), los registros reales acumulados en `bim_iot.db` presentan sesiones intermitentes ($N=12\text{--}16$ cubos contiguos por métrica), por lo que la evaluación empírica longitudinal de cobertura conformal (*PICP/MPIW*) y el estudio de ablación multi-semana con sensores físicos permanentes queda como etapa siguiente inmediata.
2. **Validez externa y factores humanos:** Resta completar la evaluación formal de usabilidad e intención de uso (cuestionarios **SUS** y **TAM**) con personal técnico de mantenimiento siguiendo a Runeson y Höst [16] y Piattini et al. [22].
3. **Seguridad operacional:** El esquema relacional contempla la entidad `users` y roles administrativos, pero el prototipo experimental actual opera sin autenticación JWT/SSO activa bajo red local controlada.

---

## 6. Conclusiones y Trabajo Futuro

Se formuló y verificó una metodología abierta de seis fases para diseñar e implementar Gemelos Digitales Predictivos sobre estándares Open-BIM e IoT, validada mediante un caso de estudio funcional en la Universidad de Cuenca. Las mejoras técnicas introducidas —interpolación climática sub-horaria, retardos restringidos a segmentos contiguos, regularización adaptativa según densidad muestral y constructor de tableros multi-métrica— resolvieron oscilaciones espurias en pronósticos y garantizaron coherencia física en todas las variables del edificio.

Como trabajo futuro inmediato se plantea: (1) mantener captura continua ininterrumpida durante 4 semanas con nodos físicos LoRaWAN/MQTT en aulas para ejecutar un estudio de ablación (`Cold-Start` vs. `RidgeCV` vs. `XGBoost` con y sin clima exógeno) y auditar la cobertura conformal empírica al 95%; (2) ejecutar la validación empírica SUS/TAM con gestores de la Facultad de Arquitectura; y (3) activar autenticación institucional SSO/JWT sobre la tabla de usuarios ya provista.

---

## Declaración de Uso de Inteligencia Artificial Generativa

Durante el desarrollo del prototipo bajo la metodología *Spec-Driven Development* (SDD, `IEEE Std 1016-2009`) y la edición de este manuscrito, los autores emplearon herramientas de IA generativa como soporte de codificación y verificación documental siguiendo contratos explícitos de datos y pruebas automatizadas ([Informe de Trazabilidad SDD](docs/INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md)). Las decisiones arquitectónicas, el diseño metodológico de seis fases, la formulación conformal, los experimentos y todas las conclusiones científicas pertenecen y han sido verificadas íntegramente por los autores humanos.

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
* **[11]** A. R. Hevner, S. T. March, J. Park, y S. Ram, "Design science in information systems research," *MIS Quarterly*, vol. 28, no. 1, pp. 75–105, 2004.
* **[12]** K. Peffers, T. Tuunanen, M. A. Rothenberger, y S. Chatterjee, "A design science research methodology for information systems research," *Journal of Management Information Systems*, vol. 24, no. 3, pp. 45–77, 2007.
* **[13]** R. Ortiz-Gaona y P. Cedillo, *Framework para implementar un Gemelo Digital en la Facultad de Arquitectura*, Informe Técnico, Facultad de Ingeniería, Universidad de Cuenca, Cuenca, Ecuador, feb. 2025.
* **[14]** ISO 19650-1:2018, *Organization and digitization of information about buildings and civil engineering works, including building information modelling (BIM)*, ISO, 2018.
* **[15]** ISO 23247-1:2021, *Automation systems and integration — Digital twin framework for manufacturing — Part 1: Overview and general principles*, ISO, 2021.
* **[16]** P. Runeson y M. Höst, "Guidelines for conducting and reporting case study research in software engineering," *Empirical Software Engineering*, vol. 14, no. 2, pp. 131–164, 2009, doi: `10.1007/s10664-008-9102-8`.
* **[17]** That Open Company, *That Open Engine (`@thatopen/components` & `@thatopen/fragments`): Open-Source 3D BIM Processing*, Documentación técnica oficial, 2024. Disponible en: https://thatopen.com.
* **[18]** M. Armbrust, A. Ghodsi, R. Xin, y M. Zaharia, "Lakehouse: A new generation of open platforms that unify data warehousing and advanced analytics," en *Proc. 11th Conf. Innovative Data Systems Research (CIDR)*, 2021.
* **[19]** T. Chen y C. Guestrin, "XGBoost: A scalable tree boosting system," en *Proc. 22nd ACM SIGKDD Int. Conf. Knowledge Discovery and Data Mining*, 2016, pp. 785–794, doi: `10.1145/2939672.2939785`.
* **[20]** A. E. Hoerl y R. W. Kennard, "Ridge regression: Biased estimation for nonorthogonal problems," *Technometrics*, vol. 12, no. 1, pp. 55–67, 1970, doi: `10.1080/00401706.1970.10488634`.
* **[21]** A. N. Angelopoulos y S. Bates, "Conformal prediction: A gentle introduction," *Foundations and Trends in Machine Learning*, vol. 16, no. 4, pp. 494–591, 2023, doi: `10.1561/2200000101`.
* **[22]** M. Piattini, F. García, M. Genero, y F. Ruiz, *Métodos de Investigación en Ingeniería del Software*, Editorial Ra-Ma, Madrid, España, 2014.
* **[23]** J. Gama, I. Žliobaitė, A. Bifet, M. Pechenizkiy, y A. Bouchachia, "A survey on concept drift adaptation," *ACM Computing Surveys*, vol. 46, no. 4, art. 44, pp. 1–37, 2014, doi: `10.1145/2523813`.
* **[23]** J. Gama, I. Žliobaitė, A. Bifet, M. Pechenizkiy, y A. Bouchachia, "A survey on concept drift adaptation," *ACM Computing Surveys (CSUR)*, vol. 46, no. 4, art. 44, pp. 1–37, 2014, doi: `10.1145/2523813`.
