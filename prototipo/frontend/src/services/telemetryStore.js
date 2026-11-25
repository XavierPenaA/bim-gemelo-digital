/**
 * Store de telemetría con historial circular.
 * Mantiene las últimas N lecturas para gráficas y detección de umbrales.
 */

const MAX_HISTORY = 300; // 5 minutos a 1Hz

export function createTelemetryStore() {
  let history = [];
  let alarms = [];
  const ALARM_MAX = 200;

  // Umbrales para detección automática de alarmas
  const THRESHOLDS = {
    panel_temperature_c: { warn: 45, critical: 55, label: 'Temperatura de panel' },
    irradiance_w_m2: { low: 100, label: 'Irradiancia baja' },
    inverter_efficiency_pct: { low: 90, label: 'Eficiencia del inversor' }
  };

  function addReading(data) {
    const reading = {
      ...data,
      receivedAt: Date.now()
    };

    if (data.metrics) {
      history.push(reading);
      if (history.length > MAX_HISTORY) {
        history = history.slice(-MAX_HISTORY);
      }
    }

    // Ingesta de alarmas generadas dinámicamente por el Motor de Reglas (Rule Engine)
    if (data.rule_alerts && Array.isArray(data.rule_alerts)) {
      data.rule_alerts.forEach(a => {
        pushAlarm(a.severity || 'AVISO', a.device || 'IoT', a.description, a.value, a.id);
      });
    }

    return reading;
  }

  function pushAlarm(severity, device, description, value, customId = null) {
    const alarm = {
      id: customId || (Date.now() + Math.random()),
      timestamp: new Date().toISOString(),
      severity,
      device,
      description,
      value,
      acknowledged: false
    };

    // Evitar duplicados inmediatos por id
    if (customId && alarms.some(a => a.id === customId)) return;

    alarms.unshift(alarm);
    if (alarms.length > ALARM_MAX) {
      alarms = alarms.slice(0, ALARM_MAX);
    }
  }

  function getHistory() {
    return history;
  }

  function getAlarms() {
    return alarms;
  }

  function acknowledgeAll() {
    alarms = alarms.map(a => ({ ...a, acknowledged: true }));
  }

  function getLatest() {
    return history.length > 0 ? history[history.length - 1] : null;
  }

  function getChartData(maxPoints = 60) {
    const slice = history.slice(-maxPoints);
    return slice.map(r => {
      let solar = 0;
      let demand = 0;
      if (r.metrics) {
        Object.values(r.metrics).forEach(m => {
          if (m.type === 'Solar') solar += (m.value || 0);
          else if (m.type === 'Red') demand += (m.value || 0);
        });
      }
      return {
        hour: r.simulated_hour ?? 0,
        solar: solar,
        demand: demand,
        timestamp: r.receivedAt
      };
    });
  }

  // Añadir una alarma de sistema al inicio
  pushAlarm('INFO', 'SISTEMA', 'Gemelo Digital BIM-IoT inicializado correctamente', '1 Hz');

  return {
    addReading,
    getHistory,
    getAlarms,
    acknowledgeAll,
    getLatest,
    getChartData
  };
}
