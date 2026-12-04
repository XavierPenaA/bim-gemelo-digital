import React, { useState, useEffect } from 'react';
import {
  Database, HardDrive, Layers, Cpu, RefreshCw, Play, CheckCircle2,
  AlertCircle, Sparkles, Clock, TrendingUp,
  FileCode, Zap, ShieldCheck, Check,
  ChevronRight, Info, ArrowDownToLine,
  Upload, FileSpreadsheet, Download
} from 'lucide-react';
import {
  fetchDataLakeSummary, syncDataLake, fetchAnalyticsModels,
  backfillTelemetryAggregates, fetchPredictiveForecast, fetchAnalyticsSensors,
  fetchMlopsStatus, runMlopsCycle, importTelemetryFile
} from '../services/api';

export default function DataLakehouseView() {
  const [lakeSummary, setLakeSummary] = useState(null);
  const [mlopsStatus, setMlopsStatus] = useState(null);
  const [models, setModels] = useState([]);
  const [sensors, setSensors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [runningCycle, setRunningCycle] = useState(false);
  const [notification, setNotification] = useState(null);

  // Playground de prueba de pronósticos en vivo
  const [testSensor, setTestSensor] = useState('');
  const [testMetric, setTestMetric] = useState('temperature');
  const [testHorizon, setTestHorizon] = useState(6);
  const [testCadence, setTestCadence] = useState('15min');
  const [testRunning, setTestRunning] = useState(false);
  const [testResult, setTestResult] = useState(null);

  // Importador histórico por lotes (CSV / JSON - ej. 1 semana)
  const [batchSensorMode, setBatchSensorMode] = useState('EXISTING');
  const [batchSensorCode, setBatchSensorCode] = useState('');
  const [batchCustomCode, setBatchCustomCode] = useState('SENS-AULA-1W');
  const [batchFile, setBatchFile] = useState(null);
  const [batchAutoSync, setBatchAutoSync] = useState(true);
  const [batchImporting, setBatchImporting] = useState(false);
  const [batchResult, setBatchResult] = useState(null);

  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [lake, mlModels, sensorList, mlops] = await Promise.all([
        fetchDataLakeSummary().catch(() => null),
        fetchAnalyticsModels().catch(() => []),
        fetchAnalyticsSensors().catch(() => []),
        fetchMlopsStatus().catch(() => null)
      ]);
      setLakeSummary(lake);
      setModels(mlModels || []);
      setSensors(sensorList || []);
      setMlopsStatus(mlops);
      if (sensorList && sensorList.length > 0 && !testSensor) {
        setTestSensor(sensorList[0].sensor_code);
        setTestMetric(sensorList[0].metrics?.[0] || 'temperature');
      }
      if (sensorList && sensorList.length > 0 && !batchSensorCode) {
        setBatchSensorCode(sensorList[0].sensor_code);
      }
    } catch (err) {
      console.error("Error cargando metadatos del Lakehouse:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleSyncLake = async () => {
    setSyncing(true);
    try {
      const res = await syncDataLake();
      const bronzeCount = res.bronze_sync?.total_records ?? res.layers?.bronze?.total_rows ?? 0;
      const silverCount = (res.silver_15m_sync?.total_buckets || 0) + (res.silver_1h_sync?.total_buckets || 0);
      setNotification({
        type: 'success',
        title: 'Sincronización del Data Lake Completada',
        message: `Se sincronizaron ${bronzeCount} registros nuevos a Capa Bronce y ${silverCount} cubos a Capa Plata (${res.lake_total_mb} MB en Parquet). Compresión real: ${res.compression_savings_pct}%.`
      });
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        title: 'Error Sincronizando Data Lake',
        message: err.message || 'Error en el pipeline de sincronización'
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleBackfill = async () => {
    setBackfilling(true);
    try {
      const res = await backfillTelemetryAggregates(testCadence);
      setNotification({
        type: 'success',
        title: 'Cubos Temporales Regenerados',
        message: `Se calcularon ${res.total_buckets_created || 0} cubos agregados (${res.cadence}) sobre ${res.sensors_processed || 0} sensores.`
      });
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        title: 'Error Regenerando Agregados',
        message: err.message
      });
    } finally {
      setBackfilling(false);
    }
  };

  const handleRunMlopsCycle = async () => {
    setRunningCycle(true);
    try {
      const res = await runMlopsCycle(testCadence, false);
      setNotification({
        type: 'success',
        title: 'Ciclo MLOps + Drift Completado',
        message: `Evaluados ${res.pairs_evaluated ?? 0} pares sensor/métrica, reentrenados ${res.retrained_count ?? 0} modelos (${res.cycle_duration_seconds ?? 0} s).`
      });
      await loadAllData();
    } catch (err) {
      setNotification({
        type: 'error',
        title: 'Error en Ciclo MLOps',
        message: err.message
      });
    } finally {
      setRunningCycle(false);
    }
  };

  const handleDownloadSampleCsv = () => {
    const now = new Date();
    const lines = ['timestamp,temperature,humidity,co2'];
    // 24 horas de ejemplo cada 15 min (96 filas)
    for (let i = 95; i >= 0; i--) {
      const ts = new Date(now.getTime() - i * 15 * 60 * 1000);
      const hour = ts.getHours() + ts.getMinutes() / 60;
      const temp = (19.5 + 3.2 * Math.sin(((hour - 9) / 24) * 2 * Math.PI)).toFixed(2);
      const hum = (58 - 8 * Math.sin(((hour - 9) / 24) * 2 * Math.PI)).toFixed(1);
      const co2 = Math.round(hour >= 7 && hour <= 19 ? 540 + 210 * Math.sin(((hour - 7) / 12) * Math.PI) : 415);
      lines.push(`${ts.toISOString()},${temp},${hum},${co2}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla_telemetria_historica.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBatchImport = async () => {
    const targetCode = (batchSensorMode === 'CUSTOM' ? batchCustomCode : batchSensorCode).trim();
    if (!targetCode || !batchFile) return;
    setBatchImporting(true);
    setBatchResult(null);
    try {
      const res = await importTelemetryFile(targetCode, batchFile, batchAutoSync, '');
      setBatchResult(res);
      setNotification({
        type: 'success',
        title: `Dataset Histórico Importado (${res.sensor_code})`,
        message: `${res.records_inserted} registros nuevos indexados (${res.duration_days} días). Duplicados omitidos: ${res.duplicates_skipped}.`
      });
      await loadAllData();
      setTestSensor(res.sensor_code);
      if (res.metrics_discovered && res.metrics_discovered.length > 0) {
        setTestMetric(res.metrics_discovered[0]);
      }
    } catch (err) {
      setBatchResult({ error: err.message });
      setNotification({
        type: 'error',
        title: 'Error en Importación Histórica',
        message: err.message || 'No se pudo procesar el archivo CSV/JSON.'
      });
    } finally {
      setBatchImporting(false);
    }
  };

  const handleRunTestForecast = async () => {
    if (!testSensor) return;
    setTestRunning(true);
    setTestResult(null);
    const startTime = performance.now();
    try {
      const res = await fetchPredictiveForecast({
        sensor_code: testSensor,
        metric_key: testMetric,
        horizon_hours: Number(testHorizon),
        cadence: testCadence,
        use_weather: true
      });
      const elapsed = Math.round(performance.now() - startTime);
      setTestResult({ ...res, elapsed_ms: elapsed });
      // Recargar lista de modelos para mostrar el recién entrenado
      const updatedModels = await fetchAnalyticsModels().catch(() => []);
      setModels(updatedModels);
    } catch (err) {
      setTestResult({ error: err.message });
    } finally {
      setTestRunning(false);
    }
  };

  const MODEL_LABELS = {
    'XGBOOST_WEATHER_AWARE_SOTA': 'XGBoost SOTA + Clima Exógeno',
    'XGBOOST_AUTOREGRESSIVE_SOTA': 'XGBoost SOTA Autorregresivo',
    'RIDGE_CV_REGULARIZED': 'RidgeCV Regularizado (L2 + Escalado)',
    'RIDGE_REGULARIZED_FALLBACK': 'Ridge ML Adaptativo (L2)',
    'RIDGE_WEATHER_AWARE_ML': 'Ridge ML + Clima Exógeno',
    'AUTOREGRESSIVE_RIDGE_ML': 'Ridge ML Autorregresivo',
    'COLD_START_SEASONAL_NAIVE': 'Línea Base Estacional (Cold-Start)',
    'PRIOR_BIOCLIMATIC_BASELINE': 'Línea Base Bioclimática UCuenca',
    'HEURISTIC_PRIOR': 'Estimación Heurística'
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* 1. Header con Resumen de Arquitectura */}
      <div className="bg-white rounded-2xl border border-border p-5 shadow-xs flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
            <Database size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-text">Data Lakehouse Medallón & Gobernanza MLOps</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1 font-mono">
                <ShieldCheck size={12} /> {lakeSummary?.status || 'HEALTHY'}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 font-mono">
                Apache Parquet Snappy
              </span>
            </div>
            <p className="text-xs text-text-muted mt-1 max-w-2xl">
              Capa de persistencia analítica de alto rendimiento para series temporales IoT del Gemelo Digital UCuenca. Separa transacciones operacionales OLTP (SQLite/PostgreSQL) del motor de predicción vectorial OLAP.
            </p>
          </div>
        </div>

        {/* Botones de Acción */}
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <button
            onClick={loadAllData}
            disabled={loading}
            className="px-3 py-2 bg-surface-alt hover:bg-slate-100 text-text-muted hover:text-text border border-border rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
            title="Refrescar métricas"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Refrescar</span>
          </button>

          <button
            onClick={handleBackfill}
            disabled={backfilling}
            className="px-3.5 py-2 bg-surface-alt hover:bg-indigo-50 text-indigo-700 hover:text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Regenerar agregados continuos de 15 minutos en Capa Plata"
          >
            <Clock size={14} className={backfilling ? "animate-spin" : ""} />
            <span>{backfilling ? 'Regenerando...' : 'Regenerar Cubos Silver'}</span>
          </button>

          <button
            onClick={handleRunMlopsCycle}
            disabled={runningCycle}
            className="px-3.5 py-2 bg-surface-alt hover:bg-blue-50 text-uc-blue border border-blue-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Sincronizar Lakehouse + auditar Concept Drift y reentrenar si aplica"
          >
            <Cpu size={14} className={runningCycle ? "animate-spin" : ""} />
            <span>{runningCycle ? 'Ejecutando MLOps...' : 'Ciclo MLOps + Drift'}</span>
          </button>

          <button
            onClick={handleSyncLake}
            disabled={syncing}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowDownToLine size={14} className={syncing ? "animate-spin" : ""} />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar Data Lake Ahora'}</span>
          </button>
        </div>
      </div>

      {/* Política MLOps Automatizada */}
      {mlopsStatus && (
        <div className="bg-white rounded-2xl border border-border px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-uc-blue border border-blue-200 font-bold text-[10px] font-mono">
              SCHEDULER MLOps ACTIVO
            </span>
            <span className="text-text-muted font-mono text-[11px]">
              Reentreno TTL: <b>{Math.round((mlopsStatus.policy?.cache_ttl_seconds || 86400) / 3600)} h</b>
              {' · '}Auditoría Lakehouse/Drift: <b>cada {Math.round((mlopsStatus.scheduler_interval_seconds || 3600) / 60)} min</b>
              {' · '}Crecimiento datos: <b>&gt;{mlopsStatus.policy?.data_growth_threshold_pct ?? 15}%</b>
              {' · '}Concept Drift: <b>RMSE &gt; {mlopsStatus.policy?.concept_drift_rmse_ratio ?? 1.6}×</b>
              {' · '}Fuente: <b>Lakehouse Plata Parquet + Delta SQL</b>
            </span>
          </div>
          <div className="font-mono text-[11px] text-text-secondary flex items-center gap-3">
            <span>Ciclos: <b>{mlopsStatus.cycles_completed ?? 0}</b></span>
            <span>Ground-Truth: <b>{mlopsStatus.ground_truth_evaluations_count ?? 0}</b> pts</span>
            <span>Drift Retrains: <b>{mlopsStatus.drift_retrains_total ?? 0}</b></span>
          </div>
        </div>
      )}

      {/* Notificación Toast */}
      {notification && (
        <div className={`p-4 rounded-xl border flex items-start justify-between gap-3 animate-fadeIn ${notification.type === 'success'
          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
          : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}>
          <div className="flex items-start gap-2.5">
            {notification.type === 'success' ? (
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
            )}
            <div>
              <h4 className="text-xs font-bold">{notification.title}</h4>
              <p className="text-xs mt-0.5 opacity-90">{notification.message}</p>
            </div>
          </div>
          <button
            onClick={() => setNotification(null)}
            className="text-xs opacity-60 hover:opacity-100 font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* 2. Tarjetas de Métricas Globales del Lakehouse */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Archivos Parquet */}
        <div className="bg-white p-4 rounded-2xl border border-border shadow-xs">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-xs font-semibold">Archivos Parquet</span>
            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FileCode size={15} />
            </div>
          </div>
          <div className="text-2xl font-black text-text font-mono">
            {lakeSummary?.total_files?.toLocaleString() || 0}
          </div>
          <div className="text-[11px] text-text-muted mt-1">Particionados por sensor y métrica</div>
        </div>

        {/* Registros Indexados */}
        <div className="bg-white p-4 rounded-2xl border border-border shadow-xs">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-xs font-semibold">Registros Indexados</span>
            <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Layers size={15} />
            </div>
          </div>
          <div className="text-2xl font-black text-text font-mono">
            {lakeSummary?.total_rows?.toLocaleString() || 0}
          </div>
          <div className="text-[11px] text-emerald-700 font-medium mt-1">
            {lakeSummary?.layers?.bronze?.total_rows?.toLocaleString() || 0} crudos + {lakeSummary?.layers?.silver?.total_rows?.toLocaleString() || 0} agregados
          </div>
        </div>

        {/* Tamaño en Disco */}
        <div className="bg-white p-4 rounded-2xl border border-border shadow-xs">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-xs font-semibold">Tamaño Data Lake</span>
            <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <HardDrive size={15} />
            </div>
          </div>
          <div className="text-2xl font-black text-text font-mono">
            {lakeSummary?.lake_total_mb || 0} <span className="text-xs font-normal text-text-muted">MB</span>
          </div>
          <div className="text-[11px] text-text-muted mt-1">
            BD Operacional: {lakeSummary?.sqlite_db_size_mb || 0} MB
          </div>
        </div>

        {/* Tasa de Compresión */}
        <div className="bg-white p-4 rounded-2xl border border-border shadow-xs">
          <div className="flex items-center justify-between text-text-muted mb-2">
            <span className="text-xs font-semibold">Eficiencia de Compresión</span>
            <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <TrendingUp size={15} />
            </div>
          </div>
          <div className="text-2xl font-black text-purple-700 font-mono">
            {lakeSummary?.compression_ratio_pct || 0}%
          </div>
          <div className="text-[11px] text-purple-800 font-medium mt-1">
            Ahorro de espacio vs BBDD tabular
          </div>
        </div>
      </div>

      {/* 3. Arquitectura Medallón: Capa Bronce, Plata y Oro */}
      <div>
        <h3 className="text-xs font-bold text-text uppercase tracking-wider mb-3 flex items-center gap-2">
          <Layers size={14} className="text-indigo-600" />
          <span>Estructura de Capas Medallón (ISO 19650 / Parquet SOTA)</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Capa Bronce */}
          <div className="bg-white rounded-2xl border border-amber-200/80 p-5 shadow-xs relative overflow-hidden group hover:border-amber-400 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-100/40 rounded-full blur-xl pointer-events-none"></div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-amber-600"></span>
                <h4 className="font-bold text-sm text-text">Capa Bronce (Raw)</h4>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold border border-amber-200">
                Inalterable
              </span>
            </div>
            <p className="text-xs text-text-muted mb-4 min-h-[36px]">
              Ingesta cruda de alta frecuencia desde brokers MQTT y endpoints HTTP. Almacenamiento columnar comprimido por partición de sensor.
            </p>
            <div className="space-y-2 border-t border-border pt-3 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Particiones / Archivos:</span>
                <span className="font-mono font-bold">{lakeSummary?.layers?.bronze?.files_count || 0}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Filas Totales:</span>
                <span className="font-mono font-bold">{lakeSummary?.layers?.bronze?.total_rows?.toLocaleString() || 0}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Espacio en Disco:</span>
                <span className="font-mono font-bold">{lakeSummary?.layers?.bronze?.size_mb || 0} MB</span>
              </div>
              <div className="text-[10px] text-text-muted font-mono bg-surface-alt p-2 rounded-lg mt-2 truncate">
                bronze/sensor_code=&#123;id&#125;/raw.parquet
              </div>
            </div>
          </div>

          {/* Capa Plata */}
          <div className="bg-white rounded-2xl border border-slate-300 p-5 shadow-xs relative overflow-hidden group hover:border-indigo-400 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-100/40 rounded-full blur-xl pointer-events-none"></div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-slate-400"></span>
                <h4 className="font-bold text-sm text-text">Capa Plata (Curated)</h4>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold border border-slate-200">
                Clean Aggregates
              </span>
            </div>
            <p className="text-xs text-text-muted mb-4 min-h-[36px]">
              Series temporales uniformes con cadencia regular (15 min / 1 h). Rechazo de outliers y pre-cálculo de media, min, max y desviación.
            </p>
            <div className="space-y-2 border-t border-border pt-3 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Cubos Parquet:</span>
                <span className="font-mono font-bold">{lakeSummary?.layers?.silver?.files_count || 0}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Cubos Temporales:</span>
                <span className="font-mono font-bold">{lakeSummary?.layers?.silver?.total_rows?.toLocaleString() || 0}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Espacio en Disco:</span>
                <span className="font-mono font-bold">{lakeSummary?.layers?.silver?.size_mb || 0} MB</span>
              </div>
              <div className="text-[10px] text-text-muted font-mono bg-surface-alt p-2 rounded-lg mt-2 truncate">
                silver/sensor_code=&#123;id&#125;/metric=&#123;k&#125;/agg_15min.parquet
              </div>
            </div>
          </div>

          {/* Capa Oro */}
          <div className="bg-white rounded-2xl border border-yellow-300 p-5 shadow-xs relative overflow-hidden group hover:border-yellow-500 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-yellow-100/40 rounded-full blur-xl pointer-events-none"></div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-yellow-500"></span>
                <h4 className="font-bold text-sm text-text">Capa Oro (Feature Store)</h4>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-yellow-50 text-yellow-800 font-semibold border border-yellow-200">
                ML Ready
              </span>
            </div>
            <p className="text-xs text-text-muted mb-4 min-h-[36px]">
              Matrices de características para entrenamiento rápido de XGBoost: retardos temporales (t-1, t-2, t-24), clima Open-Meteo y horario de clases UCuenca.
            </p>
            <div className="space-y-2 border-t border-border pt-3 text-xs">
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Matrices de Entrenamiento:</span>
                <span className="font-mono font-bold">{lakeSummary?.layers?.gold?.files_count || 0}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Instancias Pre-Calculadas:</span>
                <span className="font-mono font-bold">{lakeSummary?.layers?.gold?.total_rows?.toLocaleString() || 0}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-text-muted">Tiempo de Carga ML:</span>
                <span className="font-mono font-bold text-emerald-600">&lt; 2 ms (In-Memory)</span>
              </div>
              <div className="text-[10px] text-text-muted font-mono bg-surface-alt p-2 rounded-lg mt-2 truncate">
                gold/sensor_code=&#123;id&#125;/features.parquet
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. MLOps Model Registry: Catálogo de Modelos Entrenados */}
      <div className="bg-white rounded-2xl border border-border shadow-xs overflow-hidden">
        <div className="p-4 border-b border-border bg-gradient-to-r from-slate-50 to-indigo-50/30 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Cpu size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-text flex items-center gap-2">
                <span>Registro de Modelos ML Entrenados (MLOps Registry)</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-semibold">
                  {models.length} modelos
                </span>
              </h3>
              <p className="text-[11px] text-text-muted">
                Trazabilidad completa de algoritmos, hiperparámetros y métricas de validación cruzada TimeSeriesSplit.
              </p>
            </div>
          </div>
        </div>

        {models.length === 0 ? (
          <div className="p-8 text-center text-text-muted text-xs">
            No hay modelos registrados aún. Ejecuta un pronóstico en el widget del tablero o en el probador inferior para registrar el primer modelo en el catálogo MLOps.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-alt/70 text-text-muted font-semibold border-b border-border">
                  <th className="py-2.5 px-4">Sensor / Métrica</th>
                  <th className="py-2.5 px-4">Algoritmo</th>
                  <th className="py-2.5 px-4">Métricas de Validación (CV)</th>
                  <th className="py-2.5 px-4">Muestras</th>
                  <th className="py-2.5 px-4">Entrenado el</th>
                  <th className="py-2.5 px-4">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono">
                {models.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-text">{m.sensor_code}</div>
                      <div className="text-[11px] text-text-muted">{m.metric_key}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200 text-[11px]">
                        {MODEL_LABELS[m.algorithm] || m.algorithm}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px]">
                      {m.metrics ? (
                        <div className="flex items-center gap-3">
                          <span className="text-slate-700">RMSE: <b>{m.metrics.rmse ?? '--'}</b></span>
                          <span className="text-slate-700">MAE: <b>{m.metrics.mae ?? '--'}</b></span>
                          <span className={`${(m.metrics.r2 || 0) >= 0.5 ? 'text-emerald-700 font-bold' : 'text-amber-700'}`}>
                            R²: <b>{m.metrics.r2 ?? '--'}</b>
                          </span>
                        </div>
                      ) : (
                        <span className="text-text-muted">--</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-text-muted">
                      {m.sample_count} cubos
                    </td>
                    <td className="py-3 px-4 text-text-muted text-[11px]">
                      {m.trained_at ? new Date(m.trained_at).toLocaleString() : '--'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        <Check size={11} /> {m.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 5. Importador Histórico por Lotes (CSV / JSON - ej. 1 Semana) */}
      <div className="bg-white rounded-2xl border border-border p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={18} className="text-emerald-600" />
            <div>
              <h3 className="font-bold text-sm text-text">
                Importador Histórico por Lotes (CSV / JSON — Validación Offline 1 Semana+)
              </h3>
              <p className="text-[11px] text-text-muted">
                Carga series capturadas fuera de línea con normalización canónica idempotente, cubos 15m/1h e indexación Bronce/Plata Parquet.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            className="px-3 py-1.5 rounded-xl border border-border bg-surface-alt hover:bg-slate-100 text-[11px] font-semibold text-text flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Download size={13} />
            <span>Descargar Plantilla CSV</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="font-semibold text-text block mb-1">Destino del Sensor:</label>
            <select
              value={batchSensorMode}
              onChange={(e) => setBatchSensorMode(e.target.value)}
              className="w-full bg-surface-alt border border-border rounded-xl p-2 font-mono text-xs cursor-pointer"
            >
              <option value="EXISTING">Sensor existente</option>
              <option value="CUSTOM">Crear / código nuevo</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-text block mb-1">Código de Sensor:</label>
            {batchSensorMode === 'EXISTING' ? (
              <select
                value={batchSensorCode}
                onChange={(e) => setBatchSensorCode(e.target.value)}
                className="w-full bg-surface-alt border border-border rounded-xl p-2 font-mono text-xs cursor-pointer"
              >
                {sensors.map(s => (
                  <option key={s.id || s.sensor_code} value={s.sensor_code}>
                    {s.sensor_code} ({s.name || s.type})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={batchCustomCode}
                onChange={(e) => setBatchCustomCode(e.target.value)}
                placeholder="ej. SENS-AULA-1W"
                className="w-full bg-surface-alt border border-border rounded-xl p-2 font-mono text-xs"
              />
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="font-semibold text-text block mb-1">Archivo de Telemetría (.csv o .json):</label>
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={(e) => setBatchFile(e.target.files?.[0] || null)}
              className="w-full bg-surface-alt border border-border rounded-xl p-1.5 text-xs file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs text-text cursor-pointer select-none">
            <input
              type="checkbox"
              checked={batchAutoSync}
              onChange={(e) => setBatchAutoSync(e.target.checked)}
              className="rounded border-border text-indigo-600 focus:ring-indigo-500"
            />
            <span>Sincronizar automáticamente Lakehouse Medallón (Bronce/Plata) y cubos 15m/1h</span>
          </label>

          <button
            type="button"
            onClick={handleBatchImport}
            disabled={batchImporting || !batchFile || !(batchSensorMode === 'CUSTOM' ? batchCustomCode.trim() : batchSensorCode)}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Upload size={14} className={batchImporting ? 'animate-pulse' : ''} />
            <span>{batchImporting ? 'Importando e Indexando...' : 'Importar Dataset Histórico'}</span>
          </button>
        </div>

        {batchResult && (
          <div className="mt-2 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60 text-xs space-y-2 animate-fadeIn">
            {batchResult.error ? (
              <div className="flex items-center gap-2 text-rose-700 font-semibold">
                <AlertCircle size={15} />
                <span>{batchResult.error}</span>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-emerald-900">
                    Carga completada para {batchResult.sensor_code} · Ventana cubierta: {batchResult.duration_days} días
                  </span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-200 text-emerald-900 font-bold">
                    {batchResult.lake_synced ? 'BRONZE + SILVER SYNC OK' : 'OLTP ONLY'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                  <div className="bg-white p-2 rounded-lg border border-emerald-100">
                    <span className="text-text-muted text-[10px] block">Filas Leídas</span>
                    <span className="font-bold text-slate-800">{batchResult.rows_received}</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-emerald-100">
                    <span className="text-text-muted text-[10px] block">Registros Nuevos</span>
                    <span className="font-bold text-emerald-700">{batchResult.records_inserted}</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-emerald-100">
                    <span className="text-text-muted text-[10px] block">Duplicados Omitidos</span>
                    <span className="font-bold text-slate-600">{batchResult.duplicates_skipped}</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-emerald-100">
                    <span className="text-text-muted text-[10px] block">Métricas</span>
                    <span className="font-bold text-indigo-700 truncate block">{(batchResult.metrics_discovered || []).join(', ')}</span>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* 6. Playground Interactivo de Prueba de Predicción */}
      <div className="bg-white rounded-2xl border border-border p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Sparkles size={18} className="text-indigo-600" />
            <h3 className="font-bold text-sm text-text">
              Probador de Inferencia & Reentrenamiento en Tiempo Real
            </h3>
          </div>
          <span className="text-[11px] text-text-muted hidden sm:inline">
            Lee de la Capa Plata Parquet y aplica XGBoost / Ridge SOTA al vuelo
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="font-semibold text-text block mb-1">Sensor:</label>
            <select
              value={testSensor}
              onChange={(e) => {
                setTestSensor(e.target.value);
                const s = sensors.find(item => item.sensor_code === e.target.value);
                if (s && s.metrics && s.metrics.length > 0) {
                  setTestMetric(s.metrics[0]);
                }
              }}
              className="w-full bg-surface-alt border border-border rounded-xl p-2 font-mono text-xs cursor-pointer"
            >
              {sensors.map(s => (
                <option key={s.id || s.sensor_code} value={s.sensor_code}>
                  {s.sensor_code} ({s.name || s.type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-semibold text-text block mb-1">Métrica:</label>
            <select
              value={testMetric}
              onChange={(e) => setTestMetric(e.target.value)}
              className="w-full bg-surface-alt border border-border rounded-xl p-2 font-mono text-xs cursor-pointer"
            >
              {(() => {
                const s = sensors.find(item => item.sensor_code === testSensor);
                const metricsList = s?.metrics || ['temperature', 'humidity', 'co2', 'power', 'value'];
                return metricsList.map(m => (
                  <option key={m} value={m}>{m}</option>
                ));
              })()}
            </select>
          </div>

          <div>
            <label className="font-semibold text-text block mb-1">Horizonte de Pronóstico:</label>
            <select
              value={testHorizon}
              onChange={(e) => setTestHorizon(Number(e.target.value))}
              className="w-full bg-surface-alt border border-border rounded-xl p-2 font-mono text-xs cursor-pointer"
            >
              <option value={3}>3 horas futuras</option>
              <option value={6}>6 horas futuras</option>
              <option value={12}>12 horas futuras</option>
              <option value={24}>24 horas (Día Completo)</option>
              <option value={48}>48 horas (Fin de Semana)</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-text block mb-1">Cadencia (Δt):</label>
            <select
              value={testCadence}
              onChange={(e) => setTestCadence(e.target.value)}
              className="w-full bg-surface-alt border border-border rounded-xl p-2 font-mono text-xs cursor-pointer"
            >
              <option value="15min">15 minutos (Alta Densidad)</option>
              <option value="1h">1 hora (Macro Tendencia)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            onClick={handleRunTestForecast}
            disabled={testRunning || !testSensor}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Play size={14} className={testRunning ? "animate-spin" : "fill-current"} />
            <span>{testRunning ? "Entrenando e Infiriendo..." : "Ejecutar Pronóstico de Prueba"}</span>
          </button>
        </div>

        {/* Resultado del Test */}
        {testResult && (
          <div className="mt-4 p-4 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-3 animate-fadeIn">
            {testResult.error ? (
              <div className="flex items-center gap-2 text-rose-700 text-xs font-semibold">
                <AlertCircle size={16} />
                <span>Error en la predicción: {testResult.error}</span>
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-indigo-200 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-indigo-900">
                      Pronóstico Exitoso ({testResult.forecast_points?.length || 0} puntos proyectados)
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-200 text-indigo-900 font-bold">
                      {testResult.elapsed_ms} ms
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-indigo-800">
                    Modelo: <b>{MODEL_LABELS[testResult.model_used] || testResult.model_used}</b>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                  <div className="bg-white p-2.5 rounded-lg border border-indigo-100">
                    <span className="text-text-muted text-[10px] block">RMSE Validación</span>
                    <span className="font-bold text-slate-800 text-sm">{testResult.metrics?.rmse ?? '--'}</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-indigo-100">
                    <span className="text-text-muted text-[10px] block">Coeficiente R²</span>
                    <span className="font-bold text-emerald-700 text-sm">{testResult.metrics?.r2 ?? '--'}</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-indigo-100">
                    <span className="text-text-muted text-[10px] block">Pico Proyectado</span>
                    <span className="font-bold text-indigo-700 text-sm">{testResult.exogenous_summary?.predicted_peak_value ?? '--'}</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-indigo-100">
                    <span className="text-text-muted text-[10px] block">Muestras de Entrenamiento</span>
                    <span className="font-bold text-slate-800 text-sm">{testResult.training_sample_count ?? 0}</span>
                  </div>
                </div>

                {testResult.feature_importances && Object.keys(testResult.feature_importances).length > 0 && (
                  <div className="pt-2 text-xs">
                    <span className="font-bold text-indigo-900 block mb-1">Explicabilidad (Importancia de Variables):</span>
                    <div className="flex flex-wrap gap-1.5 font-mono">
                      {Object.entries(testResult.feature_importances).slice(0, 5).map(([feat, imp]) => (
                        <span key={feat} className="px-2 py-0.5 bg-white border border-indigo-200 rounded text-[10px] text-indigo-800">
                          {feat}: <b>{(imp * 100).toFixed(1)}%</b>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {testResult.suggested_actions && testResult.suggested_actions.length > 0 && (
                  <div className="pt-2 text-xs">
                    <span className="font-bold text-amber-900 block mb-1">Acciones Bioclimáticas Automatizadas Sugeridas:</span>
                    <div className="space-y-1">
                      {testResult.suggested_actions.map((act, idx) => (
                        <div key={idx} className="p-2 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 flex items-center gap-2">
                          <Zap size={14} className="text-amber-600 shrink-0" />
                          <span><b>{act.rule_name}:</b> {act.trigger_condition} — {act.recommended_action} (Nivel: <b>{act.severity}</b>)</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* 7. Diagrama de Linaje Científico */}
      <div className="bg-white rounded-2xl border border-border p-5 shadow-xs">
        <h3 className="text-xs font-bold text-text uppercase tracking-wider mb-3 flex items-center gap-2">
          <Info size={14} className="text-indigo-600" />
          <span>Flujo de Datos e Integración con Gemelo Digital 3D</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-7 gap-2.5 text-center text-xs items-center">
          <div className="bg-surface-alt p-3 rounded-xl border border-border flex flex-col items-center justify-center h-full">
            <span className="font-bold text-text">1. IoT Vivo / Batch CSV</span>
            <span className="text-[10px] text-text-muted mt-1">MQTT, REST o lotes históricos (1 semana+)</span>
          </div>
          <div className="hidden sm:flex items-center justify-center text-indigo-400">
            <ChevronRight size={18} />
          </div>
          <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200 flex flex-col items-center justify-center h-full">
            <span className="font-bold text-amber-900">2. Bronce (Parquet)</span>
            <span className="text-[10px] text-amber-700 mt-1">Particiones inmutables por watermark</span>
          </div>
          <div className="hidden sm:flex items-center justify-center text-indigo-400">
            <ChevronRight size={18} />
          </div>
          <div className="bg-slate-100 p-3 rounded-xl border border-slate-300 flex flex-col items-center justify-center h-full">
            <span className="font-bold text-slate-800">3. Plata (15m / 1h Upsert)</span>
            <span className="text-[10px] text-slate-600 mt-1">Cubos curados e hidratación híbrida</span>
          </div>
          <div className="hidden sm:flex items-center justify-center text-indigo-400">
            <ChevronRight size={18} />
          </div>
          <div className="bg-indigo-50/70 p-3 rounded-xl border border-indigo-200 flex flex-col items-center justify-center h-full">
            <span className="font-bold text-indigo-900">4. MLOps 24h / 60m</span>
            <span className="text-[10px] text-indigo-700 mt-1">Conformal 95% + auditoría Drift</span>
          </div>
        </div>
      </div>
    </div>
  );
}
