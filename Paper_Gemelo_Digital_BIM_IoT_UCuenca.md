# Metodología Constructiva Abierta para el Diseño e Implementación de Aplicaciones Web de Gemelos Digitales Predictivos: Caso de Estudio Open-BIM en la Universidad de Cuenca

**Autor:** Xavier Peña  
**Afiliación:** Facultad de Ingeniería, Universidad de Cuenca, Cuenca 010107, Ecuador  
**Correspondencia:** xavier.pena@ucuenca.edu.ec

---

### Resumen
La construcción de aplicaciones web operativas de Gemelo Digital (GD) sobre edificaciones existentes enfrenta desafíos de interoperabilidad, integración de datos y reproducibilidad arquitectónica en entornos sin licencias propietarias. Este artículo presenta una **metodología constructiva abierta en seis fases**, desarrollada bajo *Design Science Research* (DSR) con un enfoque dirigido por especificaciones (*Spec-Driven Development*), documentado en alineación con `IEEE Std 1016-2009` y contratos OpenAPI sobre estándares Open-BIM (`ISO 16739-1`). Se formalizan cinco Decisiones Arquitectónicas de Diseño (**ADR-1 a ADR-5**): (1) compilación WebGL asíncrona `.ifc` $\rightarrow$ `.frag` mediante *FlatBuffers*+zlib; (2) ingesta canónica dual (*streaming* y lotes) con inferencia de unidades; (3) persistencia políglota `OLTP` + *Data Lakehouse Medallón* en Apache Parquet; (4) modelado predictivo adaptativo con cobertura nominal conformal del 95% y MLOps de doble velocidad (24 h / 60 min); y (5) contratos OpenAPI y trazabilidad física QR vinculada al `GlobalId` (*Building-Level Inventory Repository*, BLIR). La plataforma, desplegable localmente, se valida en la Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca y se verifica su portabilidad en cuatro modelos IFC públicos adicionales (IFC2X3/IFC4, arquitectura y MEP), comprimiendo entre `85.3%` y `96.4%` (`102.21 MB` a `3.67 MB` en UCuenca, deserializado en `30.80 ms` med.) con `100%` de conservación de `GlobalId`, reduciendo en `96.1%` la huella de `63,513` lecturas en Parquet Bronce frente a SQLite (`0.547 MB` vs. `13.91 MB`) y sirviendo inferencias cacheadas ($n=100$) con mediana de `133.9–179.3 ms`.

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

Grieves y Vickers [4] y Tao et al. [15] formalizaron la arquitectura ciber-física del GD, mientras Sepasgozar [5] y Deng et al. [6] delimitan su evolución desde la sombra digital al gemelo predictivo. La revisión de **AlBalkhy et al. (2024) [7]** sobre 228 estudios confirma una estructura en cuatro capas, pero revela ambigüedad sobre **cómo construir y mantener** sistemas operativos y escasa implementación en Sudamérica; normas como **ISO 19650-1** [16] e **ISO 23247-1** [17] describen marcos organizacionales. En implementaciones regionales abiertas basadas en estándares destacan los aportes en manufactura e Industria 4.0 de **Rolle et al. (2020) [18]** y **Cabral et al. (2023, 2024) [19], [20]** sobre ISO 23247 con visualización 3D y protocolos industriales, aunque sin abordar modelos IFC arquitectónicos ni inventarios de edificaciones.

En edificaciones recientes (2020–2025) destacan **Lu et al. (2020) [1]** en West Cambridge, **Eneyew et al. (2022) [21]** en fusión multicapa BIM–IoT, **Hosamo et al. (2023) [11]** en confort/FDD, **Kang y Mo (2024) [22]** y **Hu y Assaad (2024) [23]** en monitoreo 3D/IoT, y **Ma et al. (2024, 2025) [24], [25]** integrando BIM, BAS, IA y realidad mixta. Para interoperabilidad BIM–IoT existen ontologías semánticas como **Brick** [26] y **SAREF4BLDG** [27] junto a APIs RESTful (**Herlé y Blankenbach, 2024 [28]**); en software libre, **OpenTwins** (**Robles et al., 2023 [29]**; **Infante et al., 2025 [30]**) orquesta Kafka, Ditto e InfluxDB con visualización Unity/Grafana, pero prescinde de IFC [3] y cuantificación de incertidumbre.

Frente a plataformas comerciales (Autodesk Tandem/APS, Azure Digital Twins), combinar `That Open Engine` (`.frag`) [31], Data Lakehouse Parquet [32], `XGBoost` [33]/`RidgeCV` [34], *Conformal Prediction* [35] y directrices `IEEE Std 1016-2009` [14] permite ensamblar una plataforma basada en componentes abiertos, desplegable localmente y con artefacto públicamente accesible (Tabla 1, donde `—` indica no soportado, `N/R` no reportado y `N/A` no aplicable al dominio).

| Trabajo / Enfoque | Dominio / Aporte | Visor 3D / BIM Web | Trazabilidad Activos | Persistencia Oper./Anal. | Predicción e Incertid. | Control Ciberfísico | Abierto / *On-Premise* |
|---|---|---|---|---|---|---|---|
| **Lu et al. (2020) [1]** | Edif. / Arq. Multi-Nivel | Parcial (BIM/GIS) | N/R | BD Híbrida | Analítica descriptiva | Parcial | N/R |
| **Eneyew et al. (2022) [21]** | Edif. / Arq. BIM–IoT | Parcial (BIM) | — | Cloud/Híbrida | — | — | Parcial |
| **Cabral et al. (2023) [19]** | Ind. / ISO 23247 CNC | Sí (Web/3D CAD) | N/A (Manufactura) | Series/BD | Analítica operativa | Sí (OPC-UA/MTConnect) | Sí |
| **Hosamo et al. (2023) [11]** | Edif. / FDD + Confort ML | Parcial (BIM) | — | BD clásica | ML puntual | — | Parcial |
| **OpenTwins (2023–2025) [29], [30]** | Gen. / Framework Distribuido | — (Unity/glTF) | — | InfluxDB | ML puntual | Sí (Ditto) | Sí |
| **Kang y Mo (2024) [22]** | Edif. / BIM + Monitoreo/ML | Parcial (BIM/3D) | — | BD clásica | ML puntual | Parcial | Parcial |
| **Hu y Assaad (2024) [23]** | Edif. / BIM + Robótica/IoT | Parcial (Web/3D) | Posicionamiento IPS | BD clásica | — | — | N/R |
| **Herlé y Blankenbach (2024) [28]** | Edif. / API Hypermedia BIM-IoT | — (Metadatos) | Sí (REST/GUID) | N/R | — | Parcial (API REST) | Sí |
| **Ma, Flanigan y Bergés (2024) [24]** | Edif. / Roadmap PdM | Conceptual | — | — | Conceptual | Conceptual | N/A |
| **Ma et al. (2025) [25]** | Edif. / BIM+BAS+IA+MR | Sí (3D/MR) | Parcial (BAS) | BD Operacional | IA puntual | Sí (BAS) | Parcial |
| **Cloud Comercial (APS/ADT)** | PaaS Propietario | SVF2 / glTF | Parcial | Cloud propietario | MLOps externo | Sí | No (*Vendor lock-in*) |
| **Esta Propuesta (UCuenca)** | **Edif. / Metodología + App** | **Sí (Open-BIM WebGL)** | **Sí (BLIR-QR + Reversión)** | **Sí (OLTP + Parquet)** | **Sí (Nominal 95% + Drift)** | **Sí (MQTT/WS)** | **Sí (Local + APIs opc.)** |

---

## 3. Metodología Constructiva y Decisiones de Diseño

La metodología prescribe **seis fases constructivas independientes de proveedor** sobre una arquitectura de referencia agnóstica al hardware en cuatro capas (Figura 1); sus principios transferibles y artefactos se resumen en la Tabla 2.

![Arquitectura de referencia en cuatro capas agnóstica al hardware](docs/figuras/fig1_metodologia_arquitectura.png)
*Figura 1. Arquitectura de referencia en cuatro capas (agnóstica al hardware) y trazabilidad de las seis fases constructivas (F1–F6).*

| Fase | Principio Constructivo | Artefacto Verificable |
|---|---|---|
| **F1. Open-BIM WebGL** | Extracción espacial (`IfcSpace`) y serialización binaria asíncrona preservando identidad. | Árbol JSON + binario `.frag` (*FlatBuffers*+zlib). |
| **F2. Trazabilidad BLIR-QR** | Vinculación persistente activo/sensor al `GlobalId` con bitácora reversible. | Catálogo de activos + etiquetas QR y reversión. |
| **F3. Ingesta Dual** | Streaming MQTT/REST + lotes CSV/JSON; separa escalares/booleanos e infiere unidad. | Flujo en vivo + metadatos idempotentes. |
| **F4. Persistencia Dual** | Separación OLTP transaccional e histórico columnar incremental (`15m`/`1h`). | BD operacional + particiones Parquet Bronce/Plata. |
| **F5. Módulo ML** | Series uniformes sin huecos, selección según $N$ e intervalo nominal 95%. | Pronósticos acotados y modelos serializados. |
| **F6. Lazo MLOps** | Auditoría periódica de error y *Concept Drift* [36] desacoplada del reentreno diario. | Error en línea, alertas MQTT y registro ML. |

### 3.1 Decisiones Arquitectónicas de Diseño (ADR-1 a ADR-5)
Cada subsistema responde a una decisión arquitectónica con su respectiva alternativa descartada y compromiso asumido (*trade-off*):
* **ADR-1 (Compilación WebGL `.frag` asíncrona):** En lugar de parsear STEP en el cliente o exportar `glTF` sin semántica, se serializa en binario *FlatBuffers*+zlib con instanciado de geometrías y preservación del `GlobalId` IFC; *trade-off:* requiere un paso previo de conversión por modelo.
* **ADR-2 (Normalizador canónico dual e inferencia de unidades):** Frente a grafos semánticos completos (Brick [26]/SAREF4BLDG [27]) que exigen especialistas RDF/SPARQL, un normalizador ligero JSON/OpenAPI separa magnitudes continuas, booleanos y cargas idempotentes; *trade-off:* sin inferencia ontológica nativa.
* **ADR-3 (Persistencia políglota OLTP + Lakehouse Medallón):** Separa estado transaccional (`WAL`/PostgreSQL 16) de analítica columnar Apache Parquet [32] (Bronce por *watermark* y Plata por *upsert*); *trade-off:* introduce sincronización periódica entre almacenes.
* **ADR-4 (ML adaptativo + MLOps 24 h / 60 min):** Evita el *model thrashing* de reentrenar en cada petición fijando reentreno diario (24 h) y auditoría liviana cada 60 min ante crecimiento $>15\%$ o *Concept Drift* [36]; *trade-off:* detección periódica de cambios cada 60 min ante derivas abruptas.
* **ADR-5 (Contratos SDD y trazabilidad física BLIR-QR):** Acopla especificación tipada OpenAPI alineada con `IEEE Std 1016-2009` [14] con etiquetado QR en sitio (*Building-Level Inventory Repository*, BLIR) vinculado al `GlobalId`; *trade-off:* exige etiquetado físico inicial de recintos y bienes.

### 3.2 Integración del Módulo Predictivo y MLOps (Fases 5 y 6)
Para evitar fallos por desconexiones o arranque en frío sin sobrecargar la operación web, el módulo predictivo aplica cuatro reglas prácticas (Figura 2):

![Flujo simplificado del módulo predictivo adaptativo y MLOps](docs/figuras/fig2_pipeline_ml_conformal.png)
*Figura 2. Flujo simplificado del módulo predictivo adaptativo, control anti-oscilación y mantenimiento MLOps.*

1. **Resolución uniforme y contexto opcional:** Agrupa lecturas en cubos regulares (`15 min` o `1 h`) e interpola linealmente variables externas de una misma fuente (cuando el dominio lo requiere) para evitar saltos horarios y sesgo entrenamiento–inferencia.
2. **Continuidad temporal sin huecos:** Calcula tendencias únicamente dentro de tramos continuos (evitando mezclar lecturas separadas por días de desconexión) y activa armónicos diarios o semanales solo si existe suficiente cobertura horaria o de días.
3. **Selección adaptativa según disponibilidad ($N$):** Emplea línea base estacional anclada con $< 6$ cubos, `RidgeCV` [34] regularizado en etapa piloto (`6–63` cubos) y `XGBoost` [33] con validación temporal cuando $N \ge 64$ cubos.
4. **Cobertura nominal y MLOps sostenible:** Aplica suavizado anti-oscilación, límites físicos e intervalos predictivos con cobertura nominal del 95% vía *Conformal Prediction* [35] ($\hat{q}_{1-\alpha}$ sobre residuos fuera de muestra $n_{\text{cal}}$), reconociendo las restricciones de dependencia temporal [37]. La auditoría cada 60 min sincroniza Parquet y supervisa el error, reentrenando cada 24 h o ante *Concept Drift* [36].

---

## 4. Caso de Estudio: Facultad de Arquitectura — Universidad de Cuenca

Siguiendo a Runeson y Höst [38] y Piattini et al. [39], la metodología se instanció para el edificio principal de la Facultad de Arquitectura y Urbanismo (Cuenca, Ecuador, `UTC-5`) sobre Python 3.12 (FastAPI, SQLAlchemy, PyArrow, Scikit-Learn, XGBoost), React 19 y `That Open Engine`. La Figura 3 muestra recortes reales de los cuatro módulos en operación.

![Capturas reales de los cuatro módulos de la plataforma web](docs/figuras/fig5_capturas_plataforma_real.png)
*Figura 3. Capturas reales de los cuatro módulos de la plataforma web: (a) visor WebGL `.frag`; (b) pronóstico conformal (95% nominal); (c) consola Lakehouse (huella separada de OLTP) y scheduler MLOps (`24h/60m`); y (d) inventario BLIR con préstamos y QR.*

El borde físico real opera sobre **Raspberry Pi 5** con sensor **DHT11** (`temperature`, `humidity`; precisión nominal $\pm 2\,^\circ\text{C}$ y $\pm 5\%\,\text{HR}$), cámara USB (`640×480`) con **OpenCV + YOLOv8n** (`occupancy`) y actuadores GPIO en `DHT11-AULA` por **EMQX 5.8** (MQTT QoS 1), junto al inversor solar `GROWATT-FACULTAD` (HTTPS cada 60 s) y Open-Meteo [40] como conector externo. Para preservar privacidad en aulas, **el procesamiento visual ocurre 100% local sin almacenar video ni rostros**. Un simulador en Python prueba dominios extra (`co2`, `lux`, `PUMP-01`), acumulando `63,513` lecturas mixtas (`63,502` de `DHT11-AULA`, `7` solares y `4` de prueba) consolidadas en $N=15\text{--}19$ cubos contiguos de `15 min`.

### 4.1 Protocolo Experimental, Calibración Conformal y Portabilidad Multi-IFC
Los ensayos se ejecutaron localmente en un equipo Intel Core i5-12450H (`15.7 GB RAM`, Windows 11) bajo solicitud única concurrente, reportando mediana y percentil 95 sobre **100 repeticiones en caché** y **15 en frío**. Los errores MAE/RMSE de `RidgeCV` provienen de validación cronológica *walk-forward* fuera de muestra (con $n_{\text{cal}} = N - \lfloor N/2 \rfloor = 8\text{--}10$ residuos; dado $n_{\text{cal}} < 19$, $\hat{q}_{0.95}$ trunca al máximo residuo OOF, con cota por rangos $n_{\text{cal}}/(n_{\text{cal}}+1) = 88.9\%\text{--}90.9\%$ inferior al 95%, operando así como banda exploratoria con objetivo nominal del 95% sujeta a dependencia temporal [37]).

En F1, `@thatopen/fragments` v3.4.8 serializa geometría instanciada en *FlatBuffers* + *zlib* (`102.21 MB` IFC $\rightarrow$ `12.464 MB` *FlatBuffers* $\rightarrow$ `3.667 MB` `.frag`, frente a prototipos iniciales sin comprimir de `18.4 MB`), preservando `12,042` representaciones, `52,452` muestras y `17,467 GlobalId` totales del edificio con deserialización cliente en **`30.80 ms` de mediana** (`p95: 33.59 ms`). De ese universo geométrico, el extractor espacial selecciona las 23 clases inventariables BLIR (`2,784` elementos en UCuenca, 100% `GlobalId`). La portabilidad se probó en cinco modelos reales y públicos (`IFC2X3`/`IFC4`, arquitectura y MEP):

| Modelo IFC (Procedencia) | Esquema / Disciplina | IFC (MB) | `.frag` (MB) | Reducción | Conv. / Parseo (s) | Pisos / Espacios | Elementos | `GlobalId` |
|---|---|---|---|---|---|---|---|---|
| **UCuenca Fac. Arq.** (Propio) | `IFC2X3` / Arquitectura | 102.21 | 3.67 | **-96.4%** | 15.03 / 3.79 | 5 / 5* | 2,784 | 100% |
| **Revit ARC Building** (Público) | `IFC4` / Arquitectura | 13.01 | 1.92 | -85.3% | 2.87 / 0.31 | 6 / 6* | 115 | 100% |
| **Duplex Apartment** (Público) | `IFC2X3` / Arquitectura | 2.27 | 0.24 | -89.6% | 1.20 / 0.06 | 4 / 21 `IfcSpace` | 101 | 100% |
| **Sample House** (Público) | `IFC4` / Arquitectura | 2.17 | 0.19 | -91.2% | 1.14 / 0.07 | 2 / 4 `IfcSpace` | 10 | 100% |
| **Duplex Electrical** (Público) | `IFC2X3` / Instal. MEP | 1.53 | 0.17 | -88.7% | 1.02 / 0.04 | 3 / 1 `IfcSpace` | 100 | 100% |
| **Total / Rango verificado** | **2 esquemas / 2 discip.** | **1.53–102.21** | **0.17–3.67** | **-85.3% a -96.4%** | **1.02–15.03 s** | **26 `IfcSpace` + 11* (37)** | **3,110** | **3,110/3,110** |

*\*Modelos sin `IfcSpace` explícitos sintetizan un espacio representativo por piso conservando trazabilidad.*

![Demostración de estabilidad numérica e importancia de variables](docs/figuras/fig3_pronostico_conformal_comparativa.png)
*Figura 4. (a) Demostración de estabilidad numérica +6 h con intervalo nominal al 95% (sin ground-truth futuro); (b) top-6 pesos normalizados en `DHT11-AULA` ($|w_j|/\sum_k |w_k|$ sobre predictores estandarizados; suma exacta sin redondeo intermedio: `82.35%`).*

![Eficiencia verificada del prototipo](docs/figuras/fig4_compresion_bim_lakehouse.png)
*Figura 5. Eficiencia verificada: (a) portabilidad `.ifc` $\rightarrow$ `.frag` en 5 modelos; (b) huella histórica Parquet (Bronce+Plata+Oro) frente a SQLite OLTP activo (63,513 filas); y (c) latencia mediana/p95 entre entreno+CV ($n=15$) y caché ($n=100$).*

| Fase / Serie | Origen | Método / Regla | Evidencia Cuantificada |
|---|---|---|---|
| **F1. Deserializ.** | Real | `FlatBuffers` | `12,042` reps / `52,452` mallas; `30.80 ms` (`p95: 33.59`) |
| **F2. BLIR-QR** | Prueba | Traslado/Rev. | `4` activos `GlobalId`, `6` eventos bitácora, `2` reversiones |
| **F3. Ingesta Dual** | Real/Pru. | Batch + MQTT | `1,344` f. 1W (`0` dup.); `4` reglas (`setLight`, `setServo`) |
| **F4. Lakehouse** | Mixto | Parquet (`63,513`) | Bronce `0.547` vs. `13.91 MB` SQLite (**`-96.1%`**); tot. `0.845 MB` |
| **F5. `DHT11` Temp.** | Real | `RidgeCV` ($N=19$) | MAE `0.847` / RMSE `0.949 °C` ($n_{\text{cal}}=10$, $q_{95}=1.481$) |
| **F5. `DHT11` Hum.** | Real | `RidgeCV` ($N=15$) | MAE `1.291` / RMSE `1.762 %HR` ($n_{\text{cal}}=8$, $q_{95}=4.384$) |
| **F5. `DHT11` Ocup.** | Real | `RidgeCV` ($N=15$) | MAE `1.557` / RMSE `1.960` pers. ($n_{\text{cal}}=8$, YOLOv8n) |
| **F5. Solar** | Real | Base ($N<6$) | `GROWATT`: acotado operacional verificado |
| **F5. `CO2`/Bomba** | Sim. | Base ($N<6$) | `co2`/`PUMP-01`: aislamiento físico y cotas |
| **F5–F6. `XGBoost`** | Prueba | $n=15$ / $n=100$ | Frío `416.0 ms` (`p95: 744`) $\rightarrow$ **`133.9 ms`** (`p95: 186.5`) |
| **F5–F6. `RidgeCV`** | Real | $n=15$ / $n=100$ | Frío `249.7 ms` (`p95: 269`) $\rightarrow$ **`179.3 ms`** (`p95: 231.5`) |

### 4.2 Reproducibilidad y Artefacto Públicamente Accesible
El código fuente, `docker-compose.yml` (PostgreSQL 16, EMQX 5.8, FastAPI y Node.js), especificación SDD, modelos IFC de muestra, artefactos `.frag` y la suite `test_system_verification.py` están disponibles sin barrera de acceso en `https://github.com/XavierPenaA/bim-gemelo-digital` (licenciamiento abierto institucional sujeto a aprobación formal). La suite ejecuta cinco grupos deterministas: (1) PRAGMAs `WAL`/FK, índices compuestos y dialecto PostgreSQL; (2) servicio meteorológico UTC e interpolación sub-horaria; (3) ingesta canónica, exportación incremental Bronce/Plata, hidratación híbrida, *Concept Drift* y anomalías residuales; (4) endpoints REST FastAPI y enmascaramiento de credenciales; y (5) carga CSV de 1 semana (`672` cubos, `1,344` filas idempotentes) con escalado a `XGBoost` y cobertura nominal del 95%.

---

## 5. Discusión y Amenazas a la Validez

Siguiendo a Runeson y Höst [38], se reconocen cuatro categorías de amenazas:
1. **Constructo:** compresión y estabilidad numérica no equivalen a calibración metrológica (DHT11 $\pm 2\,^\circ\text{C}$) ni usabilidad (SUS/TAM pendiente).
2. **Interna:** el piloto mezcla sesiones reales ($N=15\text{--}19$) y simuladores, por lo que queda pendiente evaluar cobertura empírica (*PICP/MPIW*) [37] y comparación contra persistencia con campaña real continua de $\ge 1$ semana y sensores calibrados.
3. **Externa:** aunque la portabilidad del conversor BIM se verificó en cinco modelos IFC2X3/IFC4, la operación completa IoT/ML se evaluó en un único edificio y falta validar la actuación MQTT$\rightarrow$GPIO en lazo físico cerrado.
4. **Operacional:** resta perfilar FPS WebGL multiusuario en navegador y activar en producción TLS/SSL (`8883`) sin acceso anónimo en EMQX junto a JWT/SSO.

---

## 6. Conclusiones

Se formuló una metodología constructiva abierta en seis fases y cinco ADRs para aplicaciones web Open-BIM predictivas, demostrada en la Universidad de Cuenca y verificada en portabilidad sobre cinco modelos IFC2X3/IFC4. El prototipo confirma factibilidad arquitectónica (compresión `.frag` hasta `-96.4%` y deserialización en `30.80 ms`, ingesta dual idempotente, almacenamiento Parquet `-96.1%`, lazo MLOps `24h/60m` y latencias cacheadas $n=100$ de `133.9–179.3 ms`), sentando una base reproducible para evaluaciones longitudinales y de control físico.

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
* **[18]** R. P. Rolle, V. de O. Martucci, y E. P. Godoy, "Architecture for Digital Twin Implementation Focusing on Industry 4.0," *IEEE Latin America Transactions*, vol. 18, no. 5, pp. 889–898, may. 2020, doi: `10.1109/TLA.2020.9082917`.
* **[19]** J. V. A. Cabral, E. A. R. Gasca, y A. J. Alvares, "Digital Twin Implementation for Machining Center Based on ISO 23247 Standard," *IEEE Latin America Transactions*, vol. 21, no. 5, pp. 628–635, may. 2023, doi: `10.1109/TLA.2023.10130834`.
* **[20]** J. V. A. Cabral, A. J. Alvares, y G. C. de Carvalho, "Digital Twin Implementation for Additive Manufacturing Robotic Cell Based on ISO 23247 Standard," *IEEE Latin America Transactions*, vol. 22, no. 8, pp. 651–658, ago. 2024, doi: `10.1109/TLA.2024.10620386`.
* **[21]** D. D. Eneyew, M. A. M. Capretz, y G. T. Bitsuamlak, "Toward Smart-Building Digital Twins: BIM and IoT Data Integration," *IEEE Access*, vol. 10, pp. 130487–130506, 2022, doi: `10.1109/ACCESS.2022.3229370`.
* **[22]** T. W. Kang y Y. Mo, "A comprehensive digital twin framework for building environment monitoring with emphasis on real-time data connectivity and predictability," *Developments in the Built Environment*, vol. 17, p. 100309, 2024.
* **[23]** X. Hu y R. H. Assaad, "A BIM-enabled digital twin framework for real-time indoor environment monitoring and visualization by integrating autonomous robotics, LiDAR-based 3D mobile mapping, IoT sensing, and indoor positioning technologies," *Journal of Building Engineering*, vol. 86, p. 108901, 2024.
* **[24]** S. Ma, K. A. Flanigan, y M. Bergés, "State-of-the-art review and synthesis: A requirement-based roadmap for standardized predictive maintenance automation using digital twin technologies," *Advanced Engineering Informatics*, vol. 62, p. 102800, 2024.
* **[25]** T. Ma et al., "Digital twin for 3D interactive building operations: Integrating BIM, IoT-enabled building automation systems, AI, and mixed reality," *Automation in Construction*, vol. 176, p. 106277, ago. 2025, doi: `10.1016/j.autcon.2025.106277`.
* **[26]** B. Balaji et al., "Brick: Metadata schema for portable smart building applications," *Applied Energy*, vol. 226, pp. 1273–1292, sep. 2018, doi: `10.1016/j.apenergy.2018.02.091`.
* **[27]** *ETSI TS 103 410-3 V2.1.1: SmartM2M; Extension to SAREF; Part 3: Building Domain*, ETSI, oct. 2024.
* **[28]** S. Herlé y J. Blankenbach, "Hypermedia-driven RESTful API for digital twins of the built environment," *Automation in Construction*, vol. 165, p. 105551, 2024.
* **[29]** J. Robles, C. Martín, y M. Díaz, "OpenTwins: An open-source framework for the development of next-gen compositional digital twins," *Computers in Industry*, vol. 152, p. 104007, 2023.
* **[30]** S. Infante, J. Robles, C. Martín, B. Rubio, y M. Díaz, "Distributed digital twins on the open-source OpenTwins framework," *Advanced Engineering Informatics*, vol. 64, p. 102970, 2025.
* **[31]** That Open Company, "That Open Engine: Fragment-based 3D Processing for Open-BIM," 2024. Disponible: https://thatopen.com.
* **[32]** M. Armbrust et al., "Lakehouse: A new generation of open platforms that unify data warehousing and advanced analytics," en *Proc. CIDR*, 2021.
* **[33]** T. Chen y C. Guestrin, "XGBoost: A scalable tree boosting system," en *Proc. ACM SIGKDD*, 2016, pp. 785–794.
* **[34]** A. E. Hoerl y R. W. Kennard, "Ridge regression: Biased estimation for nonorthogonal problems," *Technometrics*, vol. 12, no. 1, pp. 55–67, 1970.
* **[35]** A. N. Angelopoulos y S. Bates, "Conformal prediction: A gentle introduction," *Foundations and Trends in Machine Learning*, vol. 16, no. 4, pp. 494–591, 2023.
* **[36]** J. Gama, I. Žliobaitė, A. Bifet, M. Pechenizkiy, y A. Bouchachia, "A survey on concept drift adaptation," *ACM Computing Surveys*, vol. 46, no. 4, art. 44, pp. 1–37, 2014.
* **[37]** C. Xu y Y. Xie, "Sequential predictive conformal inference for time series," en *Proc. 40th Int. Conf. Machine Learning (ICML)*, PMLR, vol. 202, 2023, pp. 38707–38727.
* **[38]** P. Runeson y M. Höst, "Guidelines for conducting and reporting case study research in software engineering," *Empirical Software Engineering*, vol. 14, no. 2, pp. 131–164, 2009.
* **[39]** M. Piattini, F. García, M. Genero, y F. Ruiz, *Métodos de Investigación en Ingeniería del Software*, Editorial Ra-Ma, Madrid, 2014.
* **[40]** P. Zippenfenig, "Open-Meteo.com Weather API," Zenodo, 2023. Disponible: https://open-meteo.com.
