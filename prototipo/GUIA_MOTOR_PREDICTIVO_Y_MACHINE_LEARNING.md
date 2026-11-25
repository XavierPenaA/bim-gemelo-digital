# Guía Técnica y Metodológica del Motor Predictivo, Preventivo y Machine Learning
## Gemelo Digital BIM + IoT — Universidad de Cuenca (Spec v1.4.0)

---

## 1. Arquitectura Analítica del Gemelo Digital

Siguiendo el marco de madurez de **Grieves & Vickers (2017)**, **Sepasgozar (2021)**, la norma **ISO 23247** y el **Framework Institucional de la Facultad de Arquitectura (Ortiz-Gaona & Cedillo, 2025)**, el sistema opera en **tres niveles predictivo-prescriptivos** acoplados a un módulo de diagnóstico preventivo:

```mermaid
flowchart TD
    subgraph Ingesta["Ingesta Canónica Multi-Métrica (unified_ingestion.py)"]
        IoT["Nodos IoT / Simuladores / REST / ThingsBoard"] --> UI["Separación Métricas Continuas vs Estados"]
    end

    subgraph Nivel1["NIVEL 1: Anticipación Cinética de Borde (< 15-30 min)"]
        UI -->|"Pendiente OLS adaptativa dV/dt"| RK["Evaluador de Reglas en Caliente"]
        RK -->|"PREDICTED_HORIZON cruza umbral"| DL1["Comando Downlink MQTT Inmediato"]
    end

    subgraph Nivel2["NIVEL 2: ML Multi-Dominio + Conformal Prediction (+6h a +24h)"]
        AGG[("TelemetryAggregate 15min / 1h")] --> AE["analytics_engine.py"]
        OM["Open-Meteo UTC (past_days=14 + forecast_days=3)"] --> AE
        AE -->|"XGBoost (N>=24) / RidgeCV (6<=N<24) / Cold-Start"| ART["Artefacto .joblib + MLModelRegistry"]
        ART -->|"Inferencia Recursiva + Cotas Físicas + Conformal IC 95%"| FC["TelemetryForecast + Evaluaciones Ground-Truth"]
    end

    subgraph Nivel3["NIVEL 3: Motor Prescriptivo Dinámico"]
        FC --> CMP{"Cotejo contra rule_automations"}
        CMP -->|"Cruce proyectado"| REC["Acciones Prescriptivas + Explicabilidad"]
        REC --> UIX["WidgetPredictiveForecast (Analitica.jsx)"]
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

## 3. Nivel 2: Machine Learning Multi-Dominio y Calibración Conformal (`analytics_engine.py`)

### 3.1 Remuestreo Uniforme Incremental (`sync_and_get_resampled_series`)
* Las lecturas crudas de frecuencia variable se agregan por *upsert* continuo en `telemetry_aggregates` (`15min` para horizontes $\le 6\text{h}$, `1h` para horizontes $> 6\text{h}$), evitando leer tablas crudas completas o entrenar sobre cachés Parquet congeladas.
* Si un sensor intermitente posee menos de 30 cubos en 14 días, la ventana de búsqueda se amplía automáticamente a 90 días.

### 3.2 Dominios Físicos y Hora Local UCuenca (UTC-5)
Cada par `(sensor_code, metric_key)` se clasifica mediante `infer_metric_domain` en uno de cuatro dominios:
1. `THERMAL_COMFORT`: temperatura interior, humedad relativa (usa `outdoor_temp`, `solar_radiation`, `outdoor_humidity` y `thermal_jump` en temperatura).
2. `ENERGY_SOLAR`: potencia activa, energía, voltaje, corriente (usa `solar_radiation`, `cloud_cover`, `outdoor_temp`, con restricción física $\ge 0$).
3. `OCCUPANCY_IAQ`: ocupación, $\text{CO}_2$, iluminancia (usa `outdoor_temp` y `precipitation_probability`, con $\text{CO}_2 \ge 380\text{ ppm}$ y ocupación $\ge 0$).
4. `GENERIC_MEP`: presión, vibración, flujo y señales genéricas.

Los estadísticos móviles (`rolling_mean_3h`, `rolling_std_3h`) escalan automáticamente su ventana a la cadencia ($12$ pasos a `15min`, $3$ pasos a `1h`), y los componentes horarios (`sin_hour`, `cos_hour`, `is_class_hours` `07:00–19:00` L–V) se calculan en **hora solar local de Cuenca (UTC-5)**, no en UTC crudo.

### 3.3 Eliminación del Sesgo Climático (*Train-Serve Skew*)
`weather_service.py` consulta Open-Meteo con `&timezone=UTC&past_days=14&forecast_days=3`, indexando en $O(1)$ las variables meteorológicas reales pasadas y futuras. Así, el modelo entrena con la temperatura y radiación **reales ocurridas** en Cuenca durante los últimos 14 días, no con aproximaciones sintéticas.

### 3.4 Selección Adaptativa de Modelos e Incertidumbre Conformal al 95%
* **$N \ge 24$ cubos:** `XGBRegressor` (`max_depth=3`, `learning_rate=0.07`, `reg_alpha=0.1`, `reg_lambda=1.0`) evaluado con validación temporal *Walk-Forward* (`TimeSeriesSplit`).
* **$6 \le N < 24$ cubos:** `Pipeline([StandardScaler(), RidgeCV(alphas=(0.1, 1.0, 5.0, 10.0, 25.0))])` con validación secuencial *walk-forward*.
* **$N < 6$ cubos:** `COLD_START_SEASONAL_NAIVE` acotado estrictamente al dominio físico del sensor.

Las bandas de confianza al 95% utilizan **Conformal Prediction** (Angelopoulos & Bates, 2023): a partir del cuantil empírico $q_{0.95}$ de los residuos absolutos fuera de muestra $|y_i - \hat{y}_i|$, la amplitud se propaga al paso $h$ con amortiguamiento AR(1) ($\rho = 0.75$):
$$\text{IC}_{95\%}(t+h) = \hat{y}(t+h) \pm q_{0.95} \cdot \sqrt{\sum_{k=0}^{h-1} \rho^{2k}}$$

### 3.5 Gobernanza MLOps y Verificación Ground-Truth
* Los modelos entrenados se persisten como artefactos `.joblib` en `ml_artifacts/` con caché TTL de 30 min (evitando reentrenar y duplicar filas en cada petición HTTP) y política *Champion/Challenger* (`ACTIVE` / `ARCHIVED`) en `ml_models_registry`.
* Cada consulta actualiza `ml_forecast_evaluations` comparando pronósticos pasados cuyo timestamp ya venció contra el cubo real observado.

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
* T. Chen & C. Guestrin (2016). "XGBoost: A scalable tree boosting system." *ACM SIGKDD*, pp. 785–794.
* A. E. Hoerl & R. W. Kennard (1970). "Ridge regression: Biased estimation for nonorthogonal problems." *Technometrics*, 12(1), 55–67.
* A. N. Angelopoulos & S. Bates (2023). "Conformal prediction: A gentle introduction." *Foundations and Trends in Machine Learning*, 16(4), 494–591.
* H. H. Hosamo et al. (2023). "Digital Twin framework for automated fault source detection and prediction..." *Energy and Buildings*, 281, 112732.
* P. de Wilde (2023). "Building performance simulation in the brave new world of artificial intelligence and digital twins." *Energy and Buildings*, 292, 113171.
