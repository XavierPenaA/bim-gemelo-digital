# Metodología Constructiva Abierta para el Diseño e Implementación de Aplicaciones Web de Gemelos Digitales Predictivos: Caso de Estudio Open-BIM en la Universidad de Cuenca

**Autor:** Xavier Peña  
**Afiliación:** Facultad de Ingeniería, Universidad de Cuenca, Cuenca 010107, Ecuador  
**Correspondencia:** xavier.pena@ucuenca.edu.ec

---

### Resumen
Construir una aplicación web operativa de Gemelo Digital (GD) sobre edificaciones existentes suele fracasar por la ausencia de una guía de ingeniería de software reproducible libre de licencias propietarias. Este artículo presenta una **metodología constructiva abierta en seis fases**, fundamentada en *Design Science Research* (DSR) y especificada bajo *Spec-Driven Development* (`IEEE Std 1016-2009`), para diseñar y desarrollar aplicaciones web de Gemelos Digitales predictivos sobre estándares Open-BIM (`ISO 16739-1:2024`). Se formalizan cinco Decisiones Arquitectónicas de Diseño (**ADR-1 a ADR-5**) que justifican: (1) compilación geométrica *non-blocking* `.ifc` $\rightarrow$ `.frag` en WebGL; (2) trazabilidad ciber-física mediante códigos QR vinculados al `GlobalId` (BLIR); (3) ingesta canónica multi-métrica con inferencia individual de unidades; (4) persistencia políglota `SQLite WAL / PostgreSQL 16` acoplada a un *Data Lakehouse Medallón* en Apache Parquet; y (5) modelado predictivo adaptativo (`Cold-Start`, `RidgeCV`, `XGBoost`) con *Conformal Prediction* al 95% y un lazo MLOps de doble velocidad (reentreno rutinario cada **24 h** y auditoría de *Concept Drift* cada **60 min**). La metodología se valida construyendo e instrumentando la plataforma web abierta para la Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca, comprimiendo el edificio de `102.2 MB` a `18.4 MB` (`-82.0%`), reduciendo la huella histórica en un `95.6%` (`0.406 MB` en Parquet Bronce frente a `9.14 MB` en SQLite) y sirviendo inferencias en `~105–125 ms` con interfaz unificada 3D, analítica e inventario QR.

**Palabras clave:** Arquitectura de Software; Aplicación Web Open-BIM; Gemelo Digital; Design Science Research; Spec-Driven Development; Data Lakehouse; Conformal Prediction.

---

## 1. Introducción

Las instituciones de educación superior operan infraestructuras académicas heterogéneas cuya operación y mantenimiento (O&M) concentra entre el 70% y el 80% del costo total del ciclo de vida, pero sigue apoyándose en inventarios desconectados y planimetría estática [1], [2]. Aunque el estándar abierto **ISO 16739-1:2024 (IFC)** [3] modela la geometría y jerarquía espacial del edificio, un archivo BIM pasivo no captura variables ambientales en vivo ni anticipa fallos operativos [4], [5], [6].

Una revisión sistemática previa conducida sobre **65 estudios indexados (2019–2025)** evidenció que más del 70% de la literatura corresponde a revisiones conceptuales o marcos taxonómicos, existiendo escasez de guías de ingeniería orientadas al **"cómo construir"** una aplicación web completa de Gemelo Digital sin bloqueo tecnológico (*vendor lock-in*). En la práctica, los desarrolladores enfrentan cinco obstáculos acoplados:
1. **Sobrecarga geométrica en cliente web:** Parsear archivos texto STEP (`ISO 10303-21`) $>100\text{ MB}$ en el navegador agota la memoria WebAssembly y bloquea el hilo principal [7].
2. **Desconexión campo-modelo:** Carecer de enlaces físicos auditables en aulas impide reflejar en el modelo 3D traslados de mobiliario y mantenimiento de equipos.
3. **Acoplamiento OLTP-Telemetría:** Almacenar series continuas junto con catálogos relacionales sin normalización mezcla señales continuas, estados booleanos y unidades incompatibles [8].
4. **Inestabilidad predictiva en entornos piloto reales:** Entrenar modelos sin interpolación climática sub-horaria, sin control de retardos a través de huecos temporales (*gaps*) o sin regularización adaptativa al tamaño muestral produce ciclos límite y cotas de error no calibradas [9], [10].
5. **Ausencia de contratos formales:** Desarrollar prototipos ad-hoc sin especificación previa dificulta reproducir, verificar y mantener el software entre capas web, base de datos y ML.

Guiados por la ciencia del diseño (*Design Science Research*, DSR) de **Hevner et al. [11]** y **Peffers et al. [12]**, este trabajo aporta: (i) una **metodología constructiva en seis fases con cinco ADRs justificados** para desarrollar aplicaciones web de Gemelos Digitales Open-BIM; y (ii) su **validación mediante un prototipo web completo y reproducible** en la Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca.

---

## 2. Estado del Arte y Brecha Constructiva

Grieves y Vickers [4] y Tao et al. [25] formalizaron la arquitectura ciber-física del Gemelo Digital, mientras Sepasgozar [5] y Deng et al. [6] delimitan la evolución desde la sombra digital unidireccional hacia el gemelo predictivo autónomo. En la fusión BIM–IoT, Tang et al. [7] y Huang et al. [8] identifican la brecha de interoperabilidad entre esquemas IFC estáticos y flujos temporales de sensores; sin embargo, normas como **ISO 19650-1** [14] e **ISO 23247-1** [15] definen principios organizacionales sin precisar patrones concretos de diseño web, persistencia ni calibración de modelos.

Revisiones recientes de alto alcance —como **AlBalkhy et al. (2024) [29]** sobre 228 estudios (arquitectura en cuatro capas) y **Parracho et al. (2025) [30]** en *Buildings*— confirman tres brechas vigentes: ambigüedad práctica sobre **cómo construir y mantener** aplicaciones operativas, escasa adopción conjunta de `openBIM/IFC` [3], [7], [8] y marcada subrepresentación en Sudamérica; normas como **ISO 19650-1** [14] e **ISO 23247-1** [15] tampoco descienden a patrones web ni persistencia.

Entre implementaciones recientes (2020–2024) destacan seis referentes. Lu et al. [1] demostraron la gestión de campus en West Cambridge sin fragmentación abierta `.frag`. Hosamo et al. [10] integraron detección de fallos y predicción térmica sin calibración conformal. En 2024, **Kang y Mo [31]** propusieron un marco BIM ambiental en tiempo real con ML pero sin QR de activos ni Lakehouse Parquet, mientras **Hu y Assaad [32]** integraron BIM, IoT y robótica/LiDAR con alta complejidad de hardware y sin fragmentos WebGL abiertos; paralelamente, **Ma, Flanigan y Bergés (2024) [27]** definieron un roadmap conceptual de mantenimiento predictivo. En software libre, **OpenTwins** (Robles, Martín y Díaz [26]) orquesta Kafka, Ditto e InfluxDB con Unity/Grafana, pero no aborda el estándar IFC [3], la compresión WebGL arquitectónica ni la calibración conformal en series intermitentes.

Frente a plataformas comerciales (Autodesk Tandem/APS, Azure Digital Twins, AWS IoT TwinMaker) que imponen costos recurrentes y bloqueo de proveedor, las tecnologías abiertas That Open Engine (`.frag`) [17], Data Lakehouse sobre Apache Parquet [18], `XGBoost` [19]/`RidgeCV` [20], *Conformal Prediction* [21] e `IEEE Std 1016-2009` [28] permiten ensamblar una aplicación web *on-premise* verificable. La Tabla 1 resume esta comparativa (2020–2025).

| Trabajo / Enfoque | Tipo de Aporte | Open-BIM WebGL (`.frag` / IFC) | Trazabilidad BLIR-QR (`GlobalId`) | Lakehouse Parquet + OLTP | ML Conformal + *Concept Drift* | Control MQTT Bidireccional | 100% Open-Source / *On-Premise* |
|---|---|---|---|---|---|---|---|
| **Lu et al. (2020) [1]** | Caso Campus | Parcial (IFC/3D) | — | — | — | Parcial | Parcial |
| **Hosamo et al. (2023) [10]** | FDD + Confort ML | Parcial (BIM) | — | — | ML sin Conformal | — | Parcial |
| **OpenTwins (Robles et al., 2023) [26]** | Framework 3D-IoT-AI | — (Unity/glTF) | — | InfluxDB | ML sin Conformal | Sí (Ditto) | Sí |
| **Kang y Mo (2024) [31]** | BIM + Monitoreo/ML | Parcial (BIM/3D) | — | — (BD clásica) | ML sin Conformal | Parcial | Parcial |
| **Hu y Assaad (2024) [32]** | BIM + Robótica/IoT | Parcial (sin `.frag`) | Posicionamiento IPS | — | — | — | Hardware costoso |
| **Ma, Flanigan y Bergés (2024) [27]** | Roadmap PdM | Conceptual | — | — | Conceptual | Conceptual | N/A |
| **Cloud Propietario (APS/ADT/TwinMaker)** | PaaS Comercial | SVF2 / glTF | Parcial | Cloud propietario | MLOps externo | Sí | No (*Vendor lock-in*) |
| **Esta Propuesta (UCuenca)** | **Metodología + App Web** | **Sí (`.frag` WebGL)** | **Sí (QR + Time-Travel)** | **Sí (Bronce/Plata/Oro)** | **Sí (IC 95% + Drift)** | **Sí (MQTT/WS)** | **Sí (Docker / Apache-MIT)** |

---

## 3. Metodología Constructiva y Decisiones de Diseño

La metodología prescribe **seis fases constructivas** desplegadas sobre una arquitectura modular en cuatro capas (Figura 1) para construir aplicaciones web de Gemelo Digital Nivel 4. La Tabla 2 resume cada fase.

![Arquitectura de referencia en cuatro capas y trazabilidad de las seis fases metodológicas](docs/figuras/fig1_metodologia_arquitectura.png)
*Figura 1. Arquitectura políglota en 4 capas de la aplicación web y flujo ciber-físico de las seis fases metodológicas (F1–F6).*

| Fase | Nombre Metodológico | Entradas Requeridas | Regla Constructiva de Software | Artefacto Verificable |
|---|---|---|---|---|
| **Fase 1** | Auditoría IFC y Fragmentación WebGL | Archivo fuente `.ifc` (`ISO 16739-1`) | Extraer jerarquía espacial (`IfcProject`$\rightarrow$`IfcSpace`), validar `GlobalId` y transpilar geometría en *worker* no bloqueante a buffers binarios `.frag`. | Árbol espacial JSON + binario `.frag` instanciado en WebGL. |
| **Fase 2** | Trazabilidad Ciber-Física (BLIR-QR) | Inventario de espacios `IfcSpace` y bienes | Vincular cada activo o sensor a su `GlobalId` y coordenadas 3D; generar lotes de códigos QR con rutas profundas para traslado en 3D con bitácora reversible. | Planillas QR por aula, catálogo de activos y reversión *Time-Travel*. |
| **Fase 3** | Ingesta Canónica y Normalización Multi-Métrica | Tramas MQTT / REST y lotes históricos CSV/JSON | Clasificar cada clave en **magnitud continua**, **estado booleano** o **metadato descartable**; inferir unidad individual por variable; evaluar reglas cinéticas. | Canal WebSocket en vivo + catálogo de metadatos por variable. |
| **Fase 4** | Persistencia Políglota y Lakehouse Medallón | Stream validado de telemetría | Mantener estado operacional en SQLite WAL / PostgreSQL 16 con índices compuestos; exportar por *watermark* a **Bronce Parquet** y ejecutar *upsert* idempotente en **Plata** (`15m`/`1h`). | Particiones Parquet Snappy + cubos agregados regulares. |
| **Fase 5** | Motor Predictivo Híbrido y Conformal | Cubos Plata Parquet + Delta SQL + Clima UTC | Hidratar entrenamiento fusionando Capa Plata Parquet (hasta 180 días) con cubos calientes SQL; interpolar clima UTC; restringir retardos a segmentos contiguos; seleccionar $\mathcal{M}(N)$ + Conformal AR(1). | Pronósticos acotados `IC 95%`, trazabilidad de origen y artefactos serializados. |
| **Fase 6** | Cierre Prescriptivo, Concept Drift y MLOps | Curvas `IC 95%` + reglas de automatización | Ejecutar ciclo de mantenimiento cada 60 min (sincroniza Parquet y audita *ground-truth*), disparando reentreno por TTL rutinario de **24 h**, $+15\%$ datos o *Concept Drift* ($\text{RMSE}_{\text{vivo}} > 1.6\times\text{RMSE}_{\text{CV}}$ [23]). | Tablero prescriptivo, métricas de error en línea y registro *Champion/Challenger*. |

### 3.1 Decisiones Arquitectónicas de Diseño (ADR-1 a ADR-5)
Cada subsistema clave de la aplicación web responde a una decisión justificada frente a sus alternativas:
* **ADR-1 (Transpilación WebGL `.frag` en hilo separado):** En lugar de parsear STEP en el cliente (colapso de RAM) o convertir a `glTF` perdiendo metadatos constructivos, el backend ejecuta la compilación de fragmentos en un hilo de trabajo asíncrono no bloqueante, conservando el `GlobalId` IFC sin interrumpir los WebSockets.
* **ADR-2 (Ingesta canónica dual —streaming y lotes CSV/JSON— e inferencia de unidades por métrica):** Las tramas IoT heterogéneas (MQTT QoS 1 sobre EMQX 5.8, REST y cargas históricas *offline*, p. ej. campañas de 1 semana) mezclan magnitudes físicas y banderas binarias; el normalizador separa series numéricas de estados booleanos, ejecuta carga idempotente por lotes hacia Parquet e infiere unidades por variable, impidiendo gráficas con unidades mezcladas en BI.
* **ADR-3 (Persistencia políglota OLTP + Data Lakehouse Medallón):** Para evitar bloqueos por concurrencia en SQLite y escaneos lentos multi-mes, se emplea modo `WAL` / PostgreSQL 16 para transacciones operacionales y Apache Parquet Snappy [18] para analítica columnar histórica.
* **ADR-4 (ML adaptativo + MLOps de doble velocidad 24 h / 60 min):** Reentrenar en cada consulta o cada pocos minutos genera *model thrashing* y satura CPU al escalar a decenas de sensores; fijar reentrenamiento rutinario cada **24 h** (ciclo diurno de 96 cubos de 15 min) y una auditoría liviana cada **60 min** que solo anticipa el reentrenamiento ante crecimiento $>15\%$ o *Concept Drift* [23] equilibra precisión y sostenibilidad.
* **ADR-5 (Contratos SDD y trazabilidad física BLIR-QR):** La construcción completa se rige por contratos tipados OpenAPI bajo `IEEE Std 1016-2009` [28] y pruebas deterministas, vinculando bienes en aula mediante rutas profundas por `GlobalId` con historial reversible de movimientos.

### 3.2 Protocolo Matemático de las Fases 5 y 6 (Anti-Oscilación y Calibración)
Una contribución central de esta metodología es la formalización del pipeline predictivo (Figura 2) para evitar oscilaciones y sesgos en capturas reales:

![Flujo del motor predictivo adaptativo multi-dominio y calibración conformal](docs/figuras/fig2_pipeline_ml_conformal.png)
*Figura 2. Protocolo matemático de la Fase 5 y Fase 6: hidratación híbrida, interpolación climática UTC, selector adaptativo M(N) y Conformal Prediction AR(1).*
1. **Alineación sub-horaria de covariables exógenas en UTC:** Cuando el dominio físico requiere variables externas (p. ej. clima exterior o calendario operativo), las series horarias históricas y prospectivas de la misma fuente se interpolan linealmente entre $t_{\lfloor h \rfloor}$ y $t_{\lfloor h \rfloor + 1}$ con peso $w = \text{minuto}/60$, evitando saltos escalonados y sesgo entrenamiento–inferencia.
2. **Ingeniería de retardos por segmentos contiguos:** Los retardos $y_{t-1}, y_{t-2}$ y medias móviles de 3 horas se calculan agrupando la serie por continuidad temporal ($\Delta t_{\text{obs}} \le 2.5\,\Delta t$ —tolerancia configurable a un paso perdido— o $\le 6\text{ h}$ como cuarto de ciclo diurno en series fragmentadas). Por identificabilidad trigonométrica y de ciclo completo, los armónicos circadianos exigen $\ge 6$ horas distintas (evitando colinealidad en arcos cortos) y los semanales $\ge 7$ días distintos.
3. **Selección adaptativa $\mathcal{M}(N)$, amortiguamiento inercial y Conformal Prediction:** El umbral $N \ge 64$ asegura capacidad muestral para `TimeSeriesSplit` sobre $\sim$12–15 predictores, mientras `RidgeCV` [20] regulariza muestras reducidas ($6 \le N < 64$):
   $$\mathcal{M}(N) = \begin{cases} \text{XGBRegressor regularizado} + \text{TimeSeriesSplit}, & N \ge 64 \\ \text{StandardScaler} + \text{RidgeCV walk-forward}, & 6 \le N < 64 \\ \text{Línea Base Estacional Anclada a } t_0, & N < 6 \end{cases}$$
   En dominios inerciales (`THERMAL_COMFORT`, `OCCUPANCY_IAQ`) se aplica filtro de primer orden con amortiguamiento configurable ($0.55 < 1$) para evitar ciclos límite y acotamiento físico. La incertidumbre al 95% se propaga con el cuantil empírico conformal $q_{0.95}$ [21] y factor AR(1) configurable ($\rho = 0.75$):
   $$\text{IC}_{95\%}(t+h) = \hat{y}(t+h) \pm q_{0.95}\sqrt{\sum_{k=0}^{h-1} \rho^{2k}}$$

---

## 4. Caso de Estudio: Facultad de Arquitectura y Urbanismo — Universidad de Cuenca

Siguiendo las guías empíricas de Runeson y Höst [16] y Piattini et al. [22], la metodología se instanció construyendo la aplicación web operativa para la **Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca** (Cuenca, Ecuador, `UTC-5`).

### 4.1 Instanciación Tecnológica y Capturas Operativas en Vivo
* **Backend & Persistencia (Fases 3–6):** Python 3.12, FastAPI, SQLAlchemy (SQLite `WAL` / PostgreSQL 16 en Docker Compose con EMQX), PyArrow (Apache Parquet Snappy), Scikit-Learn y XGBoost.
* **Frontend & Visor 3D (Fases 1–2):** React 19, Vite y That Open Engine (`@thatopen/components`, `@thatopen/fragments`, `web-ifc`) con paleta rápida (`Ctrl+K`) y tablero multi-métrica.
* **Hardware Físico Real, Covariables Externas y Simulador de Banco:** El borde físico real corre en una **Raspberry Pi 5** (Debian, Python multihilo) con sensor **DHT11** (`temperature`, `humidity`), cámara USB (`640×480`) con **OpenCV + YOLOv8n** (`occupancy` y detección de luces en aula vacía) y actuadores GPIO (`gpiozero`: 3 LEDs, 4 pulsadores, *buzzer* y servomotor) en `DHT11-AULA`, conectados por **Paho MQTT (QoS 1, JSON)** a **EMQX 5.8**, junto con lectura **HTTPS cada 60 s** del inversor fotovoltaico real **Growatt / ShinePhone** (`GROWATT-FACULTAD`). Dado que ambas series dependen del clima exterior, la prueba de concepto acopló Open-Meteo [24] (`past_days=14&forecast_days=3`, gratuito sin *API key* y con respaldo local). Cuando la Raspberry Pi está apagada, `simulador_nodo_iot.py` opera como banco de pruebas *offline* para validar el contrato MQTT y dominios adicionales (`co2`, `lux`, `open_pct`, `PUMP-01`).

![Capturas reales de la aplicación web operativa en la Universidad de Cuenca](docs/figuras/fig5_capturas_plataforma_real.png)
*Figura 5. Vistas reales capturadas en la aplicación web: (a) visor WebGL `.frag` a 105 FPS; (b) tablero predictivo conformal con serie observada y proyección RidgeCV; (c) consola Lakehouse Medallón y política MLOps `24h/60m`; y (d) gestión de activos BLIR con préstamos y QR.*

### 4.2 Resultados Cuantitativos Verificados del Caso de Estudio
La Tabla 3 y las Figuras 3 y 4 reportan las mediciones reales verificadas tras sanear `46,385` registros iniciales en la base operacional:

![Estabilización de pronóstico térmico +6h e importancia de variables](docs/figuras/fig3_pronostico_conformal_comparativa.png)
*Figura 3. (a) Pronóstico térmico estabilizado v1.6 con Conformal IC 95% frente al ciclo límite previo; (b) importancia normalizada de covariables reales.*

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

### 4.3 Reproducibilidad, Despliegue Contenerizado y Artefacto Abierto
El código fuente, los diagramas vectoriales, la especificación SDD (`IEEE Std 1016-2009`), la definición `docker-compose.yml` (PostgreSQL 16 + EMQX 5.8 + FastAPI + React/Vite) y la suite `test_system_verification.py` se publican en abierto en `https://github.com/XavierPenaA/bim-gemelo-digital`.

---

## 5. Discusión y Amenazas a la Validez

Al desacoplar la construcción de software en seis fases y cinco ADRs explícitos, cualquier universidad o municipio que disponga de un archivo `.ifc` puede replicar el despliegue en contenedores Docker sin licencias comerciales. Con transparencia científica se identifican tres limitaciones actuales del piloto:
1. **Validez estadística por tamaño muestral piloto:** Aunque el motor está verificado con series continuas sintéticas de $N=72$ cubos (`XGBoost`) y poda OLTP hidratada desde Parquet Plata, los registros reales acumulados en campo presentan sesiones intermitentes ($N=12\text{--}16$ cubos contiguos), quedando pendiente la captura continua multi-mes para evaluar cobertura conformal empírica (*PICP/MPIW*) y ablación multi-semana.
2. **Validez externa y factores humanos:** Resta completar la evaluación formal de usabilidad (**SUS** y **TAM**) con personal técnico de mantenimiento siguiendo a Runeson y Höst [16] y Piattini et al. [22].
3. **Seguridad operacional:** El esquema relacional contempla gestión de roles administrativos, pero el prototipo de laboratorio opera en red controlada sin autenticación JWT/SSO activa; en despliegue institucional debe desactivarse el acceso anónimo en EMQX y habilitarse **MQTT sobre TLS (puerto 8883)**.

---

## 6. Conclusiones y Trabajo Futuro

Se formuló y verificó una metodología constructiva abierta en seis fases para diseñar e implementar aplicaciones web de Gemelos Digitales predictivos sobre Open-BIM e IoT, validada en la Facultad de Arquitectura de la Universidad de Cuenca. La combinación de fragmentación `.frag`, ingesta canónica multi-métrica, Lakehouse Medallón en Parquet, calibración conformal anti-oscilación y MLOps de doble velocidad (`24 h / 60 min`) constituye una referencia replicable tanto para adopción universitaria como para investigación longitudinal.

---

## Declaración de Uso de Inteligencia Artificial Generativa

Durante el desarrollo del prototipo bajo la metodología *Spec-Driven Development* (SDD, `IEEE Std 1016-2009`) y la edición de este manuscrito, los autores emplearon herramientas de IA generativa como soporte de codificación y verificación documental siguiendo contratos explícitos de datos y pruebas automatizadas ([Informe de Trazabilidad SDD](docs/INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md)). Las decisiones arquitectónicas, los ADRs, el diseño metodológico de seis fases, la formulación conformal, los experimentos y todas las conclusiones científicas pertenecen y han sido verificadas íntegramente por los autores humanos.

---

## Referencias

* **[1]** Q. Lu, A. K. Parlikad, P. Woodall, G. Don Ranasinghe, X. Xie, Z. Liang, E. Konstantinou, J. Heaton, y J. Schooling, "Digital Twin-driven smart campus management: A case study of West Cambridge campus," *IEEE Access*, vol. 8, pp. 151828–151841, 2020, doi: `10.1109/ACCESS.2020.3017449`.
* **[2]** C. Boje, A. Guerriero, S. Kubicki, y Y. Rezgui, "Towards a semantic Construction Digital Twin: Directions for future research," *Automation in Construction*, vol. 114, p. 103179, 2020, doi: `10.1016/j.autcon.2020.103179`.
* **[3]** ISO 16739-1:2024, *Industry Foundation Classes (IFC) for data sharing in the construction and facility management industries — Part 1: Data schema*, ISO, Ginebra, Suiza, 2024.
* **[4]** M. Grieves y J. Vickers, "Digital twin: Mitigating unpredictable, undesirable emergent behavior in complex systems," en *Transdisciplinary Perspectives on Complex Systems*, Springer, 2017, pp. 85–113, doi: `10.1007/978-3-319-38756-7_4`.
* **[5]** S. M. E. Sepasgozar, "Differentiating Digital Twin from Digital Shadow: Elucidating a Paradigm Shift to Expedite a Smart, Sustainable Built Environment," *Buildings*, vol. 11, no. 4, p. 151, 2021, doi: `10.3390/buildings11040151`.
* **[6]** M. Deng, C. C. Menassa, y V. R. Kamat, "From BIM to digital twins: A systematic review of the evolution of intelligent building representations in the AEC-FM industry," *ITcon*, vol. 26, pp. 58–83, 2021, doi: `10.36680/j.itcon.2021.005`.
* **[7]** S. Tang, D. R. Shelden, C. M. Eastman, P. Pishdad-Bozorgi, y X. Gao, "A review of building information modeling (BIM) and the internet of things (IoT) devices integration," *Automation in Construction*, vol. 101, pp. 127–139, 2019, doi: `10.1016/j.autcon.2019.01.020`.
* **[8]** X. Huang, Y. Liu, L. Huang, E. Onstein, y C. Merschbrock, "BIM and IoT data fusion: The data process model perspective," *Automation in Construction*, vol. 149, p. 104792, 2023, doi: `10.1016/j.autcon.2023.104792`.
* **[9]** P. de Wilde, "Building performance simulation in the brave new world of artificial intelligence and digital twins: A systematic review," *Energy and Buildings*, vol. 292, p. 113171, 2023, doi: `10.1016/j.enbuild.2023.113171`.
* **[10]** H. H. Hosamo, H. K. Nielsen, D. Kraniotis, P. R. Svennevig, y K. Svidt, "Digital Twin framework for automated fault source detection and prediction for comfort performance evaluation of existing non-residential Norwegian buildings," *Energy and Buildings*, vol. 281, p. 112732, 2023, doi: `10.1016/j.enbuild.2022.112732`.
* **[11]** A. R. Hevner, S. T. March, J. Park, y S. Ram, "Design science in information systems research," *MIS Quarterly*, vol. 28, no. 1, pp. 75–105, 2004.
* **[12]** K. Peffers, T. Tuunanen, M. A. Rothenberger, y S. Chatterjee, "A design science research methodology for information systems research," *Journal of Management Information Systems*, vol. 24, no. 3, pp. 45–77, 2007.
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
* **[24]** P. Zippenfenig, *Open-Meteo.com Weather API*, Zenodo, 2023. Disponible en: https://open-meteo.com.
* **[25]** F. Tao, H. Zhang, A. Liu, y A. Y. C. Nee, "Digital Twin in Industry: State-of-the-Art," *IEEE Transactions on Industrial Informatics*, vol. 15, no. 4, pp. 2405–2415, abr. 2019, doi: `10.1109/TII.2018.2873186`.
* **[26]** J. Robles, C. Martín, y M. Díaz, "OpenTwins: An open-source framework for the development of next-gen compositional digital twins," *Computers in Industry*, vol. 152, p. 104007, 2023, doi: `10.1016/j.compind.2023.104007`.
* **[27]** S. Ma, K. A. Flanigan, y M. Bergés, "State-of-the-art review and synthesis: A requirement-based roadmap for standardized predictive maintenance automation using digital twin technologies," *Advanced Engineering Informatics*, vol. 62, p. 102800, 2024, doi: `10.1016/j.aei.2024.102800`.
* **[28]** *IEEE Std 1016-2009: IEEE Standard for Information Technology—Systems Design—Software Design Descriptions*, IEEE Computer Society, 2009.
* **[29]** W. AlBalkhy, D. Karmaoui, L. Ducoulombier, Z. Lafhaj, y T. Linner, "Digital twins in the built environment: Definition, applications, and challenges," *Automation in Construction*, vol. 162, p. 105368, 2024, doi: `10.1016/j.autcon.2024.105368`.
* **[30]** D. F. R. Parracho, M. Nour El-Din, I. Esmaeili, S. S. Freitas, L. Rodrigues, J. Poças Martins, H. Corvacho, J. M. P. Q. Delgado, y A. S. Guimarães, "Modular construction in the digital age: A systematic review on smart and sustainable innovations," *Buildings*, vol. 15, no. 5, p. 765, feb. 2025, doi: `10.3390/buildings15050765`.
* **[31]** T. W. Kang y Y. Mo, "A comprehensive digital twin framework for building environment monitoring with emphasis on real-time data connectivity and predictability," *Developments in the Built Environment*, vol. 17, p. 100309, 2024, doi: `10.1016/j.dibe.2023.100309`.
* **[32]** X. Hu y R. H. Assaad, "A BIM-enabled digital twin framework for real-time indoor environment monitoring and visualization by integrating autonomous robotics, LiDAR-based 3D mobile mapping, IoT sensing, and indoor positioning technologies," *Journal of Building Engineering*, vol. 86, p. 108901, 2024, doi: `10.1016/j.jobe.2024.108901`.
