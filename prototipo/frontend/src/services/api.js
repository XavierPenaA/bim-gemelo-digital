const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

export async function fetchModels() {
  const res = await fetch(`${API_BASE}/admin/models`);
  if (!res.ok) throw new Error("Failed to fetch models");
  return res.json();
}

export async function uploadModel(name, file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(`${API_BASE}/admin/models/upload?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    body: formData
  });
  if (!res.ok) throw new Error("Failed to upload model");
  return res.json();
}

export async function deleteModel(id) {
  const res = await fetch(`${API_BASE}/admin/models/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error("Failed to delete model");
  return res.json();
}

export async function reconvertModel(id) {
  const res = await fetch(`${API_BASE}/admin/models/${id}/reconvert`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error reconvirtiendo modelo a .frag");
  }
  return res.json();
}


export async function fetchSensors() {
  const res = await fetch(`${API_BASE}/admin/sensors`);
  if (!res.ok) throw new Error("Failed to fetch sensors");
  return res.json();
}

export async function createSensor(sensorCode, type, description, config = {}) {
  const res = await fetch(`${API_BASE}/admin/sensors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sensor_code: sensorCode, type, description, ...config })
  });
  if (!res.ok) throw new Error("Failed to create sensor");
  return res.json();
}

export async function deleteSensor(id) {
  const res = await fetch(`${API_BASE}/admin/sensors/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error("Failed to delete sensor");
  return res.json();
}

export async function updateSensor(id, sensorCode, type, description, config = {}) {
  const res = await fetch(`${API_BASE}/admin/sensors/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sensor_code: sensorCode, type, description, ...config })
  });
  if (!res.ok) throw new Error("Failed to update sensor");
  return res.json();
}

export async function patchSensorStatus(id, status) {
  const res = await fetch(`${API_BASE}/admin/sensors/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  if (!res.ok) throw new Error("Failed to update sensor status");
  return res.json();
}

export async function sendDeviceCommand(deviceId, method, params = true) {
  const res = await fetch(`${API_BASE}/devices/${encodeURIComponent(deviceId)}/command`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, params })
  });
  if (!res.ok) throw new Error("Failed to send command to device");
  return res.json();
}

export async function fetchBindings() {
  const res = await fetch(`${API_BASE}/admin/bindings`);
  if (!res.ok) throw new Error("Failed to fetch bindings");
  return res.json();
}

export async function createBinding(modelId, sensorId, ifcGlobalId, coordinates = null) {
  const res = await fetch(`${API_BASE}/admin/bindings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model_id: modelId,
      sensor_id: sensorId,
      ifc_global_id: ifcGlobalId,
      coordinates: coordinates
    })
  });
  if (!res.ok) throw new Error("Failed to create binding");
  return res.json();
}

export async function deleteBinding(id) {
  const res = await fetch(`${API_BASE}/admin/bindings/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error("Failed to delete binding");
  return res.json();
}

// --- Métodos de Gestión de Activos BIM y Préstamos ---

export async function fetchAssets() {
  const res = await fetch(`${API_BASE}/assets`);
  if (!res.ok) throw new Error("Failed to fetch assets");
  return res.json();
}

export async function getAsset(identifier) {
  const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(identifier)}`);
  if (!res.ok) return null;
  return res.json();
}

export async function saveAsset(assetData) {
  const res = await fetch(`${API_BASE}/assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(assetData)
  });
  if (!res.ok) throw new Error("Failed to save asset");
  return res.json();
}

export async function updateAsset(id, data) {
  const res = await fetch(`${API_BASE}/assets/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error("Failed to update asset");
  return res.json();
}

export async function returnAsset(id) {
  const res = await fetch(`${API_BASE}/assets/${id}/return`, {
    method: 'POST'
  });
  if (!res.ok) throw new Error("Failed to return asset");
  return res.json();
}

export async function reassignAsset(id, newSpace = null) {
  const res = await fetch(`${API_BASE}/assets/${id}/reassign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(newSpace ? { new_space: newSpace } : {})
  });
  if (!res.ok) throw new Error("Failed to reassign asset");
  return res.json();
}

export async function deleteAsset(id) {
  const res = await fetch(`${API_BASE}/assets/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error("Failed to delete asset");
  return res.json();
}

export async function fetchIfcSpaces(modelId = null) {
  const params = new URLSearchParams();
  if (modelId && modelId !== 'ALL') params.append('model_id', modelId);
  const url = `${API_BASE}/ifc/spaces${params.toString() ? `?${params.toString()}` : ''}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to fetch IFC spaces");
  return res.json();
}

export async function fetchAssetHistory(assetId) {
  const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(assetId)}/history`);
  if (!res.ok) return [];
  return res.json();
}

export async function revertAssetHistory(assetId, historyId) {
  const res = await fetch(`${API_BASE}/assets/${encodeURIComponent(assetId)}/revert/${encodeURIComponent(historyId)}`, {
    method: 'POST'
  });
  if (!res.ok) throw new Error("Failed to revert asset to history milestone");
  return res.json();
}

export async function fetchIfcModels() {
  const res = await fetch(`${API_BASE}/ifc/models`);
  if (!res.ok) return [];
  return res.json();
}

export async function fetchIfcElements(modelId = null, space = null) {
  const params = new URLSearchParams();
  if (modelId && modelId !== 'ALL') params.append('model_id', modelId);
  if (space && space !== 'ALL') params.append('space', space);
  const res = await fetch(`${API_BASE}/ifc/elements?${params.toString()}`);
  if (!res.ok) return [];
  return res.json();
}

export async function importSpaceAssets(elements) {
  const res = await fetch(`${API_BASE}/ifc/import-space-assets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(elements)
  });
  if (!res.ok) throw new Error("Error al importar activos de espacio");
  return res.json();
}

export async function fetchNetworkInfo() {
  try {
    const res = await fetch(`${API_BASE}/system/network-info`);
    if (res.ok) return await res.json();
  } catch { }
  return { local_ip: 'localhost', phone_url: window.location.origin };
}

// --- Integraciones IoT Seguras (ThingsBoard & MQTT TLS) ---

export async function thingsboardLogin(host, username, password) {
  const res = await fetch(`${API_BASE}/integrations/thingsboard/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host, username, password })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error al conectar con ThingsBoard");
  }
  return res.json();
}

export async function thingsboardGetDevices(host, token) {
  const res = await fetch(`${API_BASE}/integrations/thingsboard/devices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host, token })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error obteniendo dispositivos de ThingsBoard");
  }
  return res.json();
}

export async function thingsboardGetKeys(host, token, deviceId) {
  const res = await fetch(`${API_BASE}/integrations/thingsboard/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host, token, device_id: deviceId })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error consultando variables de telemetría");
  }
  return res.json();
}

export async function thingsboardGetLatest(host, token, deviceId, keys) {
  const res = await fetch(`${API_BASE}/integrations/thingsboard/latest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host, token, device_id: deviceId, keys })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error consultando valores actuales");
  }
  return res.json();
}

export async function testMqttConnection(host, port, useTls, username, password) {
  const res = await fetch(`${API_BASE}/integrations/mqtt/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host, port: parseInt(port) || 1883, use_tls: !!useTls, username, password })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Fallo en la prueba de conexión MQTT");
  }
  return res.json();
}

export async function sniffMqttTopic(host, port, topic, useTls = false, username = null, password = null) {
  const res = await fetch(`${API_BASE}/integrations/mqtt/sniff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ host, port: parseInt(port) || 1883, topic, use_tls: !!useTls, username, password })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error descubriendo variables del tópico MQTT");
  }
  return res.json();
}

export async function batchCreateSensors(sensorsList) {
  const res = await fetch(`${API_BASE}/sensors/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sensors: sensorsList })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error registrando lote de sensores");
  }
  return res.json();
}

export async function fetchAnalyticsSensors() {
  const res = await fetch(`${API_BASE}/analytics/sensors`);
  if (!res.ok) return [];
  return res.json();
}

export async function fetchAnalyticsHistory(sensorCode, metricKey = null, timeRange = '24h', resample = null) {
  const params = new URLSearchParams();
  if (metricKey) params.append('metric_key', metricKey);
  if (timeRange) params.append('time_range', timeRange);
  if (resample) params.append('resample', resample);
  const url = `${API_BASE}/analytics/history/${encodeURIComponent(sensorCode)}?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error obteniendo analítica histórica");
  }
  return res.json();
}
export async function queryBIHistory(queryData) {
  const res = await fetch(`${API_BASE}/analytics/bi-query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(queryData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error ejecutando consulta BI histórica");
  }
  return res.json();
}

export async function purgeOrphanTelemetry() {
  const res = await fetch(`${API_BASE}/analytics/history/purge-orphans`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error("Error purgando telemetría huérfana");
  return res.json();
}

export async function deleteAllSensors() {
  const res = await fetch(`${API_BASE}/admin/sensors/all`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error("Error eliminando todos los sensores");
  return res.json();
}

// --- Motor de Reglas y Automatizaciones (Rule Engine) ---
export async function fetchRules() {
  const res = await fetch(`${API_BASE}/rules`);
  if (!res.ok) throw new Error("Error obteniendo reglas de automatización");
  return res.json();
}

export async function createRule(ruleData) {
  const res = await fetch(`${API_BASE}/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ruleData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error creando regla de automatización");
  }
  return res.json();
}

export async function updateRule(id, ruleData) {
  const res = await fetch(`${API_BASE}/rules/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ruleData)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error actualizando regla de automatización");
  }
  return res.json();
}

export async function toggleRule(id) {
  const res = await fetch(`${API_BASE}/rules/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH'
  });
  if (!res.ok) throw new Error("Error cambiando estado de la regla");
  return res.json();
}

export async function deleteRule(id) {
  const res = await fetch(`${API_BASE}/rules/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error("Error eliminando regla de automatización");
  return res.json();
}

// =====================================================================
// SERVICIOS ANALÍTICOS Y CLIMA (Spec v1.1.0)
// =====================================================================

export async function fetchWeatherForecast(hours = 24) {
  const res = await fetch(`${API_BASE}/weather/forecast?hours=${hours}`);
  if (!res.ok) throw new Error("Error obteniendo pronóstico meteorológico de Cuenca");
  return res.json();
}

export async function fetchPredictiveForecast(sensorCodeOrOpts, metricKey = "temperature", horizonHours = 6, extraOpts = {}) {
  let payload;
  if (typeof sensorCodeOrOpts === 'object' && sensorCodeOrOpts !== null) {
    payload = {
      sensor_code: sensorCodeOrOpts.sensor_code,
      metric_key: sensorCodeOrOpts.metric_key || "temperature",
      horizon_hours: sensorCodeOrOpts.horizon_hours ?? 6,
      cadence: sensorCodeOrOpts.cadence || null,
      include_weather_exogenous:
        sensorCodeOrOpts.include_weather_exogenous !== undefined
          ? sensorCodeOrOpts.include_weather_exogenous
          : (sensorCodeOrOpts.use_weather ?? true),
      force_retrain: !!sensorCodeOrOpts.force_retrain
    };
  } else {
    payload = {
      sensor_code: sensorCodeOrOpts,
      metric_key: metricKey,
      horizon_hours: horizonHours,
      cadence: extraOpts.cadence || null,
      include_weather_exogenous:
        extraOpts.include_weather_exogenous !== undefined ? extraOpts.include_weather_exogenous : true,
      force_retrain: !!extraOpts.force_retrain
    };
  }

  const res = await fetch(`${API_BASE}/analytics/forecast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(`Error calculando predicción para ${payload.sensor_code}`);
  return res.json();
}

export async function retrainModel(sensorCode, metricKey = "temperature", cadence = "15min", horizonHours = 6) {
  const params = new URLSearchParams({
    sensor_code: sensorCode,
    metric_key: metricKey,
    cadence,
    horizon_hours: String(horizonHours)
  });
  const res = await fetch(`${API_BASE}/analytics/models/retrain?${params.toString()}`, {
    method: 'POST'
  });
  if (!res.ok) throw new Error(`Error reentrenando modelo para ${sensorCode}`);
  return res.json();
}

export async function fetchForecastEvaluations(sensorCode = null) {
  const url = sensorCode
    ? `${API_BASE}/analytics/evaluations?sensor_code=${encodeURIComponent(sensorCode)}`
    : `${API_BASE}/analytics/evaluations`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Error consultando auditoría ground-truth");
  return res.json();
}

export async function fetchPreventiveAnomalies() {
  const res = await fetch(`${API_BASE}/analytics/preventive-anomalies`);
  if (!res.ok) throw new Error("Error obteniendo reporte de anomalías preventivas");
  return res.json();
}

export async function runAnomalyCheck(sensorCode, metricKey = "temperature", windowHours = 48) {
  const res = await fetch(`${API_BASE}/analytics/check-anomalies/${encodeURIComponent(sensorCode)}?metric_key=${encodeURIComponent(metricKey)}&window_hours=${windowHours}`, {
    method: 'POST'
  });
  if (!res.ok) throw new Error(`Error evaluando anomalías para ${sensorCode}`);
  return res.json();
}

export async function ingestUniversalTelemetry(sensorCode, metrics, states = {}) {
  const res = await fetch(`${API_BASE}/telemetry/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sensor_code: sensorCode,
      metrics,
      states
    })
  });
  if (!res.ok) throw new Error(`Error enviando telemetría para ${sensorCode}`);
  return res.json();
}

// --- Data Lakehouse Medallion (Apache Parquet) ---
export async function fetchDataLakeSummary() {
  const res = await fetch(`${API_BASE}/datalake/summary`);
  if (!res.ok) throw new Error("Error consultando estado del Data Lake");
  return res.json();
}

export async function syncDataLake() {
  const res = await fetch(`${API_BASE}/datalake/sync`, {
    method: 'POST'
  });
  if (!res.ok) throw new Error("Error sincronizando Data Lake Parquet");
  return res.json();
}

export async function fetchAnalyticsModels() {
  const res = await fetch(`${API_BASE}/analytics/models`);
  if (!res.ok) throw new Error("Error consultando modelos registrados en MLOps");
  return res.json();
}

export async function backfillTelemetryAggregates(cadence = "15min") {
  const res = await fetch(`${API_BASE}/analytics/aggregates/backfill?cadence=${encodeURIComponent(cadence)}`, {
    method: 'POST'
  });
  if (!res.ok) throw new Error("Error regenerando cubos de agregados temporales");
  return res.json();
}

export async function fetchMlopsStatus() {
  const res = await fetch(`${API_BASE}/analytics/mlops-status`);
  if (!res.ok) throw new Error("Error consultando estado MLOps");
  return res.json();
}

export async function runMlopsCycle(cadence = "15min", forceRetrain = false) {
  const params = new URLSearchParams({ cadence, force_retrain: String(forceRetrain) });
  const res = await fetch(`${API_BASE}/analytics/mlops/run-cycle?${params.toString()}`, {
    method: 'POST'
  });
  if (!res.ok) throw new Error("Error ejecutando ciclo MLOps y sincronización Lakehouse");
  return res.json();
}

export async function importTelemetryFile(sensorCode, file, autoSyncLake = true, unit = '') {
  const formData = new FormData();
  formData.append('file', file);
  const params = new URLSearchParams({
    auto_sync_lake: String(autoSyncLake),
    unit: unit || '',
  });
  const res = await fetch(
    `${API_BASE}/telemetry/import-file/${encodeURIComponent(sensorCode)}?${params.toString()}`,
    {
      method: 'POST',
      body: formData,
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error importando archivo histórico de telemetría");
  }
  return res.json();
}

export async function importTelemetryBatch(sensorCode, rows, autoSyncLake = true, unit = '') {
  const res = await fetch(
    `${API_BASE}/telemetry/import-batch/${encodeURIComponent(sensorCode)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        rows,
        unit: unit || '',
        auto_sync_lake: autoSyncLake,
        create_if_missing: true,
      }),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Error importando lote JSON histórico");
  }
  return res.json();
}





