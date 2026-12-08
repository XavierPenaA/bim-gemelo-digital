# Metodología Constructiva Abierta para el Diseño e Implementación de Aplicaciones Web de Gemelos Digitales Predictivos: Caso de Estudio Open-BIM en la Universidad de Cuenca

**Autor:** Xavier Peña  
**Afiliación:** Facultad de Ingeniería, Universidad de Cuenca, Cuenca 010107, Ecuador  
**Correspondencia:** xavier.pena@ucuenca.edu.ec

---

### Resumen
La construcción de aplicaciones web operativas de Gemelo Digital (GD) sobre edificaciones existentes enfrenta desafíos de interoperabilidad, integración de datos y reproducibilidad arquitectónica en entornos sin licencias propietarias. Este artículo presenta una **metodología constructiva abierta en seis fases**, desarrollada bajo *Design Science Research* (DSR) con un enfoque dirigido por especificaciones (*Spec-Driven Development*), documentado en alineación con `IEEE Std 1016-2009` y contratos OpenAPI sobre estándares Open-BIM (`ISO 16739-1`). Se formalizan cinco Decisiones Arquitectónicas de Diseño (**ADR-1 a ADR-5**): (1) compilación WebGL asíncrona `.ifc` $\rightarrow$ `.frag`; (2) ingesta canónica dual (*streaming* y lotes) con inferencia de unidades; (3) persistencia políglota `OLTP` + *Data Lakehouse Medallón* en Apache Parquet; (4) modelado predictivo adaptativo con cobertura nominal conformal del 95% y MLOps de doble velocidad (24 h / 60 min); y (5) contratos OpenAPI y trazabilidad física QR vinculada al `GlobalId` (*Building-Level Inventory Repository*, BLIR). La plataforma abierta, desplegable localmente, se valida en la Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca y se verifica su portabilidad en cuatro modelos IFC públicos adicionales (arquitectura y MEP, IFC2X3/IFC4), comprimiendo entre `85.3%` y `96.4%` (`102.21 MB` a `3.67 MB` en UCuenca) con `100%` de conservación de `GlobalId`, reduciendo en `96.1%` la huella histórica de `63,513` lecturas en Parquet Bronce frente a SQLite (`0.547 MB` vs. `13.91 MB`) y sirviendo inferencias cacheadas con mediana de `133–167 ms`.

**Palabras clave:** Arquitectura de Software; Aplicación Web Open-BIM; Gemelo Digital; Design Science Research; Spec-Driven Development; Data Lakehouse; Conformal Prediction.

---

## 1. Introducción

Las instituciones de educación superior gestionan infraestructuras académicas heterogéneas cuya operación y mantenimiento (O&M) concentra gran parte del costo del ciclo de vida, pero continúa apoyándose en inventarios desconectados y planos estáticos [1], [2]. Aunque el estándar abierto **ISO 16739-1:2024 (IFC)** [3] modela la geometría y jerarquía espacial del edificio, un repositorio BIM pasivo no captura telemetría en vivo ni anticipa fallos operativos [4]–[6].

Revisiones recientes sobre el entorno construido [6], [7] advierten que gran parte de la literatura se concentra en taxonomías conceptuales, persistiendo vacíos de ingeniería sobre cómo construir y mantener aplicaciones web completas sin bloqueo tecnológico (*vendor lock-in*). En la práctica, los desarrolladores enfrentan cinco obstáculos acoplados:
1. **Sobrecarga de memoria en cliente** al procesar modelos IFC extensos [8].
2. **Desacoplamiento** entre la gestión física de activos en aulas y sus entidades 3D.
3. **Mezcla de telemetría continua, banderas booleanas y unidades incompatibles** [9].
4. **Inestabilidad numérica** al entrenar modelos sobre series intermitentes [10], [11].
5. **Ausencia de contratos formales** entre interfaz web, almacenamiento y analítica.

El proceso de investigación sigue *Design Science Research* (DSR) [12], [13] —identificación de obstáculos, diseño del artefacto, demostración en caso real y evaluación técnica— aplicando especificación previa alineada con las directrices de `IEEE Std 1016-2009` (estado *Inactive-Reserved*) [14]. Sus aportes son: (i) una **metodología constructiva en seis fases con cinco ADRs justificados**; y (ii) su **instanciación como prototipo web reproducible** en la Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca.

---

## 2. Estado del Arte y Brecha Constructiva

Grieves y Vickers [4] y Tao et al. [15] formalizaron la arquitectura ciber-física del GD, mientras Sepasgozar [5] y Deng et al. [6] delimitan su evolución desde la sombra digital al gemelo predictivo. La revisión de **AlBalkhy et al. (2024) [7]** sobre 228 estudios confirma una estructura en cuatro capas, pero revela ambigüedad sobre **cómo construir y mantener** sistemas operativos y escasa implementación en Sudamérica; normas como **ISO 19650-1** [16] e **ISO 23247-1** [17] describen marcos organizacionales sin precisar patrones web ni persistencia.

En implementaciones recientes (2020–2025) destacan **Lu et al. (2020) [1]** con una arquitectura multi-nivel en West Cambridge (sin canal abierto WebGL por fragmentos), **Hosamo et al. (2023) [11]** en confort/FDD, **Kang y Mo (2024) [18]** y **Hu y Assaad (2024) [19]** en monitoreo ambiental 3D/IoT, y **Ma, Flanigan y Bergés (2024) [20]** con un *roadmap* conceptual de mantenimiento predictivo. Para interoperabilidad BIM–IoT existen ontologías semánticas como **Brick** [21] y **SAREF4BLDG** [22] junto a APIs RESTful (**Herlé y Blankenbach, 2024 [23]**); en software libre, **OpenTwins** (**Robles et al., 2023 [24]**; **Infante et al., 2025 [25]**) orquesta Kafka, Ditto e InfluxDB con visualización Unity/Grafana (extendido a borde distribuido ARM en 2025), pero prescinde de IFC [3] y cuantificación de incertidumbre.

Frente a plataformas comerciales (Autodesk Tandem/APS, Azure Digital Twins), combinar `That Open Engine` (`.frag`) [26], Data Lakehouse Parquet [27], `XGBoost` [28]/`RidgeCV` [29], *Conformal Prediction* [30] y directrices `IEEE Std 1016-2009` [14] permite ensamblar una plataforma basada en componentes abiertos desplegables localmente (Tabla 1, donde `—` indica no soportado y `N/R` no reportado).

| Trabajo / Enfoque | Tipo de Aporte | Visor BIM Web | Trazabilidad Activos | Persistencia Oper./Anal. | Predicción e Incertid. | Control Ciberfísico | Abierto / *On-Premise* |
|---|---|---|---|---|---|---|---|
| **Lu et al. (2020) [1]** | Arq. Multi-Nivel | Parcial (BIM/GIS) | N/R | BD Híbrida | Analítica descriptiva | Parcial | N/R |
| **Hosamo et al. (2023) [11]** | FDD + Confort ML | Parcial (BIM) | — | BD clásica | ML puntual | — | Parcial |
| **OpenTwins (2023–2025) [24], [25]** | Framework Distribuido | — (Unity/glTF) | — | InfluxDB | ML puntual | Sí (Ditto) | Sí |
| **Kang y Mo (2024) [18]** | BIM + Monitoreo/ML | Parcial (BIM/3D) | — | BD clásica | ML puntual | Parcial | Parcial |
| **Hu y Assaad (2024) [19]** | BIM + Robótica/IoT | Parcial (Web/3D) | Posicionamiento IPS | BD clásica | — | — | N/R |
| **Herlé y Blankenbach (2024) [23]** | API Hypermedia BIM-IoT | — (Metadatos) | Sí (REST/GUID) | N/R | — | Parcial (API REST) | Sí |
| **Ma, Flanigan y Bergés (2024) [20]** | Roadmap PdM | Conceptual | — | — | Conceptual | Conceptual | N/A |
| **Cloud Comercial (APS/ADT)** | PaaS Propietario | SVF2 / glTF | Parcial | Cloud propietario | MLOps externo | Sí | No (*Vendor lock-in*) |
| **Esta Propuesta (UCuenca)** | **Metodología + App** | **Sí (Open-BIM WebGL)** | **Sí (BLIR-QR + Reversión)** | **Sí (OLTP + Parquet)** | **Sí (Nominal 95% + Drift)** | **Sí (MQTT/WS)** | **Sí (Local + APIs opc.)** |

---

## 3. Metodología Constructiva y Decisiones de Diseño

La metodología prescribe **seis fases constructivas independientes de proveedor** sobre una arquitectura de referencia agnóstica al hardware en cuatro capas (Figura 1); sus principios transferibles y artefactos se resumen en la Tabla 2.

![Arquitectura de referencia en cuatro capas agnóstica al hardware](docs/figuras/fig1_metodologia_arquitectura.png)
*Figura 1. Arquitectura de referencia en cuatro capas (agnóstica al hardware) y trazabilidad de las seis fases constructivas (F1–F6).*

| Fase | Principio Constructivo | Artefacto Verificable |
|---|---|---|
| **F1. Open-BIM WebGL** | Extracción espacial (`IfcSpace`) y compilación asíncrona preservando identidad. | Árbol JSON + binario optimizado (`.frag`). |
| **F2. Trazabilidad BLIR-QR** | Vinculación persistente activo/sensor al `GlobalId` con bitácora reversible. | Catálogo de activos + etiquetas QR y reversión. |
| **F3. Ingesta Dual** | Streaming MQTT/REST + lotes CSV/JSON; separa escalares/booleanos e infiere unidad. | Flujo en vivo + metadatos idempotentes. |
| **F4. Persistencia Dual** | Separación OLTP transaccional e histórico columnar incremental (`15m`/`1h`). | BD operacional + particiones Parquet Bronce/Plata. |
| **F5. Módulo ML** | Series uniformes sin huecos, selección según $N$ e intervalo nominal 95%. | Pronósticos acotados y modelos serializados. |
| **F6. Lazo MLOps** | Auditoría periódica de error y *Concept Drift* [31] desacoplada del reentreno diario. | Error en línea, alertas MQTT y registro ML. |

### 3.1 Decisiones Arquitectónicas de Diseño (ADR-1 a ADR-5)
Cada subsistema responde a una decisión arquitectónica con su respectiva alternativa descartada y compromiso asumido (*trade-off*):
* **ADR-1 (Compilación WebGL `.frag` asíncrona):** En lugar de parsear STEP en el cliente o exportar `glTF` sin semántica, se compila `.frag` en hilo separado conservando el `GlobalId` IFC; *trade-off:* requiere un paso previo de conversión por modelo.
* **ADR-2 (Normalizador canónico dual e inferencia de unidades):** Frente a grafos semánticos completos (Brick [21]/SAREF4BLDG [22]) que exigen especialistas RDF/SPARQL, un normalizador ligero JSON/OpenAPI separa magnitudes continuas, booleanos y cargas históricas idempotentes por clave y marca de tiempo; *trade-off:* sin inferencia ontológica nativa.
* **ADR-3 (Persistencia políglota OLTP + Lakehouse Medallón):** Separa estado transaccional (`WAL`/PostgreSQL 16) de analítica columnar Apache Parquet [27] (Bronce por *watermark* y Plata por *upsert*); *trade-off:* introduce sincronización periódica entre almacenes.
* **ADR-4 (ML adaptativo + MLOps 24 h / 60 min):** Evita el *model thrashing* de reentrenar en cada petición fijando reentreno diario (24 h) y auditoría liviana cada 60 min ante crecimiento $>15\%$ o *Concept Drift* [31]; *trade-off:* detección periódica de cambios cada 60 min ante derivas abruptas.
* **ADR-5 (Contratos SDD y trazabilidad física BLIR-QR):** Acopla especificación tipada OpenAPI alineada con `IEEE Std 1016-2009` [14] con etiquetado QR en sitio (*Building-Level Inventory Repository*, BLIR) vinculado al `GlobalId`; *trade-off:* exige etiquetado físico inicial de recintos y bienes.

### 3.2 Integración del Módulo Predictivo y MLOps (Fases 5 y 6)
Para evitar fallos por desconexiones o arranque en frío sin sobrecargar la operación web, el módulo predictivo aplica cuatro reglas prácticas (Figura 2):

![Flujo simplificado del módulo predictivo adaptativo y MLOps](docs/figuras/fig2_pipeline_ml_conformal.png)
*Figura 2. Flujo simplificado del módulo predictivo adaptativo, control anti-oscilación y mantenimiento MLOps.*

1. **Resolución uniforme y contexto opcional:** Agrupa lecturas en cubos regulares (`15 min` o `1 h`) e interpola linealmente variables externas de una misma fuente (cuando el dominio lo requiere) para evitar saltos horarios y sesgo entrenamiento–inferencia.
2. **Continuidad temporal sin huecos:** Calcula tendencias únicamente dentro de tramos continuos (evitando mezclar lecturas separadas por días de desconexión) y activa armónicos diarios o semanales solo si existe suficiente cobertura horaria o de días.
3. **Selección adaptativa según disponibilidad ($N$):** Emplea línea base estacional anclada con $< 6$ cubos, `RidgeCV` [29] regularizado en etapa piloto (`6–63` cubos) y `XGBoost` [28] con validación temporal cuando $N \ge 64$ cubos.
4. **Cobertura nominal y MLOps sostenible:** Aplica suavizado anti-oscilación, límites físicos e intervalos predictivos con cobertura nominal del 95% vía *Conformal Prediction* [30], reconociendo las restricciones de dependencia temporal [32]. La auditoría cada 60 min sincroniza Parquet y supervisa el error, reentrenando cada 24 h o ante *Concept Drift* [31].

---

## 4. Caso de Estudio: Facultad de Arquitectura — Universidad de Cuenca

Siguiendo a Runeson y Höst [33] y Piattini et al. [34], la metodología se instanció para el edificio principal de la Facultad de Arquitectura y Urbanismo (Cuenca, Ecuador, `UTC-5`) sobre Python 3.12 (FastAPI, SQLAlchemy, PyArrow, Scikit-Learn, XGBoost), React 19 y `That Open Engine`. La Figura 3 muestra recortes reales de los cuatro módulos en operación.

![Capturas reales de los cuatro módulos de la plataforma web](docs/figuras/fig5_capturas_plataforma_real.png)
*Figura 3. Capturas reales de los cuatro módulos de la plataforma web: (a) visor WebGL `.frag`; (b) pronóstico conformal (95% nominal); (c) consola Lakehouse (huella separada de OLTP) y scheduler MLOps (`24h/60m`); y (d) inventario BLIR con préstamos y QR.*

El borde físico real opera sobre **Raspberry Pi 5** con sensor **DHT11** (`temperature`, `humidity`; precisión nominal $\pm 2\,^\circ\text{C}$ y $\pm 5\%\,\text{HR}$), cámara USB (`640×480`) con **OpenCV + YOLOv8n** (`occupancy`) y actuadores GPIO en `DHT11-AULA` por **EMQX 5.8** (MQTT QoS 1), junto al inversor solar `GROWATT-FACULTAD` (HTTPS cada 60 s) y Open-Meteo [35] como conector externo. Para preservar privacidad en aulas, **el procesamiento visual ocurre 100% local sin almacenar video ni rostros**. Un simulador en Python prueba dominios extra (`co2`, `lux`, `PUMP-01`), acumulando `63,513` lecturas mixtas (`63,502` de `DHT11-AULA`, `7` solares y `4` de prueba) consolidadas en $N=15\text{--}19$ cubos contiguos de `15 min`.

**Protocolo de evaluación y portabilidad Open-BIM:** Los ensayos se ejecutaron localmente en un equipo Intel Core i5-12450H (`15.7 GB RAM`, Windows 11) bajo solicitud única concurrente, reportando mediana y percentil 95 sobre 10 repeticiones en caché (y 3 corridas en frío). Los errores MAE/RMSE de `RidgeCV` provienen de validación cronológica *walk-forward* fuera de muestra (no error de entrenamiento) como métrica piloto exploratoria. Para verificar portabilidad independiente del edificio, el conversor `.ifc` $\rightarrow$ `.frag` y el extractor espacial procesaron sin errores cinco modelos reales y públicos (`IFC2X3` e `IFC4`, arquitectura y MEP): UCuenca (`102.21 → 3.67 MB`, **-96.4%**, `15.03 s`, `2,784` elem.), *Revit ARC* (`13.01 → 1.92 MB`, `-85.3%`, `2.87 s`, `115` elem.), *Duplex* (`2.27 → 0.24 MB`, `-89.6%`, `1.20 s`, `21 IfcSpace`, `101` elem.), *Sample House* (`2.17 → 0.19 MB`, `-91.2%`, `1.14 s`, `4 IfcSpace`, `10` elem.) y *Duplex MEP* (`1.53 → 0.17 MB`, `-88.7%`, `1.02 s`, `1 IfcSpace`, `100` elem.), conservando el **100% de `GlobalId`** (`3,110/3,110` elementos y `37/37` espacios). La Tabla 3 y las Figuras 4–5 detallan los resultados verificados.

![Demostración de estabilidad numérica e importancia de variables](docs/figuras/fig3_pronostico_conformal_comparativa.png)
*Figura 4. (a) Demostración de estabilidad numérica +6 h con intervalo nominal al 95% (sin ground-truth futuro); (b) top-6 pesos normalizados en `DHT11-AULA` ($|w_j|/\sum_k |w_k|$ sobre predictores estandarizados, 82.3% acumulado).*

![Eficiencia verificada del prototipo](docs/figuras/fig4_compresion_bim_lakehouse.png)
*Figura 5. Eficiencia verificada: (a) portabilidad `.ifc` $\rightarrow$ `.frag` en 5 modelos; (b) huella histórica Parquet (Bronce+Plata+Oro) frente a SQLite OLTP activo (63,513 filas); y (c) latencia mediana/p95 entre entreno+CV y caché.*

| Fase / Serie | Origen | Método / Regla | Evidencia Cuantificada |
|---|---|---|---|
| **F1. Portab. BIM** | Real/Púb. | 5 IFC (2X3/4) | `-85.3%` a **`-96.4%`** (UCuenca `3.67 MB`), `100% GlobalId` (`3,110`) |
| **F2. BLIR-QR** | Prueba | Traslado/Rev. | `4` activos `GlobalId`, `6` eventos bitácora, `2` reversiones |
| **F3. Ingesta Dual** | Real/Pru. | Batch + MQTT | `1,344` f. 1W (`0` dup.); `4` reglas (`setLight`, `setServo`) |
| **F4. Lakehouse** | Mixto | Parquet (`63,513`) | Bronce `0.547` vs. `13.91 MB` SQLite (**`-96.1%`**); tot. `0.845 MB` |
| **F5. `DHT11` Temp.** | Real | `RidgeCV` ($N=19$) | MAE *walk-forward* `0.847 °C` (sensor $\pm 2\,^\circ\text{C}$) |
| **F5. `DHT11` Hum.** | Real | `RidgeCV` ($N=15$) | MAE *walk-forward* `1.291 %HR` (sensor $\pm 5\%\,\text{HR}$) |
| **F5. `DHT11` Ocup.** | Real | `RidgeCV` ($N=15$) | MAE *walk-forward* `1.557` pers. (ref. YOLOv8n) |
| **F5. Solar** | Real | Base ($N<6$) | `GROWATT`: acotado operacional verificado |
| **F5. `CO2`/Bomba** | Sim. | Base ($N<6$) | `co2`/`PUMP-01`: aislamiento físico y cotas |
| **F5–F6. ML Caché** | Prueba | Caché + CV | `XGBoost` `399 → 167 ms` (`p95: 229`); `Ridge` `133 ms` (`p95: 173`) |

### 4.1 Reproducibilidad y Artefacto Abierto
El código fuente, `docker-compose.yml` (PostgreSQL 16, EMQX 5.8, FastAPI y Node.js), especificación SDD, modelos IFC de muestra, artefactos `.frag` y la suite `test_system_verification.py` se encuentran disponibles públicamente sin barrera de acceso en `https://github.com/XavierPenaA/bim-gemelo-digital` (licenciamiento abierto institucional tipo MIT en formalización). La suite ejecuta cinco grupos deterministas: (1) PRAGMAs `WAL`/FK, índices compuestos y dialecto PostgreSQL; (2) servicio meteorológico UTC e interpolación sub-horaria; (3) ingesta canónica, exportación incremental Bronce/Plata, hidratación híbrida, *Concept Drift* y anomalías residuales; (4) endpoints REST FastAPI y enmascaramiento de credenciales; y (5) carga histórica CSV de 1 semana (`672` cubos, `1,344` filas idempotentes) con escalado a `XGBoost` y cobertura nominal del 95%.

---

## 5. Discusión y Amenazas a la Validez

La arquitectura desacoplada es transferible a edificaciones con modelos IFC compatibles bajo los contratos definidos. Siguiendo a Runeson y Höst [33], se reconocen cuatro categorías de amenazas:
1. **Constructo:** las métricas de compresión y estabilidad no demuestran calibración metrológica (DHT11 $\pm 2\,^\circ\text{C}$) ni usabilidad (SUS/TAM pendiente).
2. **Interna:** el piloto mezcla sesiones reales ($N=15\text{--}19$ cubos) y simuladores, quedando pendiente evaluar cobertura empírica (*PICP/MPIW*) [32] y comparación frente a persistencia con campaña real continua de $\ge 1$ semana y sensores calibrados.
3. **Externa:** aunque la portabilidad Open-BIM se verificó en cinco modelos IFC propios y públicos, la operación IoT/ML en vivo se evaluó en un único edificio y falta validar la actuación MQTT$\rightarrow$GPIO en lazo físico cerrado.
4. **Operacional:** resta probar concurrencia multiusuario WebGL y activar en producción TLS/SSL (`8883`) sin acceso anónimo en EMQX junto a JWT/SSO.

---

## 6. Conclusiones

Se formuló una metodología constructiva abierta en seis fases y cinco ADRs para aplicaciones web Open-BIM predictivas, demostrada en la Universidad de Cuenca y verificada en portabilidad sobre cinco modelos IFC2X3/IFC4. El prototipo confirma factibilidad arquitectónica (compresión `.frag` hasta `-96.4%`, ingesta dual idempotente, almacenamiento Parquet `-96.1%`, lazo MLOps `24h/60m` y respuestas cacheadas de `133–167 ms`), sentando una base reproducible para futuras evaluaciones longitudinales y de usabilidad.

---

## Declaración de Uso de Inteligencia Artificial Generativa

Durante la ingeniería del prototipo y la edición de este manuscrito, el autor empleó asistentes de modelos de lenguaje en entorno IDE basados en Google Gemini (Antigravity) para generación de código auxiliar bajo contratos OpenAPI, estructuración de pruebas deterministas, refactorización documental y corrección de estilo. El autor validó la ejecución completa del software, comprobó la exactitud de cada cita y métrica reportada, y asume plena responsabilidad por la integridad científica del trabajo.

---

## Referencias

* **[1]** Q. Lu et al., "Developing a Digital Twin at Building and City Levels: Case Study of West Cambridge Campus," *J. Management in Engineering*, vol. 36, no. 3, may. 2020, doi: `10.1061/(ASCE)ME.1943-5479.0000763`.
* **[2]** C. Boje, A. Guerriero, S. Kubicki, y Y. Rezgui, "Towards a semantic Construction Digital Twin: Directions for future research," *Automation in Construction*, vol. 114, p. 103179, 2020.
* **[3]** *ISO 16739-1:2024: Industry Foundation Classes (IFC) — Part 1: Data schema*, ISO, Ginebra, 2024.
* **[4]** M. Grieves y J. Vickers, "Digital twin: Mitigating unpredictable, undesirable emergent behavior in complex systems," en *Transdisciplinary Perspectives on Complex Systems*, Springer, 2017, pp. 85–113.
* **[5]** S. M. E. Sepasgozar, "Differentiating Digital Twin from Digital Shadow: Elucidating a Paradigm Shift to Expedite a Smart, Sustainable Built Environment," *Buildings*, vol. 11, no. 4, p. 151, 2021.
* **[6]** M. Deng, C. C. Menassa, y V. R. Kamat, "From BIM to digital twins: A systematic review of the evolution of intelligent building representations in the AEC-FM industry," *ITcon*, vol. 26, pp. 58–83, 2021.
* **[7]** W. AlBalkhy, D. Karmaoui, L. Ducoulombier, Z. Lafhaj, y T. Linner, "Digital twins in the built environment: Definition, applications, and challenges," *Automation in Construction*, vol. 162, p. 105368, 2024.
* **[8]** S. Tang et al., "A review of building information modeling (BIM) and the internet of things (IoT) devices integration," *Automation in Construction*, vol. 101, pp. 127–139, 2019.
* **[9]** X. Huang et al., "BIM and IoT data fusion: The data process model perspective," *Automation in Construction*, vol. 149, p. 104792, 2023.
* **[10]** P. de Wilde, "Building performance simulation in the brave new world of artificial intelligence and digital twins: A systematic review," *Energy and Buildings*, vol. 292, p. 113171, 2023.
* **[11]** H. H. Hosamo et al., "Digital Twin framework for automated fault source detection and prediction for comfort performance evaluation of existing non-residential Norwegian buildings," *Energy and Buildings*, vol. 281, p. 112732, 2023.
* **[12]** A. R. Hevner, S. T. March, J. Park, y S. Ram, "Design science in information systems research," *MIS Quarterly*, vol. 28, no. 1, pp. 75–105, 2004.
* **[13]** K. Peffers, T. Tuunanen, M. A. Rothenberger, y S. Chatterjee, "A design science research methodology for information systems research," *J. Management Information Systems*, vol. 24, no. 3, pp. 45–77, 2007.
* **[14]** *IEEE Std 1016-2009: IEEE Standard for Information Technology—Systems Design—Software Design Descriptions*, IEEE Computer Society, 2009.
* **[15]** F. Tao, H. Zhang, A. Liu, y A. Y. C. Nee, "Digital Twin in Industry: State-of-the-Art," *IEEE Transactions on Industrial Informatics*, vol. 15, no. 4, pp. 2405–2415, abr. 2019.
* **[16]** *ISO 19650-1:2018: Organization and digitization of information about buildings (BIM)*, ISO, 2018.
* **[17]** *ISO 23247-1:2021: Digital twin framework for manufacturing*, ISO, 2021.
* **[18]** T. W. Kang y Y. Mo, "A comprehensive digital twin framework for building environment monitoring with emphasis on real-time data connectivity and predictability," *Developments in the Built Environment*, vol. 17, p. 100309, 2024.
* **[19]** X. Hu y R. H. Assaad, "A BIM-enabled digital twin framework for real-time indoor environment monitoring and visualization by integrating autonomous robotics, LiDAR-based 3D mobile mapping, IoT sensing, and indoor positioning technologies," *Journal of Building Engineering*, vol. 86, p. 108901, 2024.
* **[20]** S. Ma, K. A. Flanigan, y M. Bergés, "State-of-the-art review and synthesis: A requirement-based roadmap for standardized predictive maintenance automation using digital twin technologies," *Advanced Engineering Informatics*, vol. 62, p. 102800, 2024.
* **[21]** B. Balaji et al., "Brick: Metadata schema for portable smart building applications," *Applied Energy*, vol. 226, pp. 1273–1292, sep. 2018, doi: `10.1016/j.apenergy.2018.02.091`.
* **[22]** *ETSI TS 103 410-3 V2.1.1: SmartM2M; Extension to SAREF; Part 3: Building Domain*, ETSI, oct. 2024.
* **[23]** S. Herlé y J. Blankenbach, "Hypermedia-driven RESTful API for digital twins of the built environment," *Automation in Construction*, vol. 165, p. 105551, 2024.
* **[24]** J. Robles, C. Martín, y M. Díaz, "OpenTwins: An open-source framework for the development of next-gen compositional digital twins," *Computers in Industry*, vol. 152, p. 104007, 2023.
* **[25]** S. Infante, J. Robles, C. Martín, B. Rubio, y M. Díaz, "Distributed digital twins on the open-source OpenTwins framework," *Advanced Engineering Informatics*, vol. 64, p. 102970, 2025.
* **[26]** That Open Company, "That Open Engine: Fragment-based 3D Processing for Open-BIM," 2024. Disponible: https://thatopen.com.
* **[27]** M. Armbrust et al., "Lakehouse: A new generation of open platforms that unify data warehousing and advanced analytics," en *Proc. CIDR*, 2021.
* **[28]** T. Chen y C. Guestrin, "XGBoost: A scalable tree boosting system," en *Proc. ACM SIGKDD*, 2016, pp. 785–794.
* **[29]** A. E. Hoerl y R. W. Kennard, "Ridge regression: Biased estimation for nonorthogonal problems," *Technometrics*, vol. 12, no. 1, pp. 55–67, 1970.
* **[30]** A. N. Angelopoulos y S. Bates, "Conformal prediction: A gentle introduction," *Foundations and Trends in Machine Learning*, vol. 16, no. 4, pp. 494–591, 2023.
* **[31]** J. Gama, I. Žliobaitė, A. Bifet, M. Pechenizkiy, y A. Bouchachia, "A survey on concept drift adaptation," *ACM Computing Surveys*, vol. 46, no. 4, art. 44, pp. 1–37, 2014.
* **[32]** C. Xu y Y. Xie, "Sequential predictive conformal inference for time series," en *Proc. 40th Int. Conf. Machine Learning (ICML)*, PMLR, vol. 202, 2023, pp. 38707–38727.
* **[33]** P. Runeson y M. Höst, "Guidelines for conducting and reporting case study research in software engineering," *Empirical Software Engineering*, vol. 14, no. 2, pp. 131–164, 2009.
* **[34]** M. Piattini, F. García, M. Genero, y F. Ruiz, *Métodos de Investigación en Ingeniería del Software*, Editorial Ra-Ma, Madrid, 2014.
* **[35]** P. Zippenfenig, "Open-Meteo.com Weather API," Zenodo, 2023. Disponible: https://open-meteo.com.
