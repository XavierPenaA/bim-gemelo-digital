# Documentación Final de Entrega del Proyecto
## Gemelo Digital Predictivo Open-BIM + IoT — Facultad de Arquitectura y Urbanismo, Universidad de Cuenca

> **Versión:** Entrega Final (`commit 25cb0af` base, rama `main`)  
> **Fecha de consolidación:** 30 de diciembre de 2026  
> **Repositorio público:** `https://github.com/XavierPenaA/bim-gemelo-digital`  
> **Autores del manuscrito IEEE LATAM:** Xavier Peña, Pedro Garrido y Priscila Cedillo (Ph.D.)  
> **Manuscrito principal:** `paper_gemelo_digital_ucuenca_IEEE_LATAM.pdf` (8 páginas, 35 referencias verificadas, 5 tablas, 5 figuras)

---

## 1. Resumen Ejecutivo y Propósito

Este documento consolida de forma integral **la arquitectura, el software, el hardware de borde, la campaña real de campo de 7 días, las pruebas de portabilidad Open-BIM, los resultados experimentales y el estado del manuscrito científico** del proyecto *Gemelo Digital Predictivo Open-BIM + IoT* desarrollado para el edificio principal de la Facultad de Arquitectura y Urbanismo de la Universidad de Cuenca (Cuenca, Ecuador, `UTC-5`).

El objetivo del proyecto es demostrar **cómo construir, operar y reproducir** una aplicación web completa de Gemelo Digital predictivo sobre estándares abiertos (**sin *vendor lock-in***), integrable localmente y verificable de principio a fin.

### Principales logros verificados
- **Compresión geométrica Open-BIM:** reducción de **85.3% a 96.4%** en 5 modelos `IFC2X3`/`IFC4` (arquitectura y MEP). En UCuenca: **`102.21 MB → 3.67 MB (-96.4%)`**, deserializado en **`30.80 ms`** mediana (`p95: 33.59 ms`).
- **Preservación de identidad BIM:** **`3,110 / 3,110` (`100%`)** elementos inventariables BLIR con `GlobalId` preservado en los 5 modelos (`17,467` `GlobalId` totales en el `.frag` de UCuenca).
- **Campaña real continua de 7 días (sin datos simulados):** **`9,986` capturas por minuto** (`166.84 h / 6.95 días`, del `11` al `18` de diciembre de 2026), **`38,407` mediciones escalares** (más `39,944` registros booleanos de actuadores = `78,351` filas totales en SQLite) y **`669` intervalos contiguos de 15 min** sin huecos vacíos.
- **Eficiencia de almacenamiento columnar (Apache Parquet):** en las `38,407` mediciones escalares reales, SQLite indexado ocupa **`4.562 MB`** frente a **`0.124 MB`** en Parquet Bronce (**`-97.3%`**) y **`0.015 MB`** en Parquet Plata 15 min.
- **Desempeño predictivo fuera de muestra (`+6 h` vs. persistencia):**
  - Temperatura (`XGBoost`): **`-73.2%` MAE** (`0.124` vs. `0.462 °C`, `PICP 91.5%`).
  - Humedad (`XGBoost`): **`-36.9%` MAE** (`0.889` vs. `1.408 %HR`, `PICP 66.7%` por cambio térmico el día 18).
  - Ocupación (`XGBoost`): **`-42.5%` MAE** (`0.334` vs. `0.581 pers.`, `PICP 91.5%`).
  - Potencia solar (`RidgeCV`): **`-89.5%` MAE** (`1.269` vs. `12.099 kW`, `PICP 94.1%`).
- **Latencias reales (`n=15` frío / `n=100` caché sobre `669` intervalos reales):** `XGBoost` entreno+CV **`330.8 ms`** (`p95: 1,075.5 ms`) → caché **`147.4 ms`** (`p95: 185.4 ms`); `RidgeCV` caché **`179.3 ms`**. Ciclo completo MLOps: **`0.76 s`**.
- **Base de datos limpia:** `prototipo/backend/bim_iot.db` quedó **limpia de sensores simulados** (`PUMP-01`, `co2`, `lux` eliminados) y cargada únicamente con la campaña real (`DHT11-AULA` + `GROWATT-FACULTAD`).

---

## 2. Arquitectura del Sistema y Flujo de Datos

La solución sigue una **arquitectura de referencia en cuatro capas** agnóstica al hardware:

```mermaid
flowchart TB
    subgraph C1["Capa 1 · Borde Físico IoT, Inversores y QR en Sitio"]
        RPI["Raspberry Pi 5\nDHT11 (GPIO 4) · 3 LEDs + Alarma (GPIO 18)\nYOLOv8n local (solo conteo)"]
        GRW["Inversores Growatt (5)\nConsulta HTTPS cada 300 s"]
        QR["Etiquetas QR físicas\n(vinculadas a GlobalId IFC)"]
    end

    subgraph C2["Capa 2 · Ingesta Canónica y Mensajería"]
        MQTT["Bróker MQTT configurable\n(EMQX 5.8 en Docker · QoS 1)\nJSON + ISO 8601 UTC"]
        API["Normalizador REST / OpenAPI\n+ Evaluación de reglas y WebSocket"]
    end

    subgraph C3["Capa 3 · Persistencia Políglota y Analítica"]
        OLTP["OLTP Relacional\nSQLite WAL / PostgreSQL 16"]
        LAKE["Data Lakehouse Medallón\nApache Parquet (Snappy)\nBronce · Plata · Oro"]
        ML["Motor Predictivo & MLOps\nBase / RidgeCV / XGBoost\nConformal 95% · 24h / 60m"]
    end

    subgraph C4["Capa 4 · Aplicación Web Open-BIM (React 19)"]
        BIM["Visor WebGL (.frag)\nThat Open Engine"]
        BI["Tablero Conformal,\nLakehouse & MLOps"]
        BLIR["Inventario BLIR-QR\ncon bitácora reversible"]
    end

    RPI -- "MQTT uplink (60 s) / downlink" --> MQTT
    RPI -. "Respaldo duradero local" .-> JSONL[("JSONL en disco")]
    GRW -- "HTTPS / REST JSON" --> API
    MQTT --> API
    API --> OLTP
    OLTP -- "Watermark incremental" --> LAKE
    LAKE --> ML
    OLTP --> ML
    API -- "REST/OpenAPI + WebSocket" --> C4
    QR -. "Escaneo móvil (GlobalId)" .-> BLIR
```

### Estándares, protocolos y formatos por capa
| Capa / salto | Estándar / protocolo | Función en el sistema |
| :--- | :--- | :--- |
| Modelo BIM | `ISO 16739-1:2024` (`IFC`) | Geometría, jerarquía `IfcSpace` e identidad `GlobalId`. |
| Visor WebGL | `FlatBuffers` + `zlib` | Formato binario `.frag` instanciado en cliente (`@thatopen/fragments`). |
| Borde ↔ bróker | `MQTT` (`QoS 1`) + `JSON` | Telemetría (*uplink*) y comandos de actuación (*downlink*). |
| Energía y clima | `HTTPS` + REST/JSON | Consulta de inversores Growatt (`300 s`) y clima Open-Meteo (`UTC`). |
| Tiempo real | `WebSocket` + `ISO 8601 UTC` | Actualizaciones instantáneas en la interfaz web. |
| API web | `HTTP/REST` + OpenAPI | Contratos tipados entre `React 19` y `FastAPI`. |
| Histórico analítico | Apache Parquet (`Snappy`) | Capas Bronce (crudos), Plata (`15m`/`1h`) y Oro (`feature store`). |
| Diseño de software | `IEEE Std 1016-2009` | Directrices documentales (*Inactive-Reserved*) para SDD y ADRs. |

---

## 3. Aportes del Equipo y Mapa de Documentación

### Aportes por integrante (enfoque transparente)
- **Xavier Peña (Facultad de Ingeniería, UCuenca):** diseño metodológico (DSR + SDD), 5 decisiones arquitectónicas (ADR-1 a ADR-5), implementación backend (`FastAPI`, `SQLAlchemy`, Lakehouse Parquet Medallón, motor `RidgeCV`/`XGBoost`/Conformal y lazo MLOps `24h/60m`), frontend web (`React 19` + `That Open Engine .frag` + inventario `BLIR-QR`), benchmarking multi-IFC y redacción/maquetación del manuscrito IEEE LATAM.
- **Pedro Garrido (Facultad de Ingeniería, UCuenca):** implementación y operación del nodo físico de borde en **Raspberry Pi 5**, adquisición de sensores (`DHT11`, `GPIO 4`), gestión de actuadores (`3 LEDs`, `3 pulsadores`, alarma `GPIO 18`), conteo de ocupación local (`YOLOv8n`), publicación `MQTT` (`paho-mqtt`), respaldo local `JSONL` y despliegue de la campaña real de campo (`gemelosinenv/DT/`).
- **Priscila Cedillo, Ph.D. (Profesora Titular, Departamento de Ciencias de la Computación, UCuenca):** dirección metodológica y revisión editorial/estructural del artículo (regla de frases cortas ≤ 3 líneas, estructura en reloj de arena del Abstract e Introducción, tono académico formal, rigor en normas ISO/IEEE y revisión de referencias).

### Mapa de archivos clave del repositorio
```text
bim-gemelo-digital/
├── README.md                                  # Guía rápida del repositorio
├── docker-compose.yml                         # Orquestación local (PostgreSQL 16, EMQX 5.8, API, web)
├── DOCUMENTACION_ENTREGA_FINAL_PROYECTO.md    # Este documento maestro de entrega
├── DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md  # Especificación SDD (alineada con IEEE Std 1016-2009)
├── MANUAL_SISTEMA_COMPLETO_BIM_IOT.md         # Manual técnico detallado del sistema
├── BOSQUEJO_Y_ARTEFACTOS_PAPER.md             # Trazabilidad de artefactos y checklist del paper
├── paper_gemelo_digital_ucuenca_IEEE_LATAM.tex # Manuscrito principal (8 pp., 35 refs)
├── paper_gemelo_digital_ucuenca_IEEE_LATAM.pdf # PDF final compilado (0 errores, 0 warnings)
├── paper_gemelo_digital_ucuenca.tex/.pdf      # Versión corta previa (6 pp., archivo histórico)
├── Paper_Gemelo_Digital_BIM_IoT_UCuenca.md    # Espejo Markdown previo
├── docs/
│   ├── INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md
│   └── figuras/
│       ├── generate_paper_figures.py          # Script reproducible de las 5 figuras (PDF + PNG 300 DPI)
│       ├── fig1_metodologia_arquitectura.*    # Fig. 1 · Arquitectura 4 capas (-97.3%)
│       ├── fig2_pipeline_ml_conformal.*       # Fig. 2 · Flujo predictivo y MLOps (intervalos)
│       ├── fig5_capturas_plataforma_real.*    # Fig. 3 · Capturas reales en vivo (7 días)
│       ├── fig3_pronostico_conformal_comparativa.* # Fig. 4 · Ground-truth real + ganancia +6 h
│       ├── fig4_compresion_bim_lakehouse.*    # Fig. 5 · Portabilidad + huella 7d + latencias reales
│       └── capturas/cap1..cap4_*.png          # Capturas fuente de la interfaz web
└── prototipo/
    ├── backend/
    │   ├── main.py                            # API FastAPI + WebSocket + scheduler MLOps
    │   ├── database.py / db_models.py / schemas.py
    │   ├── unified_ingestion.py               # Normalizador canónico dual (streaming + lotes)
    │   ├── data_lake_manager.py               # Lakehouse Medallón Parquet (Bronce/Plata/Oro)
    │   ├── analytics_engine.py                # Base / RidgeCV / XGBoost / Conformal / Drift
    │   ├── weather_service.py                 # Servicio Open-Meteo UTC + interpolación lineal
    │   ├── mqtt_client.py / thingsboard_client.py
    │   ├── parse_ifc_helper.py                # Extractor espacial IfcSpace + GlobalId
    │   ├── models/                            # Modelos .frag compilados y muestras IFC
    │   └── tests/test_system_verification.py  # Suite determinista E2E (5 grupos)
    └── frontend/                              # App web React 19 + Vite + That Open Engine
```

> **Seguridad (`.gitignore`):** la carpeta local de campaña `gemelosinenv/` (contiene `.env`, `.ap_private_key`, `.ap_identity_key`, pesos `yolov8n.pt` y `.jsonl` crudos), los archivos `*.7z`, respaldos `*.bak`, fotos de WhatsApp y PDFs de referencia están **excluidos de Git** para evitar filtrar claves o binarios pesados.

---

## 4. Las 5 Decisiones Arquitectónicas (ADR-1 a ADR-5)

| ADR | Decisión | Alternativa descartada | Compromiso asumido |
| :--- | :--- | :--- | :--- |
| **ADR-1** | Compilación asíncrona `.ifc → .frag` (`FlatBuffers + zlib`, `InstancedMesh`) | Parsear STEP en cliente o exportar `glTF` sin semántica | Requiere una conversión previa por cada modelo IFC nuevo. |
| **ADR-2** | Normalizador canónico dual JSON/OpenAPI con inferencia de unidades | Grafos RDF/SPARQL completos (Brick/SAREF4BLDG) desde el día 1 | Sin inferencia ontológica nativa sobre relaciones semánticas complejas. |
| **ADR-3** | Persistencia políglota (`SQLite WAL`/`PostgreSQL 16` + Parquet Medallón) | Base relacional única o nube propietaria | Requiere sincronización incremental periódica entre almacenes. |
| **ADR-4** | Caché ML `24 h` + auditoría horaria `60 min` (*Concept Drift* `RMSE > 1.6×` o crecimiento `>15%`) | Reentrenar en cada petición HTTP (*model thrashing*) | Detección periódica de cambios en ventanas de `60 min`. |
| **ADR-5** | Contratos SDD (`IEEE Std 1016-2009` / OpenAPI) + trazabilidad `BLIR-QR` por `GlobalId` | Inventario manual desconectado del modelo 3D | Requiere etiquetado QR físico inicial y disciplina de escaneo. |

---

## 5. Detalle Técnico de la Campaña Real de 7 Días

- **Origen de datos:** `gemelosinenv/DT/datos_semana_v7/*.jsonl` (excluidos de Git; respaldo local).
- **Ventana temporal:** `2026-12-11 10:43:41` → `2026-12-18 09:34:05` (`UTC-5`), equivalente a **`166.84 h` (`6.95 días`)**.
- **Volumen:** **`9,986` capturas únicas de 1 min**, **`38,407` mediciones escalares** (`temperature`, `humidity`, `occupancy`, `total_power_w`), **`39,944` registros booleanos** (`light_1/2/3_status`, `alarm_status`), **`669` intervalos contiguos de 15 min** (0 huecos vacíos).
- **Disponibilidad por variable:**
  - `temperature` (`DHT11`, `°C`): `9,985 / 9,986` (**`99.99%`**), rango `18.9–24.9 °C`.
  - `humidity` (`DHT11`, `%HR`): `9,985 / 9,986` (**`99.99%`**), rango `48–60 %HR`.
  - `occupancy` (`YOLOv8n` local, `personas`): `9,986 / 9,986` (**`100.00%`**), rango `0–6 personas`.
  - `total_power_w` (`4` inversores Growatt activos): `8,451 / 9,986` (**`84.63%`**), rango `0–61.65 kW` (`572/669` intervalos; caída parcial el día 17).
- **Conmutaciones reales en actuadores locales:** `led_1` (`6`), `led_2` (`2`), `led_3` (`4`), `alarm_status` (`22`) — total **`34` transiciones**.
- **Privacidad en aula:** la cámara USB procesa `YOLOv8n` **100% en la Raspberry Pi 5**; no se graba video ni se transmiten imágenes ni rasgos faciales, solo el conteo entero.

### Resultados fuera de muestra (Días 1–4 entreno `384` / Día 5 calibración `96` / Días 6–7 prueba `189`)
| Variable | Horizonte | Persistencia (MAE/RMSE) | `RidgeCV` (MAE/RMSE) | `XGBoost` (MAE/RMSE) | `PICP / MPIW` (mejor MAE) |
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

*\*Subcobertura en humedad `+6 h` explicada por un cambio brusco de régimen térmico en la madrugada del día 18.*

---

## 6. Portabilidad Open-BIM Verificada (5 Modelos)

| Modelo IFC (procedencia) | Esquema / disciplina | IFC (MB) | `.frag` (MB) | Reducción | Conv. / parseo (s) | Pisos / espacios | Elementos | `GlobalId` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| UCuenca Fac. Arq. (propio) | `IFC2X3` / arquitectura | `102.21` | `3.67` | **`-96.4%`** | `15.03 / 3.79` | `5 / 5*` | `2,784` | `100%` |
| Revit ARC Building (público) | `IFC4` / arquitectura | `13.01` | `1.92` | `-85.3%` | `2.87 / 0.31` | `6 / 6*` | `115` | `100%` |
| Duplex Apartment (público) | `IFC2X3` / arquitectura | `2.27` | `0.24` | `-89.6%` | `1.20 / 0.06` | `4 / 21 IfcSpace` | `101` | `100%` |
| Sample House (público) | `IFC4` / arquitectura | `2.17` | `0.19` | `-91.2%` | `1.14 / 0.07` | `2 / 4 IfcSpace` | `10` | `100%` |
| Duplex Electrical (público) | `IFC2X3` / instal. MEP | `1.53` | `0.17` | `-88.7%` | `1.02 / 0.04` | `3 / 1 IfcSpace` | `100` | `100%` |
| **Total / rango** | **2 esquemas / 2 discip.** | **`1.53–102.21`** | **`0.17–3.67`** | **`-85.3% a -96.4%`** | **`1.02–15.03 s`** | **`26 IfcSpace + 11* (37)`** | **`3,110`** | **`3,110 / 3,110`** |

*\*Los modelos sin entidades `IfcSpace` explícitas generan un espacio representativo por cada `IfcBuildingStorey`.*

---

## 7. Guía Rápida de Despliegue y Reproducibilidad

### Opción A — Desarrollo local (sin Docker)
```powershell
# 1. Backend FastAPI (puerto 8000)
cd prototipo\backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000

# 2. Frontend React 19 / Vite (puerto 5173)
cd prototipo\frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```
- **Interfaz web:** `http://127.0.0.1:5173/`
- **Documentación OpenAPI (Swagger):** `http://127.0.0.1:8000/docs`

### Opción B — Contenedores (`docker-compose.yml`)
Levanta **PostgreSQL 16**, **EMQX 5.8** (bróker MQTT privado en `1883` + dashboard), **Backend FastAPI** y **Frontend web**:
```bash
docker compose up --build -d
```

### Suite de verificación determinista (`5` grupos)
```powershell
python prototipo\backend\tests\test_system_verification.py
```
Verifica: (1) PRAGMAs SQLite `WAL`/FK y motor PostgreSQL; (2) servicio meteorológico UTC e interpolación lineal; (3) ingesta canónica, exportación incremental Parquet Bronce/Plata, hidratación híbrida y *Concept Drift*; (4) contratos REST FastAPI y enmascaramiento de credenciales; (5) carga semanal de 672 intervalos con escalado a `XGBoost` y cobertura nominal del 95%.

### Regeneración de figuras y compilación del paper
```powershell
# Regenerar las 5 figuras (PDF vectorial + PNG 300 DPI)
python docs\figuras\generate_paper_figures.py

# Compilar el manuscrito IEEE LATAM (2 pasadas)
pdflatex -interaction=nonstopmode paper_gemelo_digital_ucuenca_IEEE_LATAM.tex
pdflatex -interaction=nonstopmode paper_gemelo_digital_ucuenca_IEEE_LATAM.tex
```

---

## 8. Estado del Manuscrito IEEE LATAM y Checklist Final

- **Archivo fuente / PDF:** `paper_gemelo_digital_ucuenca_IEEE_LATAM.tex` / `.pdf`.
- **Extensión y compilación:** **8 páginas** (rango IEEE LATAM: 6–9 pp.), **0 errores**, **0 warnings**.
- **Estructura y estilo:**
  - *Abstract* en inglés (174–180 palabras aprox., límite 250), frases cortas (≤ 3 líneas de columna).
  - Introducción en reloj de arena (contexto amplio → BIM/GD → dificultades → brecha → contribución con DSR/SDD/ISO/IEEE).
  - Nueva subsección `II-A. Conceptos Fundamentales` (marco conceptual) + `II-B. Trabajos Relacionados`.
  - Nueva subsección `IV-A. Construcción de la Aplicación Web y Comunicación de Borde` + **Tabla III** de estándares/protocolos por capa.
  - Orden estricto de tablas (`Tabla I → II → III → IV → V`) y figuras (`Fig. 1 → 2 → 3 → 4 → 5`).
  - **Referencias (`[1]–[35]`):** `100%` verificadas, orden estricto sin saltos (`29` acceso abierto/PDF gratuito + `2` PDFs completos en la carpeta local de SLR + `4` normas oficiales ISO/IEEE). Eliminadas las 5 referencias de pago no disponibles localmente (`Tang 2019`, `Tao 2019`, `Hu & Assaad 2024`, `Ma 2025`, `Genero/Ra-Ma 2014`).
  - Errores bibliográficos corregidos en `[1]` (`Lu et al. 2020`), `[14]` (`ISO 19650-1`), `[20]` (`Cabral et al. 2024`) y DOI oficial en `[40 → 35]` (`Open-Meteo: 10.5281/zenodo.7970649`).

### Pendientes administrativos antes del envío final a ScholarOne
- [ ] Completar **correo electrónico y biografía breve de Pedro Garrido** (líneas `\thanks` y `\begin{IEEEbiographynophoto}{Pedro Garrido}` del `.tex`).
- [ ] Verificar en **ventana de incógnito** que `https://github.com/XavierPenaA/bim-gemelo-digital` esté accesible públicamente.
- [ ] Definir con la Ph.D. Priscila Cedillo el **licenciamiento institucional** (p. ej. archivo `LICENSE` MIT en GitHub) y el uso de fotografías de autores según las instrucciones vigentes de la revista.
- [ ] Revisar si en la entrega se desea sincronizar también `paper_gemelo_digital_ucuenca.tex` (6 pp.) o dejar solo la versión oficial de **IEEE LATAM**.
- [ ] Como trabajo futuro experimental (ya declarado en Amenazas a la Validez): campaña con sensores calibrados (`BME280`/`SHT31`), recalibración conformal adaptativa, prueba dedicada de control remoto en lazo cerrado (`MQTT → GPIO`), encuestas de usabilidad `SUS/TAM`, perfilado FPS WebGL multiusuario y `TLS/SSL` (`8883`) + `JWT/SSO` en producción.
