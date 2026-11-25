# Guía Técnica y Metodológica del Motor Predictivo, Preventivo y Machine Learning
## Gemelo Digital BIM + IoT — Universidad de Cuenca (Spec v1.6.0)

---

## 1. Arquitectura Analítica del Gemelo Digital

Siguiendo el marco de madurez de **Grieves & Vickers (2017)**, **Sepasgozar (2021)**, la norma **ISO 23247** y la metodología institucional de **Ortiz-Gaona & Cedillo (2025)**, el sistema opera en **tres niveles predictivo-prescriptivos** acoplados a un módulo de diagnóstico preventivo y a un ciclo cerrado **Lakehouse + MLOps**:

```mermaid
flowchart TD
    subgraph Ingesta["Ingesta Canónica Multi-Métrica (unified_ingestion.py)"]
        IoT["Nodos IoT / Simuladores / REST / ThingsBoard"] --> UI["Separación Métricas Continuas vs Estados"]
    end

    subgraph Nivel1["NIVEL 1: Anticipación Cinética de Borde (< 15-30 min)"]
        UI -->|"Pendiente OLS adaptativa dV/dt"| RK["Evaluador de Reglas en Caliente"]
        RK -->|"PREDICTED_HORIZON cruza umbral"| DL1["Comando Downlink MQTT Inmediato"]
    end

    subgraph Nivel2["NIVEL 2: Lakehouse Híbrido + ML Conformal (+6h a +24h)"]
        SLV[("Capa Plata Parquet (Hasta 180d)")] --> AE["analytics_engine.py"]
        AGG[("Delta SQL TelemetryAggregate")] --> AE
        OM["Open-Meteo UTC Interpolado (past_days=14 + forecast_days=3)"] --> AE
        AE -->|"XGBoost (N>=64) / RidgeCV (6<=N<64) / Cold-Start"| ART["Artefacto .joblib (v1.6) + MLModelRegistry"]
        ART -->|"Rollout con Amortiguamiento Inercial + Conformal IC 95%"| FC["TelemetryForecast + Evaluaciones Ground-Truth"]
    end

    subgraph Nivel3["NIVEL 3: Motor Prescriptivo Dinámico"]
        FC --> CMP{"Cotejo contra rule_automations"}
        CMP -->|"Cruce proyectado"| REC["Acciones Prescriptivas + Explicabilidad"]
        REC --> UIX["WidgetPredictiveForecast (Analitica.jsx)"]
    end

    subgraph MLOps["CICLO AUTÓNOMO MLOPS (mlops_background_loop)"]
        FC -->|"Error > 1.6x RMSE CV"| CD["Concept Drift -> Reentreno"]
        CD --> AE
    end

    subgraph Preventivo["MÓDULO PREVENTIVO: Salud de Activos"]
        FC --> RA["RESIDUAL_ANOMALY (Error Contextual ML)"]
        AGG --> ZS["OUTLIER_SPIKE (Rolling Z-Score)"]
        AGG --> TD["TREND_DRIFT (Deriva OLS 48h)"]
        AGG --> CBM["WEAR_ACCUMULATED (Desgaste CBM)"]
    end
```

---

## 2. Nivel 1: Anticipación Cinética de Borde (`unified_ingestion.py`)

* **Objetivo:** Actuar en menos de 1 segundo ante derivas rápidas en reglas `PREDICTED_HORIZON`.
* **Mecanismo:** Mantiene una ventana deslizante en memoria de hasta 15 lecturas recientes, ajusta una pendiente OLS $dV/dt$ acotada de forma adaptativa a la escala física de la variable (`max_rate = max(6.0, |V| * 0.5)` por hora) y evalúa $V_{\text{proyectado}} = V_{\text{actual}} + \text{tasa} \cdot h$.

---

## 3. Nivel 2: Lakehouse Híbrido, Machine Learning Multi-Dominio y Calibración Conformal (`analytics_engine.py`)

### 3.1 Hidratación Híbrida Lakehouse Plata + Delta OLTP (`sync_and_get_resampled_series`)
* Las lecturas crudas recientes en SQL (`telemetry_records`) se agregan incrementalmente en cubos uniformes (`telemetry_aggregates`, `15min` para horizontes $\le 6\text{h}$ y `1h` para horizontes $> 6\text{h}$).
* Simultáneamente, el motor carga la historia columnar profunda de **Capa Plata Parquet** (`load_from_lake("SILVER", ...)`, hasta 180 días) mediante `_load_silver_lake_series` y la fusiona con el delta SQL caliente priorizando los cubos más recientes (`keep="last"`), registrando la trazabilidad en `data_lineage` (`LAKEHOUSE_SILVER+HOT_SQL`, `LAKEHOUSE_SILVER_ONLY`, o `HOT_SQL_ONLY`).
* Si un sensor intermitente posee menos de 30 cubos en la ventana inicial, la búsqueda en SQL se amplía automáticamente a 90 días.
* La sincronización hacia Capa Plata (`export_aggregates_to_silver`) opera por *upsert* idempotente preservando cubos antiguos tras cualquier poda OLTP.

### 3.2 Dominios Físicos, Segmentos Contiguos y Hora Local UCuenca (UTC-5)
Cada par `(sensor_code, metric_key)` se clasifica mediante `infer_metric_domain` en uno de cuatro dominios:
1. `THERMAL_COMFORT`: temperatura interior, humedad relativa (usa `outdoor_temp`, `solar_radiation`, `outdoor_humidity` y `thermal_jump` en temperatura).
2. `ENERGY_SOLAR`: potencia activa, energía, voltaje, corriente (usa `solar_radiation`, `cloud_cover`, `outdoor_temp`, con restricción física $\ge 0$).
3. `OCCUPANCY_IAQ`: ocupación, $\text{CO}_2$, iluminancia (usa `outdoor_temp` y `precipitation_probability`, con $\text{CO}_2 \ge 380\text{ ppm}$ y ocupación $\ge 0$).
4. `GENERIC_MEP`: presión, vibración, flujo y señales genéricas.

**Control estricto anti-oscilación (Spec v1.5.0):**
* **Retardos por segmentos contiguos:** `build_feature_matrix` agrupa la serie por continuidad temporal (`gap <= 2.5 * Δt`, o `<= 6h` en historiales muy fragmentados), evitando calcular `lag_1`, `lag_2` o `trend_diff` a través de huecos de varios días.
* **Cobertura mínima para armónicos cíclicos:** Los armónicos diurnos (`sin_hour`, `cos_hour`) solo se activan cuando existen $\ge 6$ horas distintas observadas, y los semanales (`sin_dow`, `cos_dow`, `is_weekday`) solo con $\ge 7$ días distintos, evitando sobreajuste y ciclos espurios en series cortas de laboratorio.

### 3.3 Interpolación Meteorológica Sub-Horaria (*Zero Step-Jumps*)
`weather_service.py` consulta Open-Meteo con `&timezone=UTC&past_days=14&forecast_days=3` e **interpola linealmente** entre las horas vecinas `t_floor` y `t_next` según la fracción de minuto $w \in [0, 1)$, eliminando los escalones abruptos cada hora en punto (`:00`).

### 3.4 Selección Adaptativa de Modelos, Amortiguamiento Inercial e Incertidumbre Conformal
* **$N \ge 64$ cubos:** `XGBRegressor` regularizado (`n_estimators=70`, `max_depth=3`, `learning_rate=0.05`, `min_child_weight=4`, `reg_alpha=0.2`, `reg_lambda=2.5`) evaluado con validación temporal `TimeSeriesSplit`.
* **$6 \le N < 64$ cubos:** `Pipeline([StandardScaler(), RidgeCV(alphas=(0.5, 2.0, 5.0, 15.0, 40.0))])` con validación secuencial *walk-forward* (*out-of-fold* agrupado).
* **$N < 6$ cubos:** `COLD_START_SEASONAL_NAIVE` con variación diurna anclada a cero en $t=0$ y acotada mediante `clamp_to_physical_bounds`.

Durante la inferencia multi-paso, las variables térmicas y de confort aplican amortiguamiento inercial de primer orden y atenuación de velocidad (`0.55`) entre pasos para prevenir ciclos límite autorregresivos.

Las bandas de confianza al 95% utilizan **Conformal Prediction** (Angelopoulos & Bates, 2023): a partir del cuantil empírico $q_{0.95}$ de los residuos absolutos fuera de muestra $|y_i - \hat{y}_i|$, la amplitud se propaga al paso $h$ con amortiguamiento AR(1) ($\rho = 0.75$):
$$\text{IC}_{95\%}(t+h) = \hat{y}(t+h) \pm q_{0.95} \cdot \sqrt{\sum_{k=0}^{h-1} \rho^{2k}}$$

### 3.5 Gobernanza MLOps en Ciclo Cerrado, Concept Drift y Verificación Ground-Truth
* **Política triple de reentrenamiento en `get_or_train_forecaster` (`MODEL_SCHEMA_VERSION = "1.6"`):**
  1. **Expiración temporal diaria (`TTL_EXPIRED`):** cada **24 horas** (`MODEL_CACHE_TTL_SECONDS = 86400`, configurable vía `MODEL_RETRAIN_TTL_SECONDS`) el artefacto `.joblib` activo se renueva sobre el ciclo diurno completo de 96 cubos (`15min`), evitando *model thrashing* y consumo innecesario de CPU.
  2. **Crecimiento muestral (`DATA_GROWTH_15PCT`):** si los cubos válidos crecen $> 15\%$ respecto al entrenamiento previo, se invalida la caché para aprovechar nueva densidad muestral (p. ej., escalar de `RidgeCV` a `XGBoost` al alcanzar $N \ge 64$).
  3. **Detección de *Concept Drift* (`CONCEPT_DRIFT`, Gama et al., 2014):** `_detect_concept_drift` audita las evaluaciones *ground-truth* posteriores a `trained_at` (`>= 4` muestras) y dispara reentrenamiento inmediato antes de las 24 h si $\text{RMSE}_{\text{vivo}} > 1.6 \times \text{RMSE}_{\text{CV}}$.
* **Scheduler Autónomo de Doble Velocidad (`mlops_background_loop`):** ejecuta cada **60 minutos** (`MLOPS_SYNC_INTERVAL_SECONDS = 3600`) una auditoría liviana (`run_mlops_maintenance_cycle`) en hilo trabajador (`asyncio.to_thread`), sincronizando Bronce/Plata en Parquet, evaluando `ml_forecast_evaluations` y reentrenando únicamente cuando expira el TTL de 24 h, crecen $> 15\%$ los datos o aparece *Concept Drift* (`/api/analytics/mlops-status`, `/api/analytics/mlops/run-cycle`).

---

## 4. Módulo Preventivo: Cuatro Detectores Complementarios

| Tipo en `preventive_anomalies` | Algoritmo | Propósito |
|---|---|---|
| **`RESIDUAL_ANOMALY`** | $\|y_t - \hat{y}_{\text{ML},t}\| / \sigma_{\text{res}} \ge z_{\text{umbral}}$ | Detecta fallos contextuales (ej. ventana abierta o HVAC averiado respecto al clima y hora). |
| **`OUTLIER_SPIKE`** | Rolling $Z\text{-Score}$ en ventana configurada | Detecta picos súbitos o lecturas corruptas. |
| **`TREND_DRIFT`** | Pendiente OLS sobre ventana de 48h | Detecta descalibración lenta o deriva térmica sostenida. |
| **`WEAR_ACCUMULATED`** | Uso acumulado $\ge 80\%$ de `cbm_limit_hours` | Alerta mantenimiento basado en condición (CBM). |

---

## 5. Referencias Bibliográficas Clave

* R. Ortiz-Gaona & P. Cedillo (2025). *Framework para implementar un Gemelo Digital en la Facultad de Arquitectura*. Universidad de Cuenca.
* J. Gama, I. Žliobaitė, A. Bifet, M. Pechenizkiy, & A. Bouchachia (2014). "A survey on concept drift adaptation." *ACM Computing Surveys*, 46(4), art. 44.
* T. Chen & C. Guestrin (2016). "XGBoost: A scalable tree boosting system." *ACM SIGKDD*, pp. 785–794.
* A. E. Hoerl & R. W. Kennard (1970). "Ridge regression: Biased estimation for nonorthogonal problems." *Technometrics*, 12(1), 55–67.
* A. N. Angelopoulos & S. Bates (2023). "Conformal prediction: A gentle introduction." *Foundations and Trends in Machine Learning*, 16(4), 494–591.
* H. H. Hosamo et al. (2023). "Digital Twin framework for automated fault source detection and prediction..." *Energy and Buildings*, 281, 112732.
* P. de Wilde (2023). "Building performance simulation in the brave new world of artificial intelligence and digital twins." *Energy and Buildings*, 292, 113171.
