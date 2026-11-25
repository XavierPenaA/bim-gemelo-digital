# MANUAL INTEGRAL DEL SISTEMA: GEMELO DIGITAL BIOCLIMÁTICO BIM + IOT + DATA LAKEHOUSE PREDICTIVO

**Proyecto de Investigación Aplicada:** Plataforma de Gemelo Digital basada en Estándares Open-BIM, IoT y Machine Learning para Edificaciones Universitarias  
**Entorno de Aplicación:** Facultad de Arquitectura y Urbanismo — Universidad de Cuenca, Ecuador  
**Directores de Investigación:** Dr. Raúl Ortiz Gaona, Dra. Priscila Cedillo  
**Versión de la Plataforma:** 1.4.0 (Release SOTA Verificado)  
**Fecha de Publicación:** Noviembre 2026  

---

## TABLA DE CONTENIDOS

1. [Visión General y Arquitectura de Tres Capas (3-Tier)](#1-visión-general-y-arquitectura-de-tres-capas)
2. [Gestión 1: Modelos BIM y Visualización Espacial 3D (Open-BIM)](#2-gestión-1-modelos-bim-y-visualización-espacial-3d-open-bim)
3. [Gestión 2: Dispositivos IoT, Sensores y Vinculación Semántica (Live Binding)](#3-gestión-2-dispositivos-iot-sensores-y-vinculación-semántica-live-binding)
4. [Gestión 3: Ingesta de Telemetría y Streaming en Tiempo Real (WebSockets)](#4-gestión-3-ingesta-de-telemetría-y-streaming-en-tiempo-real-websockets)
5. [Gestión 4: Motor de Reglas, Automatizaciones y Mantenimiento Predictivo](#5-gestión-4-motor-de-reglas-automatizaciones-y-mantenimiento-predictivo)
6. [Gestión 5: Tableros de Analítica Dinámica & Consultas BI](#6-gestión-5-tableros-de-analítica-dinámica--consultas-bi)
7. [Gestión 6: Data Lakehouse Medallón (Apache Parquet SOTA)](#7-gestión-6-data-lakehouse-medallón-apache-parquet-sota)
8. [Gestión 7: Sistema Predictivo ML, Explicación Matemática y MLOps](#8-gestión-7-sistema-predictivo-ml-explicación-matemática-y-mlops)
9. [Gestión 8: Gestión de Activos BIM y Línea de Tiempo Histórica](#9-gestión-8-gestión-de-activos-bim-y-línea-de-tiempo-histórica)
10. [Guía de Despliegue y Ejecución Paso a Paso](#10-guía-de-despliegue-y-ejecución-paso-a-paso)
11. [Catálogo Maestro de Endpoints de la API REST](#11-catálogo-maestro-de-endpoints-de-la-api-rest)

---

## 1. VISIÓN GENERAL Y ARQUITECTURA DE TRES CAPAS

La plataforma implementa un **Gemelo Digital de Nivel 4 (Predictivo y Prescriptivo)** diseñado para monitorear, predecir y optimizar el desempeño bioclimático, el confort térmico y la eficiencia energética de las edificaciones del campus.

Para evitar la degradación de rendimiento típica de bases de datos relacionales saturadas por telemetría IoT de alta frecuencia, la plataforma desacopla la persistencia en **dos subsistemas complementarios**:
1. **Capa Transaccional OLTP (SQLite WAL / PostgreSQL 16):** Gestiona la metadata del edificio, configuración de sensores, activos (`BLIR`), reglas de automatización, pronósticos y registro MLOps. *(Nota: el esquema `users` para autenticación JWT/RBAC está provisto en BD para despliegue institucional futuro; el prototipo actual opera sin muro de login obligatorio).*
2. **Capa Analítica OLAP / Data Lakehouse Medallón (Apache Parquet Snappy):** Exporta incrementalmente por *watermark* las series temporales hacia particiones `year=YYYY/month=MM` en Bronce, cubos `15min`/`1h` en Plata y matrices de características en Oro. Sobre `46,385` registros activos, la Capa Bronce ocupa `0.406 MB` frente a `9.14 MB` de SQLite (`95.6%` menos espacio en disco).

```
                              ARQUITECTURA INTEGRAL DEL SISTEMA
                              
  [Dispositivos Físicos IoT]   [Simulador Edge Raspberry]   [Open-Meteo Cuenca API]
        (DHT11, CO2, Aforo)     (gemelo_digital_raspberry)     (Clima y Radiación)
                │                           │                          │
                ▼                           ▼                          ▼
  ┌─────────────────────────────────────────────────────────────────────────────┐
  │                           BACKEND FASTAPI (PYTHON 3.12)                     │
  │                                                                             │
  │  ┌───────────────────────┐ ┌──────────────────────┐ ┌────────────────────┐  │
  │  │ Ingesta MQTT / REST   │ │ WebSocket Broadcast  │ │ Motor de Reglas    │  │
  │  │ POST /telemetry/ingest│ │ /ws/telemetry (60fps)│ │ IF-THEN Downlinks  │  │
  │  └───────────┬───────────┘ └──────────┬───────────┘ └─────────┬──────────┘  │
  │              │                        │                       │             │
  │              ▼                        │                       ▼             │
  │  ┌───────────────────────┐            │             ┌────────────────────┐  │
  │  │ BD Operacional (OLTP) │            │             │  Motor Predictivo  │  │
  │  │ bim_iot.db (SQLite/PG)│            │             │ XGBoost / Ridge L2 │  │
  │  └───────────┬───────────┘            │             └─────────▲──────────┘  │
  │              │ (Sincronización)       │                       │             │
  │              ▼                        │                       │ (Lectura)   │
  │  ┌────────────────────────────────────┴───────────────────────┴──────────┐  │
  │  │                 DATA LAKEHOUSE MEDALLÓN (APACHE PARQUET)               │  │
  │  │  • Capa Bronce: Telemetría Cruda Inalterable (Snappy Parquet)         │  │
  │  │  • Capa Plata:  Cubos Continuos Remuestreados (15m / 1h)              │  │
  │  │  • Capa Oro:    Feature Store Vectorial (Lags, Clima, Horarios)       │  │
  │  └───────────────────────────────────────────────────────────────────────┘  │
  └───────────────────────────────────────┬─────────────────────────────────────┘
                                          │ JSON REST / WebSockets
                                          ▼
  ┌─────────────────────────────────────────────────────────────────────────────┐
  │                       FRONTEND REACT 18 + VITE + TAILWIND                   │
  │                                                                             │
  │  ┌────────────────────┐ ┌───────────────────────┐ ┌──────────────────────┐  │
  │  │ Visor 3D Open-BIM  │ │ Analítica & Widgets   │ │ Data Lakehouse View  │  │
  │  │ IFC.js / Fragments │ │ Gemelo Predictivo SOTA│ │ Métricas & MLOps Reg │  │
  │  │ Heatmap Bioclimát. │ │ BI Multivariable/PDF  │ │ Playground de Test   │  │
  │  └────────────────────┘ └───────────────────────┘ └──────────────────────┘  │
  └─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. GESTIÓN 1: MODELOS BIM Y VISUALIZACIÓN ESPACIAL 3D (OPEN-BIM)

### 2.1 Procesamiento de Modelos IFC
* **Estándar:** Soporta archivos `IFC2X3` e `IFC4` nativos de herramientas como Autodesk Revit, ArchiCAD o FreeCAD.
* **Motor 3D:** Basado en `@thatopen/components` y `@thatopen/fragments` (IFC.js moderno). Los archivos `.ifc` son procesados en streaming y convertidos a fragmentos binarios ultraligeros cargados en WebGL/Three.js.
* **Extracción Espacial Dinámica:** El backend analiza la jerarquía espacial estándar ISO 16739 mediante `ifcopenshell`:
  $$\text{IfcProject} \longrightarrow \text{IfcBuilding} \longrightarrow \text{IfcBuildingStorey} \longrightarrow \text{IfcSpace} \longrightarrow \text{IfcProduct}$$
  No existen aulas, plantas ni elementos hardcodeados; toda la estructura del árbol de navegación proviene directamente del archivo IFC subido por el usuario.

### 2.2 Modos de Renderizado en Tiempo Real
1. **Modo Estándar (Materiales):** Visualiza la geometría con sus texturas y colores originales de diseño arquitectónico.
2. **Modo Confort Térmico (Heatmap Dinámico):** Tiñe en tiempo real los espacios (`IfcSpace`) y muros envolventes según la temperatura interior reportada por los sensores vinculados:
   * Azul cian ($< 18^\circ\text{C}$): Sub-enfriamiento.
   * Verde esmeralda ($18^\circ\text{C} - 24^\circ\text{C}$): Rango de confort térmico ASHRAE 55.
   * Amarillo/Naranja ($24^\circ\text{C} - 28^\circ\text{C}$): Alerta de sobrecalentamiento.
   * Rojo carmesí ($> 28^\circ\text{C}$): Sobrecalentamiento severo / Disparo de automatizaciones.
3. **Modo Ocupación:** Representa visualmente la densidad de personas por aula (aforo) en función de sensores de conteo.
4. **Modo Alarma:** Resalta en rojo intermitente cualquier elemento o espacio asociado a un sensor que haya violado un umbral crítico.

### 2.3 Filtro y Corte por Plantas (Storey Isolator)
La barra de herramientas superior permite aislar de manera instantánea cualquier nivel del edificio (ej. *Planta Baja*, *Nivel 1*, *Nivel 2*, *Cubierta*). El visor oculta dinámicamente las mallas de los otros pisos y reubica la cámara ortogonal/perspectiva.

---

## 3. GESTIÓN 2: DISPOSITIVOS IOT, SENSORES Y VINCULACIÓN SEMÁNTICA (LIVE BINDING)

### 3.1 Catálogo Dinámico de Sensores y Actuadores
El sistema admite cualquier dispositivo sin necesidad de modificar el código fuente. Cada sensor se registra con los siguientes atributos:
* `sensor_code`: Identificador único (ej. `DHT11-AULA101`, `CO2-LAB-SISTEMAS`, `SOLAR-INV-01`).
* `type`: Categoría funcional (`Clima`, `Ocupación`, `Calidad del Aire`, `Eléctrico/Solar`, `Actuador`).
* `unit`: Unidad de medida (`°C`, `%`, `ppm`, `personas`, `kW`, `V`, `A`).
* `metrics`: Arreglo de métricas continuas reportadas (ej. `["temperature", "humidity"]`).
* `json_path`: Ruta del payload MQTT (ej. `payload.temperature`).

### 3.2 Asistente de Descubrimiento IoT (Discovery Wizard)
Ubicado en **Panel Admin $\rightarrow$ Configuración IoT**:
* Escanea los paquetes que llegan al broker MQTT o al endpoint de ingesta.
* Detecta dispositivos no registrados y ofrece un asistente en 3 pasos para catalogarlos y asignarles nombre y tipo automáticamente.

### 3.3 Live Binding (Vinculación Espacial IFC $\leftrightarrow$ IoT)
Permite conectar un sensor lógico con un objeto físico tridimensional del modelo BIM:
* **Vinculación por `element_guid`:** Se enlaza el código del sensor con el GUID global único del IFC (`IfcSpace`, `IfcWindow`, `IfcAirTerminal`, `IfcSensor`).
* **Vinculación por Espacio:** Asocia el sensor al aula completa, permitiendo que la telemetría afecte a todo el volumen espacial 3D.
* **Persistencia:** Tabla `sensor_bindings` en la base de datos relacional. Al hacer clic sobre cualquier objeto en el visor 3D, el panel lateral muestra de inmediato sus lecturas en vivo e historial.

---

## 4. GESTIÓN 3: INGESTA DE TELEMETRÍA Y STREAMING EN TIEMPO REAL (WEBSOCKETS)

### 4.1 Pipeline de Ingesta Universal
* **Endpoint HTTP:** `POST /api/telemetry/ingest`
  ```json
  {
    "sensor_code": "DHT11-AULA101",
    "metrics": {
      "temperature": 21.4,
      "humidity": 58.2,
      "co2": 450
    },
    "states": {
      "light_1": true
    }
  }
  ```
* **Broker MQTT:** Suscripción integrada a tópicos `ucuenca/arquitectura/#`.

### 4.2 Arquitectura WebSocket a 60 FPS
* El backend mantiene un pool de conexiones concurrentes en `/ws/telemetry`.
* Cada vez que se procesa una telemetría, el `ConnectionManager` de FastAPI emite un broadcast a todos los clientes web conectados.
* **Frontend React (Client Store):**
  * `telemetryStore.js` implementa un buffer circular en memoria que desacopla la recepción del paquete de red del ciclo de repintado de React.
  * La actualización gráfica se sincroniza con el monitor mediante `requestAnimationFrame`, garantizando una tasa fluida de **60 cuadros por segundo** sin bloqueos del hilo principal del navegador.

---

## 5. GESTIÓN 4: MOTOR DE REGLAS, AUTOMATIZACIONES Y MANTENIMIENTO PREDICTIVO

### 5.1 Motor de Evaluación IF-THEN
En cada ingreso de telemetría, el motor ejecuta en memoria las reglas registradas en la tabla `rules`:
* **Condiciones:** Operadores `>`, `<`, `>=`, `<=`, `==`, `!=`, y rangos `BETWEEN`.
* **Tiempo de Sostenimiento:** Requiere que la condición se mantenga durante $T$ segundos para evitar disparos falsos debidos a picos transitorios.
* **Acciones:**
  1. Generar **Alarma Crítica / Advertencia** visible en el visor 3D y en la tabla de alarmas.
  2. Enviar **Comando Downlink** al actuador físico o simulado (ej. encender ventilación, bajar persiana motorizada, apagar luminarias).
  3. Registrar auditoría completa con timestamp exacto.

### 5.2 Detección de Anomalías Contextuales Residuales
A diferencia de los umbrales estáticos simples, el sistema incluye un algoritmo de detección de anomalías basado en el comportamiento esperado:
* Compara la lectura real observada $y(t)$ contra el valor predicho $\hat{y}(t)$ por el modelo del gemelo digital.
* Calcula la puntuación Z del residuo:
  $$Z_{\text{residual}} = \frac{|y(t) - \hat{y}(t)|}{\sigma_{\text{residual}}}$$
* Si $Z_{\text{residual}} \ge 3.0$ (desviación de más de 3 sigmas sobre la inercia térmica normal), se genera una alerta de **Mantenimiento Preventivo** (ej. *Fallo en sensor por deriva de calibración*, *Ventana abierta accidentalmente en hora de calefacción*).

---

## 6. GESTIÓN 5: TABLEROS DE ANALÍTICA DINÁMICA & CONSULTAS BI

### 6.1 Tablero Modular de Widgets (`Analitica.jsx`)
La vista de analítica permite componer tableros personalizados almacenados en el `localStorage` del cliente. Tipos de widgets disponibles:
1. **Curva Temporal (`chart`):** Gráfico SVG interactivo con histórico en vivo, selector de ventana (1h, 6h, 24h, 7d) y zoom.
2. **Medidor Radial (`gauge`):** Indicador visual semicircular estilo velocímetro con zonas de confort, precaución y peligro.
3. **Tarjeta KPI Digital (`kpi`):** Indicador numérico de alto impacto con sparkline de micro-tendencia y valores mín/máx.
4. **Control de Actuadores (`actuators`):** Interruptores digitales interactivos para encendido/apagado de iluminación, climatización y alarmas con respuesta inmediata.
5. **Monitor en Vivo (`table`):** Tabla tabular compacta con ordenamiento por columnas y estado de conexión de cada sensor.
6. **Gemelo Predictivo SOTA (`forecast`):** Widget de pronóstico con proyección a futuro, intervalos de confianza y métricas RMSE/$R^2$.

### 6.2 Asistente NLU Local (Zero-Token SLM Generator)
Barra interactiva de lenguaje natural en la cabecera de Analítica:
* El usuario escribe: *"Quiero ver medidores de temperatura y curva de humedad del aula 101"*.
* Un motor ontológico local analiza las intenciones, sinapsis de nombres de variables y códigos de la base de datos sin consumir tokens externos de OpenAI ni demoras de red.
* Genera y ordena automáticamente los widgets exactos solicitados.

### 6.3 Consultas BI Multivariable y Exportación de Reportes (`HistoricosBI.jsx`)
* Permite seleccionar múltiples sensores en simultáneo para comparar correlaciones (ej. temperatura interior vs. generación fotovoltaica vs. aforo).
* Agrupaciones temporales: Cruda (*Raw*), 15 minutos, 1 hora, 1 día.
* Exportación con un solo clic a **CSV**, **Microsoft Excel** y generación de reportes limpios listos para impresión en **PDF**.

---

## 7. GESTIÓN 6: DATA LAKEHOUSE MEDALLÓN (APACHE PARQUET SOTA)

### 7.1 Justificación Arquitectónica
En edificaciones con decenas de sensores transmitiendo cada pocos segundos, almacenar las lecturas únicamente en tablas relacionales convencionales genera:
* Crecimiento exponencial del archivo de base de datos ($> 500\text{ MB/mes}$).
* Bloqueos de concurrencia al leer y escribir simultáneamente.
* Consultas lentas para modelos de Machine Learning ($> 2\text{ segundos}$ por consulta).

El **Data Lakehouse Embebido** implementado en [`data_lake_manager.py`](file:///c:/Users/xavit/Desktop/Sebas/Investigación/BIM/prototipo/backend/data_lake_manager.py) resuelve este problema estructurando la persistencia en tres capas sobre el estándar industrial **Apache Parquet**:

```
                       ARQUITECTURA MEDALLÓN DEL DATA LAKE
                       
    [Telemetría Cruda] 
           │
           ▼
    ┌──────────────┐  Particionado: year=YYYY/month=MM/sensor_code=XXX/
    │ CAPA BRONCE  │  Formato: Apache Parquet con compresión Snappy
    │    (Raw)     │  Rol: Historial inalterable, append-only, alta velocidad
    └──────┬───────┘
           │ Pipeline de Limpieza, Validación y Downsampling
           ▼
    ┌──────────────┐  Particionado: sensor_code=XXX/metric_key=YYY/
    │  CAPA PLATA  │  Formato: aggregates_15min.parquet / aggregates_1h.parquet
    │  (Curated)   │  Rol: Series regulares uniformes, sin outliers ni desfases
    └──────┬───────┘
           │ Ingeniería de Características (Lags, Radiación Solar, Calendario)
           ▼
    ┌──────────────┐  Particionado: sensor_code=XXX/
    │   CAPA ORO   │  Formato: metric_features.parquet
    │(FeatureStore)│  Rol: Matrices precalculadas para entrenamiento ML en < 2 ms
    └──────────────┘
```

### 7.2 Resultados de Eficiencia Verificados en el Proyecto
* **Tamaño Base Operacional (SQLite WAL):** `9.14 MB` (`46,385` lecturas activas tras saneamiento)
* **Tamaño Capa Bronce (Parquet Snappy particionado `year/month`):** **`0.406 MB`** (`95.6%` de reducción frente a SQLite; `35.8%` de compresión columnar sobre *row groups* Arrow/Parquet)
* **Tamaño Total Data Lakehouse (Bronce + Plata):** **`0.662 MB`** (43 archivos Parquet indexados)

### 7.3 Interfaz de Gobernanza del Lakehouse
Desde la pestaña **Data Lake & MLOps**, el usuario puede:
* Monitorear el número de archivos Parquet, registros indexados y tasas reales de compresión.
* Ejecutar el pipeline incremental de sincronización (`POST /api/datalake/sync`).
* Regenerar los cubos temporales limpios de la Capa Plata (`POST /api/analytics/aggregates/backfill`).

---

## 8. GESTIÓN 7: SISTEMA PREDICTIVO ML, EXPLICACIÓN MATEMÁTICA Y MLOPS

### 8.1 ¿Por qué la versión anterior fallaba?
1. **Desfase de Escala Temporal:** La versión antigua tomaba datos cada 2 segundos y luego predecía pasos de 1 hora usando los mismos coeficientes ($\Delta t = 2\text{s}$ aplicado a $\Delta t = 3600\text{s}$), causando que la predicción divergiera al infinito o colapsara a una línea plana.
2. **Desconexión con el Presente:** Si los datos históricos terminaban hace 2 días, la proyección se dibujaba a partir de la fecha vieja en lugar de anclarse coherentemente en el momento actual.
3. **Incertidumbre Inventada:** Se utilizaban fórmulas teóricas de paseo browniano no contrastadas con los errores reales del modelo.

### 8.2 ¿Cómo Predice con Pocos Datos? (Arranque en Frío y Modelos Híbridos)
Cuando un sensor tiene poco historial (ej. 9 a 15 cubos de 15 minutos):

#### A. Ingesta Exógena Física (Open-Meteo Cuenca)
El modelo no predice "a ciegas". Conoce el pronóstico meteorológico oficial de la ciudad de Cuenca hora a hora:
* Temperatura exterior $T_{\text{ext}}(t)$.
* Radiación solar directa $G_{\text{solar}}(t)$ en $\text{kW/m}^2$.
* Salto térmico conductivo $\Delta T(t) = T_{\text{ext}}(t) - T_{\text{int}}(t-1)$.
* Ciclo circadiano solar: $\sin\left(\frac{2\pi \cdot h}{24}\right)$ y $\cos\left(\frac{2\pi \cdot h}{24}\right)$.
* Horario lectivo de la Universidad de Cuenca (07:00 a 19:00).

El algoritmo no tiene que aprender cuándo sale el sol en Cuenca: la física ya está modelada. Con los 9 cubos de datos, el algoritmo solo aprende **la inercia térmica del aula** (cuánto tarda el interior en reaccionar al clima exterior).

#### B. Regresión RidgeCV Regularizada ($L_2$) con Escalado
Para $6 \le N < 24$ muestras, el motor selecciona automáticamente `RIDGE_CV_REGULARIZED` (`Pipeline(StandardScaler, RidgeCV)`):
$$\min_{\mathbf{w}} \left( \sum_{i=1}^{N} \left( y_i - \mathbf{w}^T \mathbf{x}_i \right)^2 + \alpha \|\mathbf{w}\|_2^2 \right), \quad \alpha \in \{0.1, 1, 5, 10, 25\}$$
El escalado estándar y la penalización $\alpha \|\mathbf{w}\|_2^2$ evitan sobreajuste con pocas muestras.

#### C. Escalado Automático a XGBoost SOTA
Cuando el historial alcanza $N \ge 24$ cubos regulares, el motor activa automáticamente **XGBoost Regressor** con validación temporal cruzada *Walk-Forward* (`TimeSeriesSplit`) y caching en artefacto `.joblib`.

#### D. Bandas de Incertidumbre Conformal al 95%
La amplitud de la banda proyectada se calibra con **Conformal Prediction** (Angelopoulos & Bates, 2023) usando el cuantil empírico $q_{0.95}$ de los residuos absolutos fuera de muestra propagado con amortiguamiento AR(1) ($\rho = 0.75$):
$$\text{IC}_{95\%}(t+h) = \hat{y}(t+h) \pm q_{0.95} \cdot \sqrt{\sum_{k=0}^{h-1} \rho^{2k}}$$

### 8.3 Catálogo MLOps (`MLModelRegistry`)
Cada vez que se entrena un modelo, se registra de manera inmutable en la base de datos:
* Nombre del modelo, sensor y métrica objetivo.
* Algoritmo y parámetros de entrenamiento.
* Métricas de validación: **RMSE**, **MAE**, **$R^2$**, número de pliegues CV.
* Cantidad de muestras utilizadas y fecha de calibración.

---

## 9. GESTIÓN 8: GESTIÓN DE ACTIVOS BIM Y LÍNEA DE TIEMPO HISTÓRICA

### 9.1 Inventario Semántico de Activos
Gestiona el inventario de equipamiento mobiliario, tecnológico y mecánico del edificio (proyectores, sillas ergonómicas, bombas de agua, calderas, sensores IoT):
* Atributos: Código patrimonial, nombre, categoría, espacio BIM actual (`current_space`), estado operativo (`OPERATIVO`, `EN_MANTENIMIENTO`, `DE_BAJA`), persona responsable.

### 9.2 Trazabilidad Móvil por Códigos QR
* Cada activo genera dinámicamente una etiqueta con **Código QR vectorial**.
* La aplicación incluye un **Escáner QR integrado** mediante la cámara del móvil o laptop (`QrScannerModal.jsx`).
* El personal de mantenimiento escanea el código adherido al equipo físico en el aula y accede instantáneamente a su ficha técnica, historial y comandos de control.

### 9.3 Línea de Tiempo Inmutable y Reversión Histórica
* Cada movimiento de un activo entre aulas o cambio de estado genera un registro en `asset_history`.
* **Botón de Reversión en 1 Clic:** Si un activo fue asignado por error a otra aula o estado, el administrador puede hacer clic en "Revertir a este hito" y el sistema restaura el espacio, posición y estatus anteriores registrando la acción en la auditoría.

---

## 10. GUÍA DE DESPLIEGUE Y EJECUCIÓN PASO A PASO

### 10.1 Prerrequisitos
* **Python:** Versión 3.10 o superior (recomendado 3.12).
* **Node.js:** Versión 18 o superior con gestor `npm`.
* **Sistema Operativo:** Windows 10/11, Ubuntu Linux o macOS.

### 10.2 Paso 1: Puesta en Marcha del Backend
Abra una terminal en la raíz del proyecto y ejecute:
```powershell
cd prototipo/backend
# Instalar dependencias requeridas
pip install -r requirements.txt
# Iniciar servidor Uvicorn con recarga en vivo
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
* **Documentación Interactiva Swagger:** Disponible en `http://localhost:8000/docs`
* **Especificación OpenAPI:** Disponible en `http://localhost:8000/openapi.json`

### 10.3 Paso 2: Puesta en Marcha del Frontend
Abra una segunda terminal y ejecute:
```powershell
cd prototipo/frontend
# Instalar dependencias de Node
npm install
# Levantar servidor de desarrollo Vite
npm run dev
```
* **Acceso Web a la Aplicación:** `http://localhost:5173`

### 10.4 Paso 3: Generación de Telemetría con el Simulador Edge
Para probar el sistema sin sensores físicos, abra una tercera terminal y ejecute el simulador:
```powershell
python gemelo_digital_raspberry.py
```
El simulador transmitirá lecturas climáticas, de calidad de aire y ocupación con ciclos circadianos reales cada 2 segundos.

### 10.5 Despliegue Limpio con Docker (Producción)
Para desplegar la suite completa (Backend FastAPI + Data Lakehouse Parquet + Frontend React NGINX + Broker EMQX Privado) en un solo comando:
```bash
docker compose up -d --build
```
* **Acceso Web Principal:** `http://localhost` (o `http://localhost:5173`)
* **Backend API Swagger:** `http://localhost:8000/docs`
* **Dashboard del Broker EMQX:** `http://localhost:18083` *(admin / ucuenca_iot_2026)*
* **Broker MQTT para Sensores:** `localhost:1883`

---

## 11. CATÁLOGO MAESTRO DE ENDPOINTS DE LA API REST

### 11.1 Modelos BIM y Estructura Espacial
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/admin/models` | Lista los modelos IFC con métricas de compresión (.ifc vs .frag). |
| `POST` | `/api/admin/models/upload` | Sube un nuevo archivo IFC y compila a .frag en segundo plano. |
| `POST` | `/api/admin/models/{id}/reconvert` | Fuerza la re-compilación de un modelo IFC existente a binario .frag. |
| `DELETE` | `/api/admin/models/{id}` | Elimina un modelo IFC y purga sus archivos de disco. |
| `GET` | `/api/ifc/spaces` | Extrae el árbol espacial jerárquico 100% dinámico del IFC. |
| `GET` | `/api/ifc/properties/{express_id}` | Consulta el Property Set (Pset) completo de un elemento BIM. |


### 11.2 Sensores, Actuadores y Vinculación
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/admin/sensors` | Catálogo de sensores y actuadores registrados. |
| `POST` | `/api/admin/sensors` | Registra un nuevo sensor con sus unidades y métricas. |
| `PUT` | `/api/admin/sensors/{id}` | Actualiza la configuración de un sensor existente. |
| `DELETE` | `/api/admin/sensors/{id}` | Elimina un sensor y limpia sus widgets huérfanos. |
| `GET` | `/api/admin/bindings` | Consulta todas las vinculaciones activas Sensor $\leftrightarrow$ GUID IFC. |
| `POST` | `/api/admin/bindings` | Crea una vinculación entre un sensor y un espacio/elemento 3D. |
| `DELETE` | `/api/admin/bindings/{id}` | Elimina una vinculación espacial. |

### 11.3 Telemetría y WebSockets
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `POST` | `/api/telemetry/ingest` | Endpoint unificado de ingesta de telemetría IoT (HTTP/MQTT). |
| `GET` | `/ws/telemetry` | Canal WebSocket bidireccional de streaming en tiempo real a 60 FPS. |
| `POST` | `/api/commands/send` | Envía un comando de downlink hacia un actuador físico. |

### 11.4 Data Lakehouse Medallón & MLOps SOTA
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/datalake/summary` | Retorna el estado de salud, archivos Parquet y tasa de compresión (86.2%). |
| `POST` | `/api/datalake/sync` | Ejecuta el pipeline completo de sincronización hacia Capas Bronce y Plata. |
| `POST` | `/api/analytics/aggregates/backfill` | Regenera los cubos agregados continuos de 15 minutos en Capa Plata. |
| `GET` | `/api/analytics/models` | Consulta el catálogo MLOps con los modelos entrenados, artefactos y métricas. |
| `POST` | `/api/analytics/models/retrain` | Fuerza el reentrenamiento champion/challenger de un modelo y actualiza su artefacto `.joblib`. |
| `GET` | `/api/analytics/evaluations` | Consulta la auditoría *ground-truth* comparando pronósticos pasados contra lecturas reales. |
| `POST` | `/api/analytics/forecast` | Genera inferencia prospectiva (+6h, +12h, +24h) con XGBoost/RidgeCV y bandas conformales. |
| `POST` | `/api/analytics/check-anomalies/{sensor}` | Evalúa anomalías contextuales (`RESIDUAL_ANOMALY`), Z-Score, OLS Drift y CBM. |

### 11.5 Reglas, Automatizaciones y Alarmas
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/admin/rules` | Lista las reglas de automatización activas. |
| `POST` | `/api/admin/rules` | Crea una nueva regla IF-THEN con acciones downlink. |
| `DELETE` | `/api/admin/rules/{id}` | Elimina una regla de automatización. |
| `GET` | `/api/analytics/alarms` | Consulta el histórico de alarmas generadas. |
| `POST` | `/api/analytics/alarms/acknowledge-all` | Marca como atendidas todas las alarmas activas. |

### 11.6 Gestión de Activos Patrimoniales BIM
| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/assets` | Lista el inventario completo de activos BIM. |
| `POST` | `/api/assets` | Registra un nuevo activo con su código patrimonial y espacio IFC. |
| `PUT` | `/api/assets/{id}` | Modifica los datos o ubicación de un activo. |
| `GET` | `/api/assets/{id}/history` | Consulta la línea de tiempo inmutable de cambios y traslados del activo. |
| `POST` | `/api/assets/{id}/revert/{history_id}` | Revierte el activo a un estado y espacio anterior exacto. |
| `DELETE` | `/api/assets/{id}` | Da de baja o elimina un activo del inventario. |

---

*Documento técnico generado y validado con base en la implementación real del proyecto de investigación en la Universidad de Cuenca.*
