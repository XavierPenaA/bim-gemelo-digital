![Gemelo Digital UCuenca](docs/figuras/logo_gemelo_digital_ucuenca.png)

# Gemelo Digital Open-BIM + IoT (Universidad de Cuenca)

Plataforma de código abierto para la implementación de **Gemelos Digitales Predictivos y Prescriptivos** en edificaciones universitarias bajo estándares **Open-BIM (`ISO 16739-1` / `.frag`)**, ingesta multiprotocolo (**MQTT**, REST Webhook, ThingsBoard Poll), persistencia políglota (**SQLite WAL / PostgreSQL 16 + Data Lakehouse Medallón en Apache Parquet**), trazabilidad ciber-física **BLIR por códigos QR** y analítica predictiva con **Conformal Prediction**.

Caso de estudio institucional: **Facultad de Arquitectura y Urbanismo — Universidad de Cuenca** (Cuenca, Ecuador).

---

## Arquitectura en 4 Capas y Flujo Predictivo

![Arquitectura en 4 capas y 6 fases metodológicas](docs/figuras/fig1_metodologia_arquitectura.png)

![Protocolo predictivo adaptativo y Conformal Prediction](docs/figuras/fig2_pipeline_ml_conformal.png)

1. **Capa Física & Borde IoT:** Nodos ambientales/ocupación (Raspberry Pi 5 + DHT11 + YOLOv8n en `gemelo_digital_raspberry.py`), simulador físico térmico (`prototipo/simulador_nodo_iot.py`), inversores solares (`GROWATT-FACULTAD`) y etiquetas QR vinculadas al `GlobalId` IFC.
2. **Capa de Ingesta Canónica y Reglas (`prototipo/backend/unified_ingestion.py`):** Normalización de magnitudes continuas vs. estados booleanos, motor de reglas IF-THEN reactivas/cinéticas y difusión en tiempo real por WebSocket (`/ws/telemetry`).
3. **Capa Políglota (OLTP + Data Lakehouse Medallón + Motor ML):**
   - `database.py` / `db_models.py`: SQLAlchemy compatible con SQLite `WAL` y `PostgreSQL 16`.
   - `data_lake_manager.py`: Exportación incremental en Apache Parquet Snappy (**Bronce** particionado por sensor/año/mes, **Plata** remuestreada a `15min`/`1h`, **Oro** Feature Store).
   - `analytics_engine.py` + `weather_service.py`: Ingeniería de características por dominio físico, clima exógeno histórico y futuro (Open-Meteo UTC), selección adaptativa (`Cold-Start` / `RidgeCV` / `XGBoost` con `TimeSeriesSplit`), bandas conformales al 95% y auditoría *ground-truth*.
4. **Capa Web y Visor 3D (`prototipo/frontend`):** React 19 + Vite + That Open Engine (`.frag` instanciado en WebGL), inventario espacial IFC, gestión de activos BLIR con QR y tablero dinámico de analítica e históricos BI.

---

## Arranque Rápido

### Opción 1: Ejecución Local (Desarrollo)

```powershell
# 1. Backend FastAPI
cd prototipo\backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000

# 2. Frontend Vite (en otra terminal)
cd prototipo\frontend
npm install
npm run dev -- --host 0.0.0.0 --port 5173

# 3. Simulador físico de nodo IoT (en otra terminal)
python prototipo\simulador_nodo_iot.py
```

- Visor Web 3D y Analítica: `http://localhost:5173`
- API & Documentación Swagger: `http://localhost:8000/docs`

### Opción 2: Docker Compose (PostgreSQL 16 + Broker EMQX + Backend + Frontend)

```powershell
docker compose up --build
```

### Verificación Automatizada

```powershell
python prototipo\backend\tests\test_system_verification.py
npm --prefix prototipo\frontend run build
```

---

## Documentación e Investigación

- `Paper_Gemelo_Digital_BIM_IoT_UCuenca.md` / `paper_gemelo_digital_ucuenca.tex` / `paper_gemelo_digital_ucuenca.pdf`: Artículo científico IEEE.
- `DOCUMENTO_DISENO_SOFTWARE_SDD_COMPLETO.md`: Especificación de Diseño de Software (SDD).
- `docs/INFORME_DECLARACION_IA_Y_TRAZABILIDAD_SDD.md`: Declaración editorial de uso de IA generativa y protocolo de prompts técnicos bajo SDD.
- `MANUAL_SISTEMA_COMPLETO_BIM_IOT.md`: Manual técnico y de operación.
- `prototipo/GUIA_MOTOR_PREDICTIVO_Y_MACHINE_LEARNING.md`: Guía matemática del motor ML y Conformal Prediction.

> **Nota sobre modelos `.ifc`:** El archivo fuente institucional (>100 MB) se excluye del repositorio por límite de tamaño de GitHub, versionándose en `prototipo/backend/models/` los fragmentos compilados `.frag` (`~3.7 MB`) listos para renderizado inmediato y modelos de muestra.
