import React, { useState, useEffect, useCallback } from 'react';
import { 
  fetchAnalyticsSensors, fetchAnalyticsHistory, purgeOrphanTelemetry, sendDeviceCommand,
  fetchPredictiveForecast, runAnomalyCheck
} from '../services/api';
import { normalizeCommands } from '../utils/commandHelper';
import { 
  BarChart2, TrendingUp, RefreshCw, ChevronDown, ChevronUp,
  Trash2, Plus, Gauge, LayoutGrid, CheckCircle2, AlertTriangle,
  Bell, Sliders, Settings2, Power, Layers,
  Sparkles, Wand2, Edit3, X, Check, Brain, Shield, Target
} from 'lucide-react';

// Utilidad de escalas limpias y redondeadas (regla de diseño de dashboards)
function computeNiceTicks(rawMin, rawMax, targetCount = 5) {
  let min = Number.isFinite(rawMin) ? rawMin : 0;
  let max = Number.isFinite(rawMax) ? rawMax : 10;
  if (Math.abs(max - min) < 1e-6) {
    const pad = Math.max(1, Math.abs(min) * 0.1 || 1);
    min -= pad;
    max += pad;
  }
  const span = max - min;
  const roughStep = span / Math.max(2, targetCount - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  let stepFrac = 1;
  if (norm > 5) stepFrac = 10;
  else if (norm > 2.5) stepFrac = 5;
  else if (norm > 1.2) stepFrac = 2;
  const step = stepFrac * mag;
  const niceMin = Math.floor(min / step) * step;
  const niceMax = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = niceMin; v <= niceMax + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(step < 1 ? 1 : 0)));
  }
  return { niceMin, niceMax, ticks };
}

function formatLocalHHMM(isoStr) {
  if (!isoStr) return '--:--';
  const clean = isoStr.endsWith('Z') || isoStr.includes('+') ? isoStr : `${isoStr}Z`;
  const d = new Date(clean);
  if (isNaN(d.getTime())) return isoStr.substring(11, 16) || '--:--';
  return d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function getMetricPresetConfig(metricKey, unit = '') {
  const mk = (metricKey || '').toLowerCase();
  if (mk.includes('temp')) return { minVal: 10, maxVal: 38, threshold: 27, unit: unit || '°C', widgetType: 'gauge', label: 'Temperatura' };
  if (mk.includes('hum') || mk === 'rh') return { minVal: 20, maxVal: 95, threshold: 75, unit: unit || '%', widgetType: 'kpi', label: 'Humedad Relativa' };
  if (mk.includes('co2')) return { minVal: 350, maxVal: 2000, threshold: 1000, unit: unit || 'ppm', widgetType: 'chart', label: 'CO2 Interior' };
  if (mk.includes('lux')) return { minVal: 0, maxVal: 1000, threshold: 750, unit: unit || 'lux', widgetType: 'kpi', label: 'Iluminación' };
  if (mk.includes('occ') || mk.includes('person')) return { minVal: 0, maxVal: 30, threshold: 20, unit: unit || 'personas', widgetType: 'kpi', label: 'Ocupación' };
  if (mk.includes('open_pct') || mk.includes('vent')) return { minVal: 0, maxVal: 100, threshold: 80, unit: unit || '%', widgetType: 'kpi', label: 'Ventilación' };
  if (mk.includes('power_w') || mk.includes('watt')) return { minVal: 0, maxVal: 80000, threshold: 65000, unit: unit || 'W', widgetType: 'gauge', label: 'Potencia Solar' };
  if (mk.includes('power') || mk.includes('kw')) return { minVal: 0, maxVal: 80, threshold: 65, unit: unit || 'kW', widgetType: 'gauge', label: 'Potencia Activa' };
  return { minVal: 0, maxVal: 100, threshold: 80, unit: unit || '', widgetType: 'kpi', label: metricKey };
}

export default function Analitica({ initialFocus = null }) {
  const [sensors, setSensors] = useState([]);
  const [widgets, setWidgets] = useState(() => {
    try {
      const saved = localStorage.getItem('bim_iot_tb_widgets_v4');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [autoRefreshRate, setAutoRefreshRate] = useState(5000);
  const [globalTimeRange, setGlobalTimeRange] = useState('24h');
  const [activePreset, setActivePreset] = useState('integral');
  
  // Modales
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingWidget, setEditingWidget] = useState(null);
  const [notification, setNotification] = useState(null);
  const [purging, setPurging] = useState(false);

  // Formulario manual nuevo widget
  const [newWidgetType, setNewWidgetType] = useState('chart');
  const [newWidgetSensor, setNewWidgetSensor] = useState('');
  const [newWidgetMetric, setNewWidgetMetric] = useState('');
  const [newWidgetTitle, setNewWidgetTitle] = useState('');
  const [manualMetricMode, setManualMetricMode] = useState(false);

  // 1. Cargar catálogo real de sensores desde la base de datos
  useEffect(() => {
    loadSensors();
  }, []);

  // 2. Persistir widgets en localStorage
  useEffect(() => {
    try {
      localStorage.setItem('bim_iot_tb_widgets_v4', JSON.stringify(widgets));
    } catch (e) {}
  }, [widgets]);

  // 3. Reaccionar cuando se solicita enfocar un sensor desde Monitor 3D o Ctrl+K
  useEffect(() => {
    if (!initialFocus?.sensorCode || sensors.length === 0) return;
    const targetS = sensors.find(s => s.sensor_code === initialFocus.sensorCode);
    if (!targetS) return;
    const continuous = (targetS.metrics_detail || []).filter(d => !d.is_boolean);
    const chosenMetric = initialFocus.metricKey || continuous[0]?.key || targetS.metrics?.[0] || 'value';

    setWidgets(prev => {
      const hasForecast = prev.some(w => w.type === 'forecast');
      if (hasForecast) {
        return prev.map(w => w.type === 'forecast'
          ? { ...w, sensorCode: targetS.sensor_code, metricKey: chosenMetric, focusTick: initialFocus.ts }
          : w
        );
      }
      return [{
        id: `w_forecast_${targetS.sensor_code}_${Date.now()}`,
        type: 'forecast',
        sensorCode: targetS.sensor_code,
        metricKey: chosenMetric,
        title: `Gemelo Predictivo ML — ${chosenMetric} (${targetS.sensor_code})`,
        horizonHours: 6,
        focusTick: initialFocus.ts
      }, ...prev];
    });
  }, [initialFocus, sensors]);

  const loadSensors = async () => {
    try {
      const data = await fetchAnalyticsSensors();
      const validSensors = data || [];
      setSensors(validSensors);

      if (validSensors.length === 0) {
        setWidgets(prev => prev.filter(w => w.type === 'table'));
      } else {
        const validCodes = validSensors.map(s => s.sensor_code);
        setWidgets(prev => prev.filter(w => w.type === 'table' || validCodes.includes(w.sensorCode)));
      }

      if (validSensors.length > 0 && !newWidgetSensor) {
        const firstS = validSensors[0];
        const firstContinuous = (firstS.metrics_detail || []).find(d => !d.is_boolean);
        const defMetric = firstContinuous?.key || firstS.metrics?.[0] || 'value';
        setNewWidgetSensor(firstS.sensor_code);
        setNewWidgetMetric(defMetric);
        setNewWidgetTitle(`${firstS.sensor_code} — ${firstContinuous?.label || defMetric}`);
      }
    } catch (err) {
      console.error("Error cargando sensores en analítica:", err);
    }
  };

  const handleSensorSelect = (code) => {
    setNewWidgetSensor(code);
    setManualMetricMode(false);
    const s = sensors.find(item => item.sensor_code === code);
    const firstCont = (s?.metrics_detail || []).find(d => !d.is_boolean);
    const metric = firstCont?.key || s?.metrics?.[0] || 'value';
    setNewWidgetMetric(metric);
    setNewWidgetTitle(`${s?.sensor_code || code} — ${firstCont?.label || metric}`);
  };

  const handleAddWidgetManual = (e) => {
    e.preventDefault();
    const id = `w_${newWidgetType}_${Date.now()}`;
    const selectedS = sensors.find(s => s.sensor_code === newWidgetSensor);
    const detail = (selectedS?.metrics_detail || []).find(d => d.key === newWidgetMetric);
    const presetCfg = getMetricPresetConfig(newWidgetMetric, detail?.unit || selectedS?.unit || '');

    const newW = {
      id,
      type: newWidgetType,
      sensorCode: newWidgetSensor || (sensors[0]?.sensor_code || 'SENS'),
      metricKey: newWidgetMetric || 'value',
      title: newWidgetTitle.trim() || `${selectedS?.sensor_code} — ${presetCfg.label}`,
      timeRange: globalTimeRange,
      horizonHours: newWidgetType === 'forecast' ? 6 : undefined,
      unit: presetCfg.unit,
      minVal: newWidgetType === 'gauge' ? presetCfg.minVal : undefined,
      maxVal: newWidgetType === 'gauge' ? presetCfg.maxVal : undefined,
      threshold: newWidgetType === 'gauge' ? presetCfg.threshold : undefined
    };

    setWidgets(prev => [...prev, newW]);
    setShowAddModal(false);
  };

  const handleSaveWidgetEdit = (updatedWidget) => {
    setWidgets(prev => prev.map(w => w.id === updatedWidget.id ? updatedWidget : w));
    setEditingWidget(null);
  };

  const handleRemoveWidget = (id) => {
    setWidgets(prev => prev.filter(w => w.id !== id));
  };

  const handleClearAllWidgets = () => {
    if (confirm("¿Vaciar todos los widgets del tablero actual?")) {
      setWidgets([]);
    }
  };

  // Motor de Auto-Generación Multi-Métrica Inteligente basado en metadata real de la BD
  const autoGenerateOptimalDashboard = (preset = 'integral') => {
    if (sensors.length === 0) {
      alert("No hay sensores registrados en la base de datos. Agrégalos en Administración > Sensores IoT o enciende el simulador.");
      return;
    }

    setActivePreset(preset);
    const generated = [];
    const nowStamp = Date.now();

    const getContinuousDetails = (s) => {
      if (Array.isArray(s.metrics_detail) && s.metrics_detail.length > 0) {
        const cont = s.metrics_detail.filter(d => !d.is_boolean);
        return cont.length > 0 ? cont : [s.metrics_detail[0]];
      }
      const list = (s.metrics || ['value']).filter(m => !m.endsWith('_status') && !['main_state', 'servo_open', 'room_empty'].includes(m));
      const keys = list.length > 0 ? list : [s.metrics?.[0] || 'value'];
      return keys.map(k => ({ key: k, ...getMetricPresetConfig(k, s.unit || '') }));
    };

    // 1. Selección de sensor y métrica líder para el Gemelo Predictivo ML
    let leadSensor = sensors.find(s => getContinuousDetails(s).some(d => d.key === 'temperature')) || sensors[0];
    let leadDetail = getContinuousDetails(leadSensor)[0];
    if (preset === 'energia') {
      const solarS = sensors.find(s => getContinuousDetails(s).some(d => d.key.includes('power') || d.key.includes('watt')));
      if (solarS) {
        leadSensor = solarS;
        leadDetail = getContinuousDetails(solarS).find(d => d.key.includes('power') || d.key.includes('watt')) || getContinuousDetails(solarS)[0];
      }
    }

    if (leadSensor && leadDetail) {
      generated.push({
        id: `w_forecast_${leadSensor.sensor_code}_${nowStamp}`,
        type: 'forecast',
        sensorCode: leadSensor.sensor_code,
        metricKey: leadDetail.key,
        title: `Gemelo Predictivo ML — ${leadDetail.label || leadDetail.key}`,
        horizonHours: 6,
        unit: leadDetail.unit || leadSensor.unit || ''
      });
    }

    // 2. Generar tarjetas KPI y gráficos según preset para CADA variable continua descubierta
    let kpiCount = 0;
    const chartCandidates = [];

    sensors.forEach((s, sIdx) => {
      const details = getContinuousDetails(s);
      details.forEach((d, dIdx) => {
        const mk = d.key;
        const cfg = getMetricPresetConfig(mk, d.unit || '');
        const isConfort = mk.includes('temp') || mk.includes('hum') || mk.includes('co2') || mk.includes('lux') || mk.includes('occ') || mk.includes('open_pct');
        const isEnergy = mk.includes('power') || mk.includes('watt') || mk.includes('volt') || mk.includes('curr') || mk.includes('energy') || s.type === 'Solar';

        if (preset === 'confort' && !isConfort) return;
        if (preset === 'energia' && !isEnergy && !mk.includes('open_pct')) return;

        // Si es preset predictivo, enfocar solo 3 KPIs + 2 pronósticos adicionales
        if (preset === 'predictivo') {
          if (kpiCount < 4) {
            generated.push({
              id: `w_kpi_${s.sensor_code}_${mk}_${nowStamp}_${sIdx}_${dIdx}`,
              type: 'kpi',
              sensorCode: s.sensor_code,
              metricKey: mk,
              title: `${cfg.label} (${s.sensor_code})`,
              unit: cfg.unit
            });
            kpiCount++;
          }
          if (!(s.sensor_code === leadSensor?.sensor_code && mk === leadDetail?.key) && (mk === 'humidity' || mk === 'co2' || mk.includes('power')) && chartCandidates.length < 2) {
            chartCandidates.push({ s, mk, cfg, isForecast: true });
          }
          return;
        }

        // KPI / Gauge para todas las variables continuas (hasta 8 KPIs para mantener balance visual)
        if ((mk === 'temperature' || mk.includes('power')) && sIdx === 0 && dIdx === 0 && preset !== 'confort') {
          generated.push({
            id: `w_gauge_${s.sensor_code}_${mk}_${nowStamp}_${sIdx}_${dIdx}`,
            type: 'gauge',
            sensorCode: s.sensor_code,
            metricKey: mk,
            title: `${cfg.label} (${s.sensor_code})`,
            minVal: cfg.minVal,
            maxVal: cfg.maxVal,
            threshold: cfg.threshold,
            unit: cfg.unit
          });
        } else if (kpiCount < 8) {
          generated.push({
            id: `w_kpi_${s.sensor_code}_${mk}_${nowStamp}_${sIdx}_${dIdx}`,
            type: 'kpi',
            sensorCode: s.sensor_code,
            metricKey: mk,
            title: `${cfg.label} (${s.sensor_code})`,
            unit: cfg.unit
          });
          kpiCount++;
        }

        // Curvas temporales clave (Evitar saturar el grid: máximo 2 curvas históricas complementarias)
        if (['temperature', 'humidity', 'co2', 'total_power_w', 'power_kw'].includes(mk) && chartCandidates.length < 2) {
          chartCandidates.push({ s, mk, cfg, isForecast: false });
        }
      });
    });

    chartCandidates.forEach((item, idx) => {
      generated.push({
        id: `w_${item.isForecast ? 'forecast' : 'chart'}_${item.s.sensor_code}_${item.mk}_${nowStamp}_${idx}`,
        type: item.isForecast ? 'forecast' : 'chart',
        sensorCode: item.s.sensor_code,
        metricKey: item.mk,
        title: item.isForecast
          ? `Proyección ML — ${item.cfg.label} (${item.s.sensor_code})`
          : `Evolución Temporal: ${item.cfg.label}`,
        timeRange: '6h',
        horizonHours: item.isForecast ? 6 : undefined,
        unit: item.cfg.unit
      });
    });

    // 3. Panel de control bidireccional para actuadores
    if (preset === 'integral' || preset === 'energia' || preset === 'confort') {
      const actSensor = sensors.find(s => s.is_actuator || s.sensor_code.includes('AULA'));
      if (actSensor) {
        generated.push({
          id: `w_actuators_${nowStamp}`,
          type: 'actuators',
          sensorCode: actSensor.sensor_code,
          title: `Control Bidireccional (${actSensor.sensor_code})`
        });
      }
    }

    // 4. Monitor multi-métrica en vivo
    generated.push({
      id: `w_table_${nowStamp}`,
      type: 'table',
      title: 'Inventario de Variables & Estado en Vivo'
    });

    setWidgets(generated);
    setNotification(`Tablero (${preset.toUpperCase()}) generado con ${generated.length} widgets cubriendo variables continuas y actuadores reales.`);
    setTimeout(() => setNotification(null), 5000);
  };

  // Motor NLU Local (Natural Language Understanding Dinámico Basado en Metadatos Reales)
  const handleAIPromptSubmit = (promptText) => {
    if (!promptText || !promptText.trim()) return;

    if (sensors.length === 0) {
      alert("No hay sensores registrados en la base de datos para enlazar la solicitud. Registra primero tus dispositivos en el menú Administración.");
      return;
    }

    const p = promptText.toLowerCase();
    const resultWidgets = [];
    const matchedSensors = new Set();

    // 1. Detección de intenciones globales
    const isGeneral = p.includes('todo') || p.includes('completo') || p.includes('todos') || p.includes('general') || p.includes('automatico');
    if (isGeneral) {
      autoGenerateOptimalDashboard();
      return;
    }

    // 2. Detección de componentes visuales pedidos
    const wantsGauge = p.includes('medidor') || p.includes('gauge') || p.includes('aguja') || p.includes('reloj') || p.includes('semicirculo') || p.includes('radial');
    const wantsChart = p.includes('grafic') || p.includes('curva') || p.includes('historico') || p.includes('linea') || p.includes('serie') || p.includes('tendencia') || p.includes('chart');
    const wantsKpi = p.includes('tarjeta') || p.includes('kpi') || p.includes('sparkline') || p.includes('numero') || p.includes('indicador') || p.includes('actual') || p.includes('valor');
    const wantsActuators = p.includes('actuador') || p.includes('luz') || p.includes('luces') || p.includes('rele') || p.includes('servo') || p.includes('alarma') || p.includes('control') || p.includes('switch');
    const wantsTable = p.includes('tabla') || p.includes('resumen') || p.includes('lista') || p.includes('monitoreo');

    // Ontología de sinónimos para asociar lenguaje natural con nombres de métricas reales
    const ONTOLOGY = {
      temperature: ['temp', 'temperatura', 'calor', 'termic', 'grados', 'clima'],
      humidity: ['hum', 'humedad', 'relativa'],
      occupancy: ['ocup', 'ocupacion', 'persona', 'personas', 'gente', 'aforo', 'conteo'],
      co2: ['co2', 'dioxido', 'carbono', 'ppm', 'aire', 'calidad'],
      lux: ['lux', 'iluminacion', 'luz', 'luminosidad', 'brillo', 'fotometro'],
      pressure: ['presion', 'barometro', 'hpa', 'atmosferica'],
      voltage: ['volt', 'voltaje', 'tension', 'red'],
      current: ['corriente', 'amper', 'amperios', 'consumo'],
      power: ['potencia', 'watts', 'kw', 'energia', 'solar', 'inversor', 'generacion'],
      alarm_status: ['alarma', 'alerta', 'emergencia', 'sirena', 'seguridad'],
      light_1_status: ['luz 1', 'luz1', 'foco 1', 'lampara 1'],
      light_2_status: ['luz 2', 'luz2', 'foco 2', 'lampara 2'],
      light_3_status: ['luz 3', 'luz3', 'foco 3', 'lampara 3']
    };

    // 3. Inspección Dinámica e Inferencia sobre Sensores y Variables (100% Data-Driven)
    sensors.forEach((s) => {
      const codeMatch = p.includes(s.sensor_code.toLowerCase());
      const nameMatch = s.name && p.includes(s.name.toLowerCase());
      const typeMatch = s.type && p.includes(s.type.toLowerCase());

      // Recolectar todas las métricas reales que este sensor reporta
      const sensorMetrics = (s.metrics && s.metrics.length > 0) ? s.metrics : [s.json_path || 'value'];

      sensorMetrics.forEach(metricKey => {
        const mLower = metricKey.toLowerCase();
        const directMatch = p.includes(mLower);
        const synonyms = ONTOLOGY[mLower] || [mLower];
        const synonymMatch = synonyms.some(syn => p.includes(syn));

        // Si el usuario mencionó esta variable, el sensor, el tipo o el código
        if (directMatch || synonymMatch || codeMatch || nameMatch) {
          matchedSensors.add(s.sensor_code);

          const isTemp = mLower.includes('temp') || (s.unit || '').includes('°C');
          const isPercent = (s.unit || '').includes('%') || mLower.includes('hum');
          const isCo2 = mLower.includes('co2');
          const isLux = mLower.includes('lux');

          // Generación de Widget Radial Gauge
          if (wantsGauge) {
            resultWidgets.push({
              id: `w_gauge_${s.sensor_code}_${metricKey}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
              type: 'gauge',
              sensorCode: s.sensor_code,
              metricKey: metricKey,
              title: `Medidor de ${metricKey.toUpperCase()} (${s.sensor_code})`,
              minVal: 0,
              maxVal: isTemp ? 50 : (isPercent ? 100 : (isCo2 ? 2000 : (isLux ? 1000 : 100))),
              threshold: isTemp ? 28 : (isPercent ? 75 : (isCo2 ? 1000 : 80)),
              unit: s.unit || (isTemp ? '°C' : (isPercent ? '%' : (isCo2 ? 'ppm' : '')))
            });
          }
          // Generación de Curva Temporal (Line Chart)
          else if (wantsChart || (!wantsKpi && (isTemp || mLower.includes('power') || mLower.includes('potencia')))) {
            resultWidgets.push({
              id: `w_chart_${s.sensor_code}_${metricKey}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
              type: 'chart',
              sensorCode: s.sensor_code,
              metricKey: metricKey,
              title: `Curva de ${metricKey.toUpperCase()} (${s.sensor_code})`,
              timeRange: globalTimeRange,
              unit: s.unit || ''
            });
          }
          // Generación de Tarjeta KPI
          else {
            resultWidgets.push({
              id: `w_kpi_${s.sensor_code}_${metricKey}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
              type: 'kpi',
              sensorCode: s.sensor_code,
              metricKey: metricKey,
              title: `${metricKey.toUpperCase()} (${s.sensor_code})`,
              unit: s.unit || ''
            });
          }
        }
      });
    });

    // Actuadores / Control Bidireccional
    if (wantsActuators) {
      const actSensor = sensors.find(s => s.is_actuator || s.sensor_code.includes('AULA') || s.type === 'Actuador') || sensors[0];
      if (actSensor) {
        resultWidgets.push({
          id: `w_actuators_${Date.now()}`,
          type: 'actuators',
          sensorCode: actSensor.sensor_code,
          title: `Panel de Actuadores (${actSensor.sensor_code})`
        });
      }
    }

    // Tabla de Monitoreo
    if (wantsTable) {
      resultWidgets.push({
        id: `w_table_${Date.now()}`,
        type: 'table',
        title: 'Monitor de Telemetría en Vivo'
      });
    }

    if (resultWidgets.length === 0) {
      // Fallback: usar el primer sensor activo
      const fallbackS = sensors[0];
      const mKey = fallbackS.metrics?.[0] || 'value';
      if (wantsGauge) {
        resultWidgets.push({
          id: `w_gauge_${fallbackS.sensor_code}_${Date.now()}`,
          type: 'gauge',
          sensorCode: fallbackS.sensor_code,
          metricKey: mKey,
          title: `Medidor Radial (${fallbackS.sensor_code})`,
          minVal: 0,
          maxVal: 100,
          unit: fallbackS.unit || ''
        });
      } else if (wantsChart) {
        resultWidgets.push({
          id: `w_chart_${fallbackS.sensor_code}_${Date.now()}`,
          type: 'chart',
          sensorCode: fallbackS.sensor_code,
          metricKey: mKey,
          title: `Curva Temporal (${fallbackS.sensor_code})`,
          timeRange: globalTimeRange,
          unit: fallbackS.unit || ''
        });
      } else {
        autoGenerateOptimalDashboard();
        return;
      }
    }

    setWidgets(resultWidgets);
    setNotification(`Asistente NLU Local: Desplegados ${resultWidgets.length} widgets a partir de tu solicitud.`);
    setTimeout(() => setNotification(null), 5000);
  };

  const handlePurgeOrphans = async () => {
    if (!confirm("¿Deseas purgar registros históricos huérfanos (de sensores eliminados)?")) return;
    setPurging(true);
    try {
      const res = await purgeOrphanTelemetry();
      setNotification(`Purgados ${res.purged_records || 0} registros huérfanos de la BD.`);
      setTimeout(() => setNotification(null), 4000);
      await loadSensors();
    } catch (e) {
      alert("Error purgando registros: " + e.message);
    } finally {
      setPurging(false);
    }
  };

  return (
    <div className="flex-1 p-4 md:p-6 flex flex-col overflow-y-auto w-full max-w-7xl mx-auto space-y-6">
      
      {/* Barra Superior Estilo ThingsBoard Dashboard */}
      <div className="bg-white p-5 rounded-2xl border border-border shadow-xs flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-uc-blue text-2xl">dashboard_customize</span>
            <h2 className="text-xl font-bold text-text">Dashboard IoT Dinámico</h2>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-mono font-bold border border-slate-200">
              {sensors.length} Sensores en BD
            </span>
          </div>
          <p className="text-xs text-text-secondary mt-0.5">
            Tablero visual modular 100% personalizable. Agrega medidores radiales (gauge), curvas temporales, tarjetas KPI y actuadores.
          </p>
        </div>

        {/* Controles del Dashboard */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {/* Selector de Rango Global */}
          <div className="flex items-center bg-surface-alt rounded-xl p-0.5 border border-border text-xs font-mono">
            {['1h', '6h', '24h', '7d'].map(r => (
              <button
                key={r}
                onClick={() => setGlobalTimeRange(r)}
                className={`px-2.5 py-1 rounded-lg transition-all ${
                  globalTimeRange === r 
                    ? 'bg-white text-uc-blue font-bold shadow-xs' 
                    : 'text-text-muted hover:text-text'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {/* Selector de Frecuencia de Auto-refresco */}
          <select
            value={autoRefreshRate}
            onChange={e => setAutoRefreshRate(Number(e.target.value))}
            className="text-xs bg-surface-alt border border-border rounded-xl px-2.5 py-1.5 font-mono text-text cursor-pointer"
            title="Intervalo de refresco en vivo"
          >
            <option value={1000}>En vivo (1s)</option>
            <option value={3000}>En vivo (3s)</option>
            <option value={5000}>En vivo (5s)</option>
            <option value={0}>Pausado</option>
          </select>

          <button
            onClick={() => setShowAddModal(true)}
            className="px-3.5 py-1.5 bg-uc-blue text-white rounded-xl text-xs font-bold shadow-xs hover:bg-uc-blue-dark transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} />
            <span>Agregar Widget</span>
          </button>

          {widgets.length > 0 && (
            <button
              onClick={handleClearAllWidgets}
              title="Vaciar tablero"
              className="px-3 py-1.5 bg-surface-alt hover:bg-rose-50 text-text-muted hover:text-rose-600 border border-border rounded-xl text-xs font-semibold transition flex items-center gap-1"
            >
              <Trash2 size={13} />
              <span className="hidden sm:inline">Vaciar Tablero</span>
            </button>
          )}

          <button
            onClick={handlePurgeOrphans}
            disabled={purging}
            title="Limpiar telemetría de sensores borrados"
            className="p-2 bg-surface-alt hover:bg-slate-100 text-text-muted hover:text-text border border-border rounded-xl transition"
          >
            <RefreshCw size={14} className={purging ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Barra de Asistente IA Local + Presets Multi-Métrica */}
      <AIDashboardPromptBar 
        sensors={sensors}
        activePreset={activePreset}
        onGenerate={handleAIPromptSubmit}
        onAutoGenerate={autoGenerateOptimalDashboard}
      />

      {notification && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 size={15} />
          <span>{notification}</span>
        </div>
      )}

      {/* Grid de Widgets (Sin Hardcodeo) */}
      {widgets.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-2xl border border-dashed border-border text-text-muted flex flex-col items-center justify-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-surface-alt border border-border flex items-center justify-center text-uc-blue">
            <LayoutGrid size={26} />
          </div>
          <div>
            <h3 className="font-bold text-sm text-text">Tablero Dinámico Multi-Métrica</h3>
            <p className="text-xs text-text-secondary max-w-md mx-auto mt-1">
              Genera automáticamente indicadores, curvas y pronósticos para todas las variables continuas detectadas en la base de datos.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              onClick={() => autoGenerateOptimalDashboard('integral')}
              className="px-4 py-2 bg-uc-blue text-white rounded-xl text-xs font-bold shadow-xs hover:bg-blue-900 flex items-center gap-2 transition cursor-pointer"
            >
              <Wand2 size={15} />
              <span>Generar Tablero Integral Campus</span>
            </button>
            <button
              onClick={() => autoGenerateOptimalDashboard('confort')}
              className="px-3.5 py-2 bg-surface-alt border border-border text-text rounded-xl text-xs font-semibold hover:bg-white transition cursor-pointer"
            >
              Confort & IAQ
            </button>
            <button
              onClick={() => autoGenerateOptimalDashboard('energia')}
              className="px-3.5 py-2 bg-surface-alt border border-border text-text rounded-xl text-xs font-semibold hover:bg-white transition cursor-pointer"
            >
              Energía & Actuadores
            </button>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-3.5 py-2 bg-surface-alt border border-border text-text rounded-xl text-xs font-semibold hover:bg-white flex items-center gap-1.5 transition cursor-pointer"
            >
              <Plus size={14} />
              <span>Widget Manual</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {widgets.map(w => {
            if (w.type === 'chart') {
              return (
                <div key={w.id} className="md:col-span-2 lg:col-span-2">
                  <WidgetTimeSeriesChart 
                    widget={w} 
                    sensors={sensors} 
                    globalTimeRange={globalTimeRange}
                    refreshRate={autoRefreshRate}
                    onEdit={() => setEditingWidget(w)}
                    onRemove={() => handleRemoveWidget(w.id)} 
                  />
                </div>
              );
            } else if (w.type === 'gauge') {
              return (
                <WidgetRadialGauge 
                  key={w.id} 
                  widget={w} 
                  sensors={sensors}
                  refreshRate={autoRefreshRate}
                  onEdit={() => setEditingWidget(w)}
                  onRemove={() => handleRemoveWidget(w.id)} 
                />
              );
            } else if (w.type === 'kpi') {
              return (
                <WidgetKpiCard 
                  key={w.id} 
                  widget={w} 
                  sensors={sensors}
                  refreshRate={autoRefreshRate}
                  onEdit={() => setEditingWidget(w)}
                  onRemove={() => handleRemoveWidget(w.id)} 
                />
              );
            } else if (w.type === 'actuators') {
              return (
                <WidgetActuatorControls 
                  key={w.id} 
                  widget={w}
                  sensors={sensors}
                  onEdit={() => setEditingWidget(w)}
                  onRemove={() => handleRemoveWidget(w.id)} 
                />
              );
            } else if (w.type === 'forecast') {
              return (
                <div key={w.id} className="md:col-span-2 lg:col-span-3">
                  <WidgetPredictiveForecast 
                    widget={w} 
                    sensors={sensors}
                    onEdit={() => setEditingWidget(w)}
                    onRemove={() => handleRemoveWidget(w.id)} 
                  />
                </div>
              );
            } else if (w.type === 'table') {
              return (
                <div key={w.id} className="md:col-span-2 lg:col-span-3">
                  <WidgetLiveTable 
                    widget={w} 
                    sensors={sensors}
                    onPredictMetric={(sCode, mKey) => {
                      setWidgets(prev => {
                        const hasFc = prev.some(x => x.type === 'forecast');
                        if (hasFc) {
                          return prev.map(x => x.type === 'forecast'
                            ? { ...x, sensorCode: sCode, metricKey: mKey, focusTick: Date.now() }
                            : x
                          );
                        }
                        return [{
                          id: `w_forecast_${sCode}_${Date.now()}`,
                          type: 'forecast',
                          sensorCode: sCode,
                          metricKey: mKey,
                          title: `Gemelo Predictivo ML — ${mKey} (${sCode})`,
                          horizonHours: 6,
                          focusTick: Date.now()
                        }, ...prev];
                      });
                    }}
                    onRemove={() => handleRemoveWidget(w.id)} 
                  />
                </div>
              );
            }
            return null;
          })}
        </div>
      )}

      {/* Modal para Agregar Nuevo Widget Manualmente */}
      {showAddModal && (() => {
        const selectedSObj = sensors.find(s => s.sensor_code === newWidgetSensor);
        const modalDetails = selectedSObj?.metrics_detail || (selectedSObj?.metrics || ['value']).map(m => ({ key: m, label: m, unit: selectedSObj?.unit || '', count: 0, is_boolean: false }));
        return (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-border shadow-2xl w-full max-w-md overflow-hidden animate-fadeIn">
            <div className="p-4 bg-uc-blue text-white flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Plus size={18} />
                <h3 className="font-bold text-sm">Nuevo Widget de Analítica IoT</h3>
              </div>
              <button onClick={() => setShowAddModal(false)} className="text-white/80 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddWidgetManual} className="p-5 space-y-4 text-xs">
              <div>
                <label className="font-bold text-text block mb-1.5">Tipo de Visualización:</label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'chart', label: 'Serie Temporal (Gráfico)', icon: BarChart2 },
                    { id: 'forecast', label: 'Predicción ML (Gemelo Digital)', icon: Brain },
                    { id: 'gauge', label: 'Medidor Radial (Gauge)', icon: Gauge },
                    { id: 'kpi', label: 'Tarjeta KPI Digital', icon: TrendingUp },
                    { id: 'actuators', label: 'Panel de Actuadores', icon: Power },
                  ].map(t => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setNewWidgetType(t.id)}
                        className={`p-2.5 rounded-xl border text-left flex items-center gap-2 transition-all ${
                          newWidgetType === t.id
                            ? 'bg-uc-blue/10 border-uc-blue text-uc-blue font-bold shadow-xs'
                            : 'bg-surface-alt border-border text-text-secondary hover:bg-white'
                        }`}
                      >
                        <Icon size={16} />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {newWidgetType !== 'table' && (
                <div>
                  <label className="font-bold text-text block mb-1">Sensor Fuente (Registrado en BD):</label>
                  {sensors.length === 0 ? (
                    <p className="text-rose-600 text-[11px] font-semibold">No hay sensores en la BD. Registra primero uno en Administración.</p>
                  ) : (
                    <select
                      value={newWidgetSensor}
                      onChange={e => handleSensorSelect(e.target.value)}
                      className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono text-text"
                    >
                      {sensors.map(s => (
                        <option key={s.sensor_code} value={s.sensor_code}>
                          {s.sensor_code} ({s.name || s.type})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {newWidgetType !== 'actuators' && newWidgetType !== 'table' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-text">Variable de Telemetría:</label>
                    <button
                      type="button"
                      onClick={() => setManualMetricMode(!manualMetricMode)}
                      className="text-[10px] text-uc-blue hover:underline font-semibold"
                    >
                      {manualMetricMode ? 'Elegir de lista' : 'Escribir clave manual'}
                    </button>
                  </div>
                  {!manualMetricMode ? (
                    <select
                      value={newWidgetMetric}
                      onChange={e => {
                        const mk = e.target.value;
                        setNewWidgetMetric(mk);
                        const d = modalDetails.find(x => x.key === mk);
                        setNewWidgetTitle(`${newWidgetSensor} — ${d?.label || mk}`);
                      }}
                      className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono text-text"
                    >
                      {modalDetails.map(d => (
                        <option key={d.key} value={d.key}>
                          {d.label} ({d.key}){d.unit ? ` — ${d.unit}` : ''}{d.count ? ` · ${d.count} reg.` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={newWidgetMetric}
                      onChange={e => setNewWidgetMetric(e.target.value)}
                      placeholder="temperature, humidity, co2, lux, total_power_w..."
                      className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono"
                      required
                    />
                  )}
                </div>
              )}

              <div>
                <label className="font-bold text-text block mb-1">Título del Widget:</label>
                <input
                  type="text"
                  value={newWidgetTitle}
                  onChange={e => setNewWidgetTitle(e.target.value)}
                  placeholder="Ej: Temperatura Aula 101"
                  className="w-full p-2 bg-surface-alt border border-border rounded-xl font-medium"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-border rounded-xl text-text-secondary hover:bg-surface-alt"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={sensors.length === 0}
                  className="px-4 py-2 bg-uc-blue text-white rounded-xl font-bold shadow-xs hover:bg-uc-blue-dark disabled:opacity-50"
                >
                  Crear Widget
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Modal para Editar Widget Existente In-Place */}
      {editingWidget && (
        <WidgetEditModal
          widget={editingWidget}
          sensors={sensors}
          onSave={handleSaveWidgetEdit}
          onClose={() => setEditingWidget(null)}
        />
      )}

    </div>
  );
}

// -------------------------------------------------------------
// COMPONENTE: ASISTENTE DE PROMPT CON IA LOCAL (ZERO-TOKEN SLM)
// -------------------------------------------------------------
function AIDashboardPromptBar({ sensors, activePreset, onGenerate, onAutoGenerate }) {
  const [promptText, setPromptText] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!promptText.trim()) return;
    onGenerate(promptText);
  };

  const presets = [
    { id: 'integral', label: 'Integral Campus' },
    { id: 'confort', label: 'Confort & IAQ' },
    { id: 'energia', label: 'Energía & Control' },
    { id: 'predictivo', label: 'Laboratorio ML' },
  ];

  const suggestions = [
    "Medidor radial y curva de temperatura",
    "CO2, iluminación y humedad del aula",
    "Energía solar y actuadores de luz",
    "Tablero completo de todos los sensores"
  ];

  return (
    <div className="bg-white p-4 rounded-xl text-text shadow-xs border border-border space-y-3">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-uc-blue shrink-0">
            <Sparkles size={16} />
          </div>
          <div>
            <h3 className="font-semibold text-xs text-text flex items-center gap-2 flex-wrap">
              <span>Generador de Tableros & Asistente NLU</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-alt text-text-secondary font-mono border border-border">
                Zero-Token · Multi-Métrica
              </span>
            </h3>
            <p className="text-[11px] text-text-muted mt-0.5">
              Elige una plantilla por dominio o describe en lenguaje natural las variables a desplegar.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-surface-alt p-1 rounded-lg border border-border">
          {presets.map(pr => (
            <button
              key={pr.id}
              type="button"
              onClick={() => onAutoGenerate(pr.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 ${
                activePreset === pr.id
                  ? 'bg-uc-blue text-white shadow-xs'
                  : 'text-text-secondary hover:text-text hover:bg-white'
              }`}
            >
              <Wand2 size={11} />
              <span>{pr.label}</span>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={promptText}
            onChange={e => setPromptText(e.target.value)}
            placeholder="Ej: Quiero curva de CO2, tarjetas de humedad y temperatura, y panel de actuadores..."
            className="w-full px-3 py-2 text-xs bg-surface-alt border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-uc-blue focus:bg-white font-medium transition"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 bg-uc-blue hover:bg-blue-900 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer"
        >
          <Sparkles size={14} />
          <span>Desplegar</span>
        </button>
      </form>

      {/* Sugerencias Rápidas */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-0.5">
        <span className="text-text-muted text-[10px] font-mono">Sugerencias:</span>
        {suggestions.map((sug, i) => (
          <button
            key={i}
            type="button"
            onClick={() => { setPromptText(sug); onGenerate(sug); }}
            className="px-2.5 py-0.5 rounded-md bg-surface-alt hover:bg-blue-50 text-text-secondary hover:text-uc-blue border border-border hover:border-blue-200 transition text-[11px] cursor-pointer"
          >
            {sug}
          </button>
        ))}
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 1. WIDGET: SERIE TEMPORAL (LINE CHART) CON EJES, TOOLTIP Y EDICIÓN
// -------------------------------------------------------------
function WidgetTimeSeriesChart({ widget, sensors, globalTimeRange, refreshRate, onEdit, onRemove }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [timeRange, setTimeRange] = useState(widget.timeRange || globalTimeRange || '24h');
  const [hoveredPt, setHoveredPt] = useState(null);

  useEffect(() => {
    setTimeRange(globalTimeRange);
  }, [globalTimeRange]);

  const loadData = useCallback(async () => {
    const resampleMap = { '1h': '1m', '6h': '5m', '24h': '15m', '7d': '1h' };
    try {
      const res = await fetchAnalyticsHistory(widget.sensorCode, widget.metricKey, timeRange, resampleMap[timeRange] || '5m');
      setData(res);
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [widget.sensorCode, widget.metricKey, timeRange]);

  useEffect(() => {
    loadData();
    if (refreshRate > 0) {
      const interval = setInterval(loadData, refreshRate);
      return () => clearInterval(interval);
    }
  }, [loadData, refreshRate]);

  const points = data?.points || [];
  const unit = data?.unit || widget.unit || '';

  const W = 560;
  const H = 195;
  const PAD_L = 42;
  const PAD_R = 16;
  const PAD_T = 16;
  const PAD_B = 26;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_T - PAD_B;

  const vals = points.map(p => p.value);
  const rawMin = vals.length > 0 ? Math.min(...vals) : 0;
  const rawMax = vals.length > 0 ? Math.max(...vals) : 10;
  const { niceMin, niceMax, ticks: yTicks } = computeNiceTicks(rawMin, rawMax, 4);
  const range = niceMax - niceMin || 1;

  const getCoords = (val, i, total) => {
    const x = PAD_L + (i / Math.max(1, total - 1)) * chartW;
    const normalizedY = (val - niceMin) / range;
    const y = PAD_T + chartH - normalizedY * chartH;
    return { x, y };
  };

  const pathStr = points.length > 0
    ? points.map((p, i) => {
        const { x, y } = getCoords(p.value, i, points.length);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ')
    : '';

  const areaStr = points.length > 0
    ? `${pathStr} L ${(PAD_L + chartW).toFixed(1)},${PAD_T + chartH} L ${PAD_L},${PAD_T + chartH} Z`
    : '';

  const xTickIndices = points.length >= 2
    ? Array.from(new Set([0, Math.floor(points.length * 0.33), Math.floor(points.length * 0.67), points.length - 1]))
    : [];

  return (
    <div className="bg-white border border-border rounded-2xl shadow-xs overflow-hidden flex flex-col h-full group hover:border-slate-300 transition-colors">
      <div className="p-3.5 border-b border-border bg-surface-alt flex justify-between items-center">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-uc-blue text-[18px]">show_chart</span>
          <div>
            <h3 className="font-bold text-xs text-text">{widget.title}</h3>
            <span className="text-[10px] text-text-muted font-mono">{widget.sensorCode} · {widget.metricKey}{unit ? ` (${unit})` : ''}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex bg-white rounded-lg p-0.5 border border-border text-[10px] font-mono">
            {['1h', '6h', '24h', '7d'].map(r => (
              <button
                key={r}
                onClick={() => setTimeRange(r)}
                className={`px-1.5 py-0.5 rounded transition cursor-pointer ${
                  timeRange === r ? 'bg-uc-blue text-white font-bold' : 'text-text-muted hover:text-text'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <button onClick={onEdit} title="Editar widget" className="text-text-muted hover:text-uc-blue p-1">
            <Edit3 size={13} />
          </button>
          <button onClick={onRemove} title="Eliminar widget" className="text-text-muted hover:text-rose-500 p-1">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* KPI Tiles */}
      <div className="grid grid-cols-4 gap-2 p-3 bg-surface border-b border-border/60 text-center font-mono">
        <div className="bg-white p-1.5 rounded-lg border border-border">
          <span className="text-[9px] text-text-muted uppercase block">Actual</span>
          <span className="text-sm font-bold text-uc-blue tabular-nums">{data?.current ?? '--'}</span>
          <span className="text-[9px] text-text-muted ml-0.5">{unit}</span>
        </div>
        <div className="bg-white p-1.5 rounded-lg border border-border">
          <span className="text-[9px] text-text-muted uppercase block">Promedio</span>
          <span className="text-xs font-bold text-slate-700 tabular-nums">{data?.avg ?? '--'}</span>
        </div>
        <div className="bg-white p-1.5 rounded-lg border border-border">
          <span className="text-[9px] text-text-muted uppercase block">Mínimo</span>
          <span className="text-xs font-bold text-emerald-600 tabular-nums">{data?.min ?? '--'}</span>
        </div>
        <div className="bg-white p-1.5 rounded-lg border border-border">
          <span className="text-[9px] text-text-muted uppercase block">Máximo</span>
          <span className="text-xs font-bold text-rose-600 tabular-nums">{data?.max ?? '--'}</span>
        </div>
      </div>

      {/* Gráfico SVG con ejes redondeados y hover */}
      <div className="p-3 flex-1 min-h-[195px] relative">
        {hoveredPt && (
          <div className="absolute top-2 right-3 z-20 bg-slate-900/95 text-white px-2.5 py-1 rounded-lg text-[10px] font-mono shadow-md pointer-events-none">
            {formatLocalHHMM(hoveredPt.timestamp)} · <b className="text-sky-300">{hoveredPt.value.toFixed(2)} {unit}</b>
          </div>
        )}
        {points.length > 0 ? (
          <svg
            className="w-full h-full overflow-visible cursor-crosshair"
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="xMidYMid meet"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const mouseX = ((e.clientX - rect.left) / rect.width) * W;
              if (mouseX < PAD_L || mouseX > W - PAD_R) { setHoveredPt(null); return; }
              const idx = Math.round(((mouseX - PAD_L) / chartW) * Math.max(1, points.length - 1));
              const pt = points[Math.max(0, Math.min(points.length - 1, idx))];
              if (pt) {
                const c = getCoords(pt.value, idx, points.length);
                setHoveredPt({ ...pt, x: c.x, y: c.y });
              }
            }}
            onMouseLeave={() => setHoveredPt(null)}
          >
            <defs>
              <linearGradient id={`grad-${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0284c7" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#0284c7" stopOpacity="0.0" />
              </linearGradient>
            </defs>
            {yTicks.map((val, idx) => {
              const y = PAD_T + chartH - ((val - niceMin) / range) * chartH;
              return (
                <g key={idx}>
                  <line x1={PAD_L} y1={y} x2={W - PAD_R} y2={y} stroke="#f1f5f9" strokeWidth="1" />
                  <text x={PAD_L - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8" fontFamily="monospace">
                    {val}
                  </text>
                </g>
              );
            })}
            <line x1={PAD_L} y1={PAD_T + chartH} x2={W - PAD_R} y2={PAD_T + chartH} stroke="#cbd5e1" strokeWidth="1" />
            {xTickIndices.map(idx => {
              const p = points[idx];
              const { x } = getCoords(p.value, idx, points.length);
              return (
                <text key={idx} x={x} y={H - 6} textAnchor="middle" fontSize="8.5" fill="#94a3b8" fontFamily="monospace">
                  {formatLocalHHMM(p.timestamp)}
                </text>
              );
            })}
            <path d={areaStr} fill={`url(#grad-${widget.id})`} />
            <path d={pathStr} fill="none" stroke="#0284c7" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            {hoveredPt && (
              <g>
                <line x1={hoveredPt.x} y1={PAD_T} x2={hoveredPt.x} y2={PAD_T + chartH} stroke="#0284c7" strokeDasharray="3 3" strokeOpacity="0.5" />
                <circle cx={hoveredPt.x} cy={hoveredPt.y} r="4.5" fill="#0284c7" stroke="white" strokeWidth="1.5" />
              </g>
            )}
          </svg>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-text-muted">
            {loading ? "Cargando telemetría..." : "Sin lecturas registradas para este rango."}
          </div>
        )}
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 2. WIDGET: MEDIDOR RADIAL (RADIAL GAUGE) CON EDICIÓN
// -------------------------------------------------------------
function WidgetRadialGauge({ widget, sensors, refreshRate, onEdit, onRemove }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    loadData();
    if (refreshRate > 0) {
      const interval = setInterval(loadData, refreshRate);
      return () => clearInterval(interval);
    }
  }, [widget.sensorCode, widget.metricKey, refreshRate]);

  const loadData = async () => {
    try {
      const res = await fetchAnalyticsHistory(widget.sensorCode, widget.metricKey, '1h');
      setData(res);
    } catch (e) {}
  };

  const val = data?.current ?? 0.0;
  const min = widget.minVal ?? 0;
  const max = widget.maxVal ?? 50;
  const unit = data?.unit || widget.unit || '';

  const pct = Math.max(0, Math.min(1, (val - min) / (max - min || 1)));
  const angle = pct * 180;

  let color = '#10b981';
  if (pct > 0.75) color = '#ef4444';
  else if (pct > 0.55) color = '#f59e0b';

  return (
    <div className="bg-white border border-border rounded-2xl shadow-xs overflow-hidden flex flex-col justify-between p-4 group hover:border-slate-300 transition-all">
      <div className="flex justify-between items-center pb-2 border-b border-border">
        <div className="flex items-center gap-2">
          <Gauge size={16} className="text-uc-blue" />
          <h3 className="font-bold text-xs text-text">{widget.title}</h3>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={onEdit} title="Editar widget" className="text-text-muted hover:text-uc-blue p-0.5">
            <Edit3 size={13} />
          </button>
          <button onClick={onRemove} title="Eliminar widget" className="text-text-muted hover:text-rose-500 p-0.5">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div className="relative flex flex-col items-center justify-center my-2">
        <svg viewBox="0 0 200 115" className="w-48 h-28 overflow-visible">
          <path d="M 20 100 A 80 80 0 0 1 180 100" fill="none" stroke="#e2e8f0" strokeWidth="14" strokeLinecap="round" />
          <path
            d="M 20 100 A 80 80 0 0 1 180 100"
            fill="none"
            stroke={color}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray="251.2"
            strokeDashoffset={251.2 * (1 - pct)}
            style={{ transition: 'stroke-dashoffset 0.6s ease' }}
          />
          <g transform={`translate(100, 100) rotate(${angle - 90})`} style={{ transition: 'transform 0.6s ease' }}>
            <line x1="0" y1="0" x2="0" y2="-65" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
            <circle cx="0" cy="0" r="6" fill="#0f172a" />
          </g>
        </svg>

        <div className="text-center -mt-4">
          <span className="text-2xl font-bold font-mono text-text tabular-nums" style={{ color }}>
            {val.toFixed(1)}
          </span>
          <span className="text-xs font-semibold text-text-muted ml-1">{unit}</span>
        </div>
      </div>

      <div className="flex justify-between text-[10px] font-mono text-text-muted px-2 pt-2 border-t border-border/60">
        <span>Mín: {min} {unit}</span>
        <span className="font-semibold text-text">{widget.sensorCode}</span>
        <span>Máx: {max} {unit}</span>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 3. WIDGET: TARJETA KPI CON SPARKLINE CON EDICIÓN
// -------------------------------------------------------------
function WidgetKpiCard({ widget, sensors, refreshRate, onEdit, onRemove }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    loadData();
    if (refreshRate > 0) {
      const interval = setInterval(loadData, refreshRate);
      return () => clearInterval(interval);
    }
  }, [widget.sensorCode, widget.metricKey, refreshRate]);

  const loadData = async () => {
    try {
      const res = await fetchAnalyticsHistory(widget.sensorCode, widget.metricKey, '6h');
      setData(res);
    } catch (e) {}
  };

  const current = data?.current ?? 0.0;
  const points = data?.points || [];
  const unit = data?.unit || widget.unit || '';

  const sparkWidth = 120;
  const sparkHeight = 35;
  const minVal = data?.min ?? 0;
  const maxVal = Math.max(data?.max ?? 10, minVal + 1);

  const sparkPath = points.length > 1 ? points.map((p, i) => {
    const x = (i / (points.length - 1)) * sparkWidth;
    const y = sparkHeight - ((p.value - minVal) / (maxVal - minVal || 1)) * sparkHeight;
    return `${i === 0 ? 'M' : 'L'} ${x},${y}`;
  }).join(' ') : '';

  return (
    <div className="bg-white border border-border rounded-2xl shadow-xs p-4 flex flex-col justify-between group hover:border-slate-300 transition-all">
      <div className="flex justify-between items-start pb-2 border-b border-border">
        <div>
          <span className="text-[10px] font-bold uppercase text-text-muted block tracking-wider">
            Tarjeta de Telemetría KPI
          </span>
          <h3 className="font-bold text-xs text-text">{widget.title}</h3>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={onEdit} title="Editar widget" className="text-text-muted hover:text-uc-blue p-0.5">
            <Edit3 size={13} />
          </button>
          <button onClick={onRemove} title="Eliminar widget" className="text-text-muted hover:text-rose-500 p-0.5">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between my-3">
        <div>
          <div className="text-3xl font-bold font-mono text-text tabular-nums">
            {current.toFixed(1)}
            <span className="text-sm font-sans font-semibold text-text-muted ml-1">{unit}</span>
          </div>
          <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1 mt-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
            Reportando en vivo
          </span>
        </div>

        <div className="w-28 h-9">
          {points.length > 1 ? (
            <svg viewBox={`0 0 ${sparkWidth} ${sparkHeight}`} className="w-full h-full overflow-visible">
              <path d={sparkPath} fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" />
            </svg>
          ) : (
            <div className="text-[9px] text-text-muted text-center pt-2">Sin sparkline</div>
          )}
        </div>
      </div>

      <div className="flex justify-between text-[10px] font-mono text-text-muted pt-2 border-t border-border/60">
        <span>Sensor: <b>{widget.sensorCode}</b></span>
        <span>Variable: <b>{widget.metricKey}</b></span>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 4. WIDGET: PANEL DE ACTUADORES (BIM -> IOT) CON CONTROL DINÁMICO
// -------------------------------------------------------------
function WidgetActuatorControls({ widget, sensors, onEdit, onRemove }) {
  const [deviceStates, setDeviceStates] = useState({});
  const [customMethod, setCustomMethod] = useState('');
  const [customParam, setCustomParam] = useState('');
  const [lastFeedback, setLastFeedback] = useState(null);

  const sensorObj = (sensors || []).find(s => s.sensor_code === widget.sensorCode);
  const normalizedCmds = normalizeCommands(sensorObj?.supported_commands);
  const supportedCmds = normalizedCmds.length > 0
    ? normalizedCmds
    : normalizeCommands(['setState', 'toggleState', 'setOpen']);

  const sendCmd = async (method, param) => {
    try {
      await sendDeviceCommand(widget.sensorCode, method, param);
      setDeviceStates(prev => ({
        ...prev,
        [method]: param
      }));
      setLastFeedback(`Enviado: ${method}(${JSON.stringify(param)}) -> ${widget.sensorCode}`);
      setTimeout(() => setLastFeedback(null), 3500);
    } catch (e) {
      setLastFeedback(`Error: ${e.message}`);
      setTimeout(() => setLastFeedback(null), 4000);
    }
  };

  const handleCustomSend = (e) => {
    e.preventDefault();
    if (!customMethod.trim()) return;
    let parsedParam = customParam.trim();
    if (parsedParam.toLowerCase() === 'true') parsedParam = true;
    else if (parsedParam.toLowerCase() === 'false') parsedParam = false;
    else if (!isNaN(Number(parsedParam)) && parsedParam !== '') parsedParam = Number(parsedParam);
    
    sendCmd(customMethod.trim(), parsedParam);
    setCustomMethod('');
    setCustomParam('');
  };

  return (
    <div className="bg-white border border-border rounded-2xl shadow-xs p-4 flex flex-col justify-between group hover:border-slate-300 transition-all">
      <div className="flex justify-between items-center pb-2 border-b border-border">
        <div className="flex items-center gap-1.5">
          <Power size={16} className="text-amber-500" />
          <div>
            <h3 className="font-bold text-xs text-text">{widget.title}</h3>
            <span className="text-[10px] text-text-muted font-mono">
              Actuador: <b>{widget.sensorCode}</b> {sensorObj?.name ? `(${sensorObj.name})` : ''}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={onEdit} title="Editar widget" className="text-text-muted hover:text-uc-blue p-0.5">
            <Edit3 size={13} />
          </button>
          <button onClick={onRemove} title="Eliminar widget" className="text-text-muted hover:text-rose-500 p-0.5">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div className="space-y-3 my-2 text-xs">
        {/* Comandos Dinámicos Declarados por el Dispositivo */}
        <div>
          <span className="text-[10px] font-bold uppercase text-text-muted block mb-1.5">
            Comandos Declarados ({supportedCmds.length}):
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono">
            {supportedCmds.map((cmd, idx) => {
              const method = cmd.method;
              const activeVal = deviceStates[method];

              // 1. Trigger
              if (cmd.type === 'trigger') {
                const isAlarm = method.toLowerCase().includes('alarm');
                return (
                  <button
                    key={cmd.id || idx}
                    onClick={() => sendCmd(method, cmd.trigger_value)}
                    className="p-2 rounded-xl border border-border bg-surface-alt hover:bg-white text-text flex items-center justify-center gap-1.5 font-semibold cursor-pointer col-span-2 sm:col-span-1 transition"
                  >
                    <Bell size={14} className={isAlarm ? "text-rose-500" : "text-amber-500"} />
                    <span className="truncate">{cmd.name}</span>
                  </button>
                );
              }

              // 2. Range
              if (cmd.type === 'range') {
                const currentVal = activeVal !== undefined ? Number(activeVal) : (cmd.min || 0);
                const isOpenBool = currentVal > (cmd.min || 0);
                return (
                  <button
                    key={cmd.id || idx}
                    onClick={() => sendCmd(method, isOpenBool ? cmd.min : cmd.max)}
                    className={`p-2 rounded-xl border flex items-center justify-center gap-1.5 font-semibold transition cursor-pointer col-span-2 sm:col-span-1 ${
                      isOpenBool ? 'bg-cyan-100 border-cyan-300 text-cyan-900 font-bold' : 'border-border bg-surface-alt text-text hover:bg-white'
                    }`}
                  >
                    <Sliders size={14} className={isOpenBool ? "text-cyan-600" : ""} />
                    <span className="truncate">{cmd.name}: {currentVal}{cmd.unit || '%'}</span>
                  </button>
                );
              }

              // 3. Enum
              if (cmd.type === 'enum' && Array.isArray(cmd.options) && cmd.options.length > 0) {
                return (
                  <div key={cmd.id || idx} className="col-span-2 sm:col-span-3 p-1.5 bg-surface-alt rounded-xl border border-border flex items-center justify-between text-[10px]">
                    <span className="font-semibold">{cmd.name}:</span>
                    <div className="flex gap-1">
                      {cmd.options.map(opt => (
                        <button
                          key={opt}
                          onClick={() => sendCmd(method, opt)}
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-mono cursor-pointer ${
                            activeVal === opt ? 'bg-purple-100 text-purple-900 border-purple-300 font-bold' : 'bg-white text-text border-border hover:bg-slate-50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              // 4. Boolean (Toggle ON/OFF)
              const isBoolActive = activeVal !== undefined ? (activeVal === cmd.on_value || Boolean(activeVal)) : false;
              return (
                <button
                  key={cmd.id || idx}
                  onClick={() => sendCmd(method, isBoolActive ? cmd.off_value : cmd.on_value)}
                  className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                    isBoolActive ? 'bg-amber-100 border-amber-300 text-amber-900 font-bold shadow-xs' : 'bg-surface-alt border-border text-text-muted hover:bg-white'
                  }`}
                >
                  <Power size={14} className={isBoolActive ? "text-amber-600" : ""} />
                  <span className="truncate max-w-[90px]">{cmd.name}</span>
                  <span className="text-[9px] font-sans opacity-80">{isBoolActive ? 'ON' : 'OFF'}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sección de Comando Personalizado para CUALQUIER actuador */}
        <div className="pt-2 border-t border-border/60">
          <span className="text-[10px] font-bold uppercase text-text-muted block mb-1">
            Comando Downlink Genérico (MQTT):
          </span>
          <form onSubmit={handleCustomSend} className="flex gap-1.5 font-mono text-[11px]">
            <input
              type="text"
              placeholder="método (ej: setPump)"
              value={customMethod}
              onChange={e => setCustomMethod(e.target.value)}
              className="flex-1 px-2 py-1 bg-surface-alt border border-border rounded-lg text-text placeholder:text-text-muted"
            />
            <input
              type="text"
              placeholder="parámetro"
              value={customParam}
              onChange={e => setCustomParam(e.target.value)}
              className="w-20 px-2 py-1 bg-surface-alt border border-border rounded-lg text-text placeholder:text-text-muted"
            />
            <button
              type="submit"
              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold cursor-pointer transition shrink-0"
              title="Publicar orden al broker MQTT"
            >
              Enviar
            </button>
          </form>
        </div>

        {lastFeedback && (
          <div className="p-1.5 bg-slate-900 text-emerald-300 text-[10px] font-mono rounded-lg flex items-center gap-1.5 animate-fadeIn">
            <CheckCircle2 size={12} className="text-emerald-400 shrink-0" />
            <span className="truncate">{lastFeedback}</span>
          </div>
        )}
      </div>

      <div className="text-[10px] font-mono text-text-muted pt-2 border-t border-border/60 flex justify-between">
        <span>Tópico: <b>commands/{widget.sensorCode}</b></span>
        <span className="text-emerald-600 font-bold">Bidireccional</span>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// 5. WIDGET: MONITOR MULTI-MÉTRICA EN VIVO
// -------------------------------------------------------------
function WidgetLiveTable({ widget, sensors, onPredictMetric, onRemove }) {
  return (
    <div className="bg-white border border-border rounded-2xl shadow-xs overflow-hidden">
      <div className="p-3.5 border-b border-border bg-surface-alt flex justify-between items-center">
        <div className="flex items-center gap-2">
          <Layers size={16} className="text-uc-blue" />
          <h3 className="font-bold text-xs text-text">{widget.title} ({sensors.length} Sensores)</h3>
        </div>
        <button onClick={onRemove} className="text-text-muted hover:text-rose-500">
          <Trash2 size={13} />
        </button>
      </div>

      {sensors.length === 0 ? (
        <div className="p-6 text-center text-xs text-text-muted">
          No hay sensores registrados para monitorear en vivo.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-border bg-surface-alt text-text-secondary text-[11px] font-semibold">
                <th className="py-2.5 px-3">Sensor</th>
                <th className="py-2.5 px-3">Dispositivo</th>
                <th className="py-2.5 px-3">Variables Continuas Descubiertas (Clic para Predecir ML)</th>
                <th className="py-2.5 px-3 text-center">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {sensors.map(s => {
                const details = (s.metrics_detail || []).filter(d => !d.is_boolean);
                const items = details.length > 0
                  ? details
                  : (s.metrics || ['value']).map(m => ({ key: m, label: m, unit: s.unit || '' }));
                return (
                  <tr key={s.sensor_code} className="hover:bg-surface-alt/60">
                    <td className="py-2.5 px-3 font-mono font-bold text-uc-blue whitespace-nowrap">{s.sensor_code}</td>
                    <td className="py-2.5 px-3 text-text">{s.name || s.sensor_code}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        {items.map(d => (
                          <button
                            key={d.key}
                            type="button"
                            onClick={() => onPredictMetric && onPredictMetric(s.sensor_code, d.key)}
                            className="px-2 py-0.5 rounded-md bg-surface-alt hover:bg-blue-50 border border-border hover:border-blue-300 text-[10px] font-mono text-text hover:text-uc-blue transition cursor-pointer flex items-center gap-1"
                            title={`Abrir predicción ML para ${s.sensor_code} :: ${d.key}`}
                          >
                            <span className="font-semibold">{d.key}</span>
                            {d.unit && <span className="text-text-muted">({d.unit})</span>}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-mono text-[10px] font-bold border border-emerald-200">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        ACTIVO
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// 6. WIDGET: GEMELO PREDICTIVO ML (CONFORMAL IC 95% + SIN SOLAPES)
// -------------------------------------------------------------
function WidgetPredictiveForecast({ widget, sensors, onEdit, onRemove }) {
  const [forecast, setForecast] = useState(null);
  const [anomalyReport, setAnomalyReport] = useState(null);
  const [historicalData, setHistoricalData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [horizonHours, setHorizonHours] = useState(widget.horizonHours || 6);
  const [selectedMetric, setSelectedMetric] = useState(widget.metricKey || 'temperature');
  const [selectedSensor, setSelectedSensor] = useState(widget.sensorCode);
  const [showDetailTable, setShowDetailTable] = useState(false);

  // Sincronizar cuando un foco externo (Monitor 3D / Ctrl+K) actualiza el widget
  useEffect(() => {
    if (widget.focusTick) {
      setSelectedSensor(widget.sensorCode);
      setSelectedMetric(widget.metricKey || 'temperature');
    }
  }, [widget.focusTick, widget.sensorCode, widget.metricKey]);

  const sensorObj = sensors.find(s => s.sensor_code === selectedSensor);
  const continuousDetails = (sensorObj?.metrics_detail || []).filter(d => !d.is_boolean);
  const availableMetrics = continuousDetails.length > 0
    ? continuousDetails.map(d => d.key)
    : (sensorObj?.metrics?.filter(m => !m.includes('status') && m !== 'alarm_status') || ['value']);

  const loadAll = useCallback(async (forceRetrain = false) => {
    setLoading(true);
    setError(null);
    const histRange = horizonHours <= 6 ? '6h' : '24h';
    const histResample = horizonHours <= 6 ? '5m' : '15m';
    try {
      const [fc, rawHist] = await Promise.all([
        fetchPredictiveForecast(selectedSensor, selectedMetric, horizonHours, { force_retrain: forceRetrain }),
        fetchAnalyticsHistory(selectedSensor, selectedMetric, histRange, histResample)
      ]);
      let hist = rawHist;
      if (!hist?.points || hist.points.length === 0) {
        let fallback = await fetchAnalyticsHistory(selectedSensor, selectedMetric, '30d', '15m');
        if (!fallback?.points || fallback.points.length === 0) {
          fallback = await fetchAnalyticsHistory(selectedSensor, selectedMetric, 'all', '15m');
        }
        if (fallback?.points && fallback.points.length > 0) {
          hist = { ...fallback, points: fallback.points.slice(-24) };
        }
      }
      setForecast(fc);
      setHistoricalData(hist);

      try {
        const anom = await runAnomalyCheck(selectedSensor, selectedMetric, 48);
        setAnomalyReport(anom);
      } catch (e) {
        setAnomalyReport(null);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [selectedSensor, selectedMetric, horizonHours]);

  useEffect(() => { loadAll(false); }, [loadAll]);

  useEffect(() => {
    const timer = setInterval(() => loadAll(false), 60000);
    return () => clearInterval(timer);
  }, [loadAll]);

  const fcPoints = forecast?.forecast_points || [];
  const histPoints = historicalData?.points || [];
  const modelUsed = forecast?.model_used || 'N/A';
  const suggestedActions = forecast?.suggested_actions || [];
  const anomalies = anomalyReport?.anomalies_detected || [];
  const weatherActive = forecast?.weather_correlation_active || false;
  const activeDetail = (sensorObj?.metrics_detail || []).find(d => d.key === selectedMetric);
  const unit = historicalData?.unit || activeDetail?.unit || widget.unit || '';
  const peakVal = forecast?.exogenous_summary?.predicted_peak_value;
  const peakTime = forecast?.exogenous_summary?.peak_timestamp;

  const [hoveredPoint, setHoveredPoint] = useState(null);

  // --- SVG Dual Curve con Escala Temporal Real y Ticks Redondeados ---
  const W = 740;
  const H = 240;
  const PAD_L = 48;
  const PAD_R = 22;
  const PAD_T = 26;
  const PAD_B = 30;
  const chartW = W - PAD_L - PAD_R;
  const chartH = H - PAD_T - PAD_B;

  const histFrac = 0.42;
  const dividerX = PAD_L + chartW * histFrac;

  const histVals = histPoints.map(p => p.value);
  const fcVals = fcPoints.map(p => p.predicted);
  const ciLows = fcPoints.map(p => p.ci_lower);
  const ciHighs = fcPoints.map(p => p.ci_upper);
  const allVals = [...histVals, ...fcVals, ...ciLows, ...ciHighs].filter(v => v != null && Number.isFinite(v));

  const { niceMin: yMin, niceMax: yMax, ticks: yTickValues } = computeNiceTicks(
    allVals.length > 0 ? Math.min(...allVals) : 0,
    allVals.length > 0 ? Math.max(...allVals) : 50,
    5
  );
  const yRange = yMax - yMin || 1;

  // Mapeo temporal real para los puntos históricos (evita estirar 3 min como si fueran 6h)
  const histTimesMs = histPoints.map(p => {
    const raw = p.timestamp || '';
    const d = new Date(raw.endsWith('Z') || raw.includes('+') ? raw : `${raw}Z`);
    return isNaN(d.getTime()) ? null : d.getTime();
  });
  const validHistMs = histTimesMs.filter(t => t !== null);
  const tHistMin = validHistMs.length >= 2 ? Math.min(...validHistMs) : null;
  const tHistMax = validHistMs.length >= 2 ? Math.max(...validHistMs) : null;
  const spanMin = tHistMin && tHistMax ? Math.max(1, Math.round((tHistMax - tHistMin) / 60000)) : 0;

  const getHistCoord = (val, i) => {
    const tMs = histTimesMs[i];
    let ratio = histVals.length > 1 ? i / (histVals.length - 1) : 1;
    if (tMs !== null && tHistMin !== null && tHistMax !== null && tHistMax > tHistMin) {
      ratio = (tMs - tHistMin) / (tHistMax - tHistMin);
    }
    const x = PAD_L + ratio * (chartW * histFrac);
    const y = PAD_T + chartH - ((val - yMin) / yRange) * chartH;
    return { x, y };
  };

  const getFcCoord = (val, i) => {
    const totalF = Math.max(1, fcVals.length);
    const x = dividerX + ((i + 1) / totalF) * (chartW * (1 - histFrac));
    const y = PAD_T + chartH - ((val - yMin) / yRange) * chartH;
    return { x, y };
  };

  const histPath = histVals.length > 1
    ? histVals.map((v, i) => {
        const { x, y } = getHistCoord(v, i);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ')
    : '';

  const lastHistVal = histVals.length > 0 ? histVals[histVals.length - 1] : (fcVals[0] ?? 0);
  const lastHistCoord = { x: dividerX, y: PAD_T + chartH - ((lastHistVal - yMin) / yRange) * chartH };

  const fcPathParts = fcVals.map((v, i) => {
    const { x, y } = getFcCoord(v, i);
    return `L ${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const fcPath = fcVals.length > 0
    ? `M ${lastHistCoord.x.toFixed(1)},${lastHistCoord.y.toFixed(1)} ${fcPathParts.join(' ')}`
    : '';

  const ciBandPoints = [];
  if (fcVals.length > 0) {
    ciBandPoints.push(`${lastHistCoord.x.toFixed(1)},${lastHistCoord.y.toFixed(1)}`);
    fcPoints.forEach((p, i) => {
      const { x, y } = getFcCoord(p.ci_upper, i);
      ciBandPoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    });
    for (let i = fcPoints.length - 1; i >= 0; i--) {
      const { x, y } = getFcCoord(fcPoints[i].ci_lower, i);
      ciBandPoints.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    ciBandPoints.push(`${lastHistCoord.x.toFixed(1)},${lastHistCoord.y.toFixed(1)}`);
  }
  const ciBandPath = ciBandPoints.length > 2 ? `M ${ciBandPoints.join(' L ')} Z` : '';

  const yTicks = yTickValues.map(v => ({
    val: v,
    y: PAD_T + chartH - ((v - yMin) / yRange) * chartH
  }));

  const histTimeTicks = [];
  if (histPoints.length >= 2) {
    [0, Math.floor(histPoints.length * 0.5)].forEach(idx => {
      const p = histPoints[idx];
      const coord = getHistCoord(p.value, idx);
      histTimeTicks.push({ x: coord.x, label: formatLocalHHMM(p.timestamp) });
    });
  }

  // Máximo 5 etiquetas en el eje X futuro (sin solapamientos) + etiquetas directas solo en Pico y Final
  const fcXStride = Math.max(1, Math.ceil(fcPoints.length / 5));
  const peakIdx = fcVals.length > 0 ? fcVals.indexOf(Math.max(...fcVals)) : -1;
  const lastFcIdx = fcPoints.length - 1;

  const handleSvgMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = ((e.clientX - rect.left) / rect.width) * W;

    if (mouseX < PAD_L || mouseX > W - PAD_R) {
      setHoveredPoint(null);
      return;
    }

    let nearest = null;
    let minDiff = Infinity;

    histPoints.forEach((p, i) => {
      const coord = getHistCoord(p.value, i);
      const diff = Math.abs(coord.x - mouseX);
      if (diff < minDiff) {
        minDiff = diff;
        nearest = { x: coord.x, y: coord.y, value: p.value, timestamp: p.timestamp, isForecast: false };
      }
    });

    fcPoints.forEach((p, i) => {
      const coord = getFcCoord(p.predicted, i);
      const diff = Math.abs(coord.x - mouseX);
      if (diff < minDiff) {
        minDiff = diff;
        nearest = {
          x: coord.x, y: coord.y, value: p.predicted, timestamp: p.timestamp,
          ci_lower: p.ci_lower, ci_upper: p.ci_upper, isForecast: true
        };
      }
    });

    setHoveredPoint(nearest);
  };

  const MODEL_LABELS = {
    'XGBOOST_WEATHER_AWARE_SOTA': 'XGBoost Regularizado + Clima Open-Meteo',
    'RIDGE_CV_REGULARIZED': 'RidgeCV Regularizado (L2 Walk-Forward)',
    'COLD_START_SEASONAL_NAIVE': 'Línea Base Estacional (Cold-Start)'
  };

  return (
    <div className="bg-white border border-border rounded-2xl shadow-xs overflow-hidden group hover:border-slate-300 transition-colors">
      {/* Header limpio sin gradientes saturados */}
      <div className="p-4 border-b border-border bg-surface-alt/70 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-uc-blue/10 border border-uc-blue/20 flex items-center justify-center text-uc-blue shrink-0">
            <Brain size={19} />
          </div>
          <div>
            <h3 className="font-bold text-sm text-text flex items-center gap-2 flex-wrap">
              <span>Gemelo Predictivo Conformal</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-white text-uc-blue font-mono border border-border">
                {selectedSensor} › {selectedMetric}
              </span>
              {forecast?.cadence && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-white text-text-secondary font-mono border border-border">
                  Δt {forecast.cadence}
                </span>
              )}
              {weatherActive && (
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 font-mono border border-sky-200">
                  Clima Cuenca (UTC-5)
                </span>
              )}
              {forecast?.data_lineage?.source && (
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-blue-50 text-uc-blue font-mono border border-blue-200">
                  {forecast.data_lineage.source === 'LAKEHOUSE_SILVER+HOT_SQL'
                    ? 'Lakehouse Parquet + SQL'
                    : forecast.data_lineage.source === 'LAKEHOUSE_SILVER_ONLY'
                    ? 'Lakehouse Parquet'
                    : 'SQL Delta'}
                </span>
              )}
              {forecast?.retrain_reason && (
                <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono border border-slate-200">
                  {forecast.retrain_reason === 'CONCEPT_DRIFT'
                    ? 'Reentrenado por Concept Drift'
                    : forecast.retrain_reason === 'CACHE_HIT'
                    ? 'Caché .joblib vigente'
                    : forecast.retrain_reason}
                </span>
              )}
            </h3>
            <span className="text-[11px] text-text-muted font-mono block mt-0.5">
              {MODEL_LABELS[modelUsed] || modelUsed}
              {forecast?.metrics?.mae != null && (
                <span className="ml-2 text-emerald-700 font-semibold">
                  · MAE: {forecast.metrics.mae} {unit}
                  {forecast.metrics.r2 != null ? ` · R²: ${forecast.metrics.r2}` : ''}
                  {forecast.metrics.smape_pct != null ? ` · sMAPE: ${forecast.metrics.smape_pct}%` : ''}
                </span>
              )}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={selectedSensor}
            onChange={e => {
              setSelectedSensor(e.target.value);
              const s = sensors.find(x => x.sensor_code === e.target.value);
              const firstCont = (s?.metrics_detail || []).find(d => !d.is_boolean);
              setSelectedMetric(firstCont?.key || s?.metrics?.[0] || 'value');
            }}
            className="text-[11px] bg-white border border-border rounded-lg px-2 py-1 font-mono text-text cursor-pointer"
          >
            {sensors.map(s => (
              <option key={s.sensor_code} value={s.sensor_code}>{s.sensor_code}</option>
            ))}
          </select>

          <select
            value={selectedMetric}
            onChange={e => setSelectedMetric(e.target.value)}
            className="text-[11px] bg-white border border-border rounded-lg px-2 py-1 font-mono text-text cursor-pointer"
          >
            {availableMetrics.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <div className="flex bg-white rounded-lg p-0.5 border border-border text-[10px] font-mono">
            {[6, 12, 24].map(h => (
              <button
                key={h}
                onClick={() => setHorizonHours(h)}
                className={`px-2 py-0.5 rounded transition cursor-pointer ${
                  horizonHours === h ? 'bg-uc-blue text-white font-bold' : 'text-text-muted hover:text-text'
                }`}
              >
                +{h}h
              </button>
            ))}
          </div>

          <button onClick={() => loadAll(true)} title="Reentrenar modelo con últimos datos" className="p-1.5 text-text-muted hover:text-uc-blue transition cursor-pointer">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={onEdit} title="Editar widget" className="text-text-muted hover:text-uc-blue p-1">
            <Edit3 size={13} />
          </button>
          <button onClick={onRemove} title="Eliminar widget" className="text-text-muted hover:text-rose-500 p-1">
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {error ? (
        <div className="p-6 text-center text-rose-600 text-xs font-semibold">
          <AlertTriangle size={20} className="mx-auto mb-2" />
          Error al calcular predicción: {error}
        </div>
      ) : loading && !forecast ? (
        <div className="p-8 text-center text-xs text-text-muted flex flex-col items-center gap-2">
          <RefreshCw size={20} className="animate-spin text-uc-blue" />
          Calibrando modelo predictivo y cuantiles conformales...
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 bg-surface border-b border-border/60 font-mono">
            <div className="bg-blue-50/40 p-2.5 rounded-xl border border-uc-blue/20">
              <span className="text-[10px] text-text-secondary block">Actual ({selectedMetric})</span>
              <span className="text-xl font-bold text-uc-blue tabular-nums">
                {historicalData?.current?.toFixed(1) ?? '--'}
              </span>
              <span className="text-[10px] text-text-muted ml-1">{unit}</span>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-border">
              <span className="text-[10px] text-text-secondary block">Pico proyectado</span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg font-bold text-text tabular-nums">{peakVal?.toFixed(1) ?? '--'}</span>
                <span className="text-[10px] text-text-muted">{unit}</span>
                {peakTime && <span className="text-[10px] text-text-muted ml-auto">{formatLocalHHMM(peakTime)}</span>}
              </div>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-border">
              <span className="text-[10px] text-text-secondary block">Anomalías preventivas</span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={`w-2 h-2 rounded-full ${anomalies.length > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                <span className="text-lg font-bold text-text tabular-nums">{anomalies.length}</span>
                <span className="text-[10px] text-text-muted truncate">
                  {anomalies.length === 0 ? 'Sin alertas' : anomalies[0].type}
                </span>
              </div>
            </div>
            <div className="bg-white p-2.5 rounded-xl border border-border">
              <span className="text-[10px] text-text-secondary block">Motor activo</span>
              <span className="text-xs font-bold text-text block mt-1">
                {modelUsed.includes('XGBOOST') ? 'XGBoost Regularizado' : modelUsed.includes('RIDGE') ? 'RidgeCV (L2)' : 'Cold-Start'}
              </span>
              <span className="text-[10px] text-text-muted block">
                {forecast?.training_sample_count ?? 0} cubos · IC 95% ±{forecast?.exogenous_summary?.conformal_q95 ?? '--'}
              </span>
            </div>
          </div>

          {/* SVG Dual Chart sin solapes */}
          <div className="p-4 relative" style={{ minHeight: '260px' }}>
            {hoveredPoint && (
              <div className="absolute top-2 right-4 bg-slate-900/95 text-white px-3 py-1.5 rounded-xl text-xs shadow-lg border border-slate-700 pointer-events-none z-20 flex items-center gap-3 font-mono">
                <span className={`w-2 h-2 rounded-full ${hoveredPoint.isForecast ? 'bg-uc-blue' : 'bg-sky-400'}`} />
                <span className="text-[11px] text-slate-200">{hoveredPoint.isForecast ? 'Predicción' : 'Observado'}</span>
                <span className="text-slate-400 text-[11px]">{formatLocalHHMM(hoveredPoint.timestamp)}</span>
                <span className="font-bold text-white tabular-nums">{hoveredPoint.value.toFixed(2)} {unit}</span>
                {hoveredPoint.isForecast && hoveredPoint.ci_lower !== undefined && (
                  <span className="text-slate-300 text-[10px]">
                    IC [{hoveredPoint.ci_lower.toFixed(1)}–{hoveredPoint.ci_upper.toFixed(1)}]
                  </span>
                )}
              </div>
            )}

            {(histVals.length > 0 || fcVals.length > 0) ? (
              <svg
                className="w-full overflow-visible cursor-crosshair"
                viewBox={`0 0 ${W} ${H}`}
                preserveAspectRatio="xMidYMid meet"
                onMouseMove={handleSvgMouseMove}
                onMouseLeave={() => setHoveredPoint(null)}
              >
                <defs>
                  <linearGradient id={`fc-grad-${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#001781" stopOpacity="0.14" />
                    <stop offset="100%" stopColor="#001781" stopOpacity="0.03" />
                  </linearGradient>
                  <linearGradient id={`hist-grad-${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0284c7" stopOpacity="0.16" />
                    <stop offset="100%" stopColor="#0284c7" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {yTicks.map((t, i) => (
                  <g key={i}>
                    <line x1={PAD_L} y1={t.y} x2={W - PAD_R} y2={t.y} stroke="#f1f5f9" strokeWidth="1" />
                    <text x={PAD_L - 7} y={t.y + 3} textAnchor="end" fontSize="9.5" fill="#94a3b8" fontFamily="monospace">
                      {t.val}
                    </text>
                  </g>
                ))}

                <line x1={PAD_L} y1={PAD_T + chartH} x2={W - PAD_R} y2={PAD_T + chartH} stroke="#cbd5e1" strokeWidth="1" />

                {histTimeTicks.map((ht, idx) => (
                  <g key={`ht-${idx}`}>
                    <line x1={ht.x} y1={PAD_T + chartH} x2={ht.x} y2={PAD_T + chartH + 4} stroke="#94a3b8" />
                    <text x={ht.x} y={PAD_T + chartH + 16} textAnchor="middle" fontSize="8.5" fill="#94a3b8" fontFamily="monospace">
                      {ht.label}
                    </text>
                  </g>
                ))}

                <line x1={dividerX} y1={PAD_T - 4} x2={dividerX} y2={PAD_T + chartH + 4} stroke="#001781" strokeDasharray="4 3" strokeOpacity="0.45" strokeWidth="1.2" />
                <text x={dividerX - 6} y={PAD_T - 9} textAnchor="end" fontSize="8.5" fill="#64748b" fontWeight="600">
                  {spanMin > 0 ? `Observado (${spanMin >= 60 ? `${(spanMin/60).toFixed(1)}h` : `${spanMin}m`})` : 'Observado'}
                </text>
                <text x={dividerX + 6} y={PAD_T - 9} textAnchor="start" fontSize="8.5" fill="#001781" fontWeight="700">
                  Proyección ML +{horizonHours}h (hora local)
                </text>

                {ciBandPath && <path d={ciBandPath} fill={`url(#fc-grad-${widget.id})`} />}

                {histPath && (
                  <path
                    d={`${histPath} L ${lastHistCoord.x.toFixed(1)},${PAD_T + chartH} L ${PAD_L},${PAD_T + chartH} Z`}
                    fill={`url(#hist-grad-${widget.id})`}
                  />
                )}
                {histPath && (
                  <path d={histPath} fill="none" stroke="#0284c7" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                )}
                {fcPath && (
                  <path d={fcPath} fill="none" stroke="#001781" strokeWidth="2.4" strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round" />
                )}

                {fcPoints.length > 0 && (
                  <>
                    <path
                      d={`M ${lastHistCoord.x.toFixed(1)},${lastHistCoord.y.toFixed(1)} ${fcPoints.map((p, i) => {
                        const { x, y } = getFcCoord(p.ci_upper, i);
                        return `L ${x.toFixed(1)},${y.toFixed(1)}`;
                      }).join(' ')}`}
                      fill="none" stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="3 3" opacity="0.55"
                    />
                    <path
                      d={`M ${lastHistCoord.x.toFixed(1)},${lastHistCoord.y.toFixed(1)} ${fcPoints.map((p, i) => {
                        const { x, y } = getFcCoord(p.ci_lower, i);
                        return `L ${x.toFixed(1)},${y.toFixed(1)}`;
                      }).join(' ')}`}
                      fill="none" stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="3 3" opacity="0.55"
                    />
                  </>
                )}

                {fcPoints.map((p, i) => {
                  const { x, y } = getFcCoord(p.predicted, i);
                  const showXTick = i % fcXStride === 0 || i === lastFcIdx;
                  const showDirectVal = i === peakIdx || i === lastFcIdx;
                  return (
                    <g key={i}>
                      <circle cx={x} cy={y} r={showDirectVal ? 3.8 : 2.5} fill="#001781" stroke="white" strokeWidth="1.2" />
                      {showDirectVal && (
                        <text x={x} y={y - 8} textAnchor="middle" fontSize="8.5" fill="#001781" fontWeight="700" fontFamily="monospace">
                          {p.predicted.toFixed(1)}
                        </text>
                      )}
                      {showXTick && (
                        <text x={x} y={PAD_T + chartH + 16} textAnchor="middle" fontSize="8.5" fill="#64748b" fontFamily="monospace">
                          {formatLocalHHMM(p.timestamp)}
                        </text>
                      )}
                    </g>
                  );
                })}

                {hoveredPoint && (
                  <g>
                    <line x1={hoveredPoint.x} y1={PAD_T} x2={hoveredPoint.x} y2={PAD_T + chartH} stroke="#001781" strokeWidth="1.2" strokeDasharray="3 3" strokeOpacity="0.6" />
                    <circle cx={hoveredPoint.x} cy={hoveredPoint.y} r="5.5" fill={hoveredPoint.isForecast ? "#001781" : "#0284c7"} stroke="white" strokeWidth="2" />
                  </g>
                )}

                <text x={PAD_L - 8} y={PAD_T - 9} textAnchor="end" fontSize="9" fill="#64748b" fontFamily="monospace" fontWeight="600">
                  {unit || selectedMetric}
                </text>
              </svg>
            ) : (
              <div className="flex items-center justify-center h-48 text-xs text-text-muted">
                {loading ? 'Calculando modelo predictivo...' : 'Sin datos suficientes para graficar'}
              </div>
            )}
          </div>

          {/* Legend & Explainability */}
          <div className="px-4 pb-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-text-muted border-t border-border/50 pt-2">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-5 h-0.5 bg-sky-600 rounded inline-block" /> Observado ({histPoints.length} cubos)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-5 h-0.5 inline-block" style={{ borderBottom: '2px dashed #001781' }} /> Predicción ML ({modelUsed.includes('XGBOOST') ? 'XGBoost' : modelUsed.includes('RIDGE') ? 'RidgeCV' : 'Baseline'})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-3 bg-blue-950/10 rounded inline-block border border-blue-900/20" /> Banda Conformal 95%
              </span>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              {forecast?.data_lineage?.source && (
                <span className="font-mono text-[10px] text-slate-600 bg-surface-alt px-2 py-0.5 rounded border border-border">
                  {forecast.data_lineage.source === 'LAKEHOUSE_SILVER+HOT_SQL'
                    ? `Lakehouse Silver (${forecast.data_lineage.silver_buckets}) + SQL (${forecast.data_lineage.hot_buckets})`
                    : `${forecast.data_lineage.source} (${forecast.data_lineage.total_buckets ?? histPoints.length})`}
                  {forecast?.retrain_reason ? ` · ${forecast.retrain_reason}` : ''}
                </span>
              )}
              {forecast?.evaluation_summary?.evaluated_count > 0 && (
                <span className="font-mono text-[10px] text-emerald-700 font-semibold">
                  Auditoría Ground-Truth ({forecast.evaluation_summary.evaluated_count} pts): MAE {forecast.evaluation_summary.live_mae} {unit}
                </span>
              )}
            </div>
          </div>

          {forecast?.feature_importances && Object.keys(forecast.feature_importances).length > 0 && (
            <div className="px-4 pb-2.5 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
              <span className="text-text-muted font-semibold mr-1">Variables influyentes:</span>
              {Object.entries(forecast.feature_importances).slice(0, 4).map(([k, v]) => (
                <span key={k} className="px-1.5 py-0.5 rounded bg-surface-alt text-text-secondary border border-border">
                  {k}: <b className="text-text">{(v * 100).toFixed(0)}%</b>
                </span>
              ))}
            </div>
          )}

          {/* Collapsible Forecast Points Table */}
          {fcPoints.length > 0 && (
            <div className="px-4 pb-3">
              <button
                type="button"
                onClick={() => setShowDetailTable(!showDetailTable)}
                className="w-full py-1.5 px-3 rounded-xl border border-border bg-surface-alt hover:bg-white text-[11px] font-semibold text-text-secondary flex items-center justify-between transition cursor-pointer"
              >
                <span>Tabla numérica de proyección ({fcPoints.length} pasos · hora local / UTC)</span>
                {showDetailTable ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showDetailTable && (
                <div className="mt-2 bg-surface-alt rounded-xl border border-border overflow-x-auto max-h-56 overflow-y-auto">
                  <table className="w-full text-[11px] text-left">
                    <thead className="sticky top-0 bg-white border-b border-border text-text-secondary font-semibold">
                      <tr>
                        <th className="py-1.5 px-3">Hora Local</th>
                        <th className="py-1.5 px-3 text-right">Predicho</th>
                        <th className="py-1.5 px-3 text-right">IC 95% Inferior</th>
                        <th className="py-1.5 px-3 text-right">IC 95% Superior</th>
                        <th className="py-1.5 px-3 text-right">Incertidumbre ±</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50 font-mono">
                      {fcPoints.map((p, i) => (
                        <tr key={i} className="hover:bg-white">
                          <td className="py-1.5 px-3 text-text">{formatLocalHHMM(p.timestamp)}</td>
                          <td className="py-1.5 px-3 text-right font-bold text-uc-blue tabular-nums">{p.predicted.toFixed(2)} {unit}</td>
                          <td className="py-1.5 px-3 text-right text-text-muted tabular-nums">{p.ci_lower.toFixed(2)}</td>
                          <td className="py-1.5 px-3 text-right text-text-muted tabular-nums">{p.ci_upper.toFixed(2)}</td>
                          <td className="py-1.5 px-3 text-right text-text-muted tabular-nums">± {((p.ci_upper - p.ci_lower) / 2).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Prescriptive Actions */}
          {suggestedActions.length > 0 && (
            <div className="px-4 pb-3 space-y-2">
              <h4 className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">
                <Target size={13} /> Acciones Prescriptivas ({suggestedActions.length})
              </h4>
              {suggestedActions.map((a, i) => (
                <div key={i} className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle size={12} className="text-amber-600" />
                    {a.rule_name} · <span className="font-mono text-[10px]">{a.severity}</span>
                  </div>
                  <div className="text-[10px]">{a.trigger_condition}</div>
                  <div className="text-[10px] font-semibold text-amber-800">{a.recommended_action}</div>
                </div>
              ))}
            </div>
          )}

          {/* Anomaly Diagnostics */}
          {anomalies.length > 0 && (
            <div className="px-4 pb-3 space-y-2">
              <h4 className="text-[11px] font-bold text-rose-700 flex items-center gap-1.5">
                <Shield size={13} /> Diagnóstico Preventivo ({anomalies.length})
              </h4>
              {anomalies.map((a, i) => (
                <div key={i} className={`p-2.5 rounded-xl text-[11px] border space-y-0.5 ${
                  a.severity === 'CRÍTICO'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}>
                  <div className="font-bold font-mono">{a.type} · {a.severity}</div>
                  <div className="text-[10px]">{a.description}</div>
                </div>
              ))}
            </div>
          )}

          {suggestedActions.length === 0 && anomalies.length === 0 && (
            <div className="px-4 pb-3">
              <div className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                <div>
                  <span className="font-bold">Operación estable.</span> La proyección a +{horizonHours}h permanece dentro de los umbrales configurados y sin anomalías de residuos.
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// MODAL: EDICIÓN IN-PLACE DE CUALQUIER WIDGET
// -------------------------------------------------------------
function WidgetEditModal({ widget, sensors, onSave, onClose }) {
  const [title, setTitle] = useState(widget.title);
  const [sensorCode, setSensorCode] = useState(widget.sensorCode);
  const [metricKey, setMetricKey] = useState(widget.metricKey);
  const [minVal, setMinVal] = useState(widget.minVal ?? 0);
  const [maxVal, setMaxVal] = useState(widget.maxVal ?? 100);
  const [unit, setUnit] = useState(widget.unit ?? '');

  const currentS = sensors.find(x => x.sensor_code === sensorCode);
  const metricOptions = currentS?.metrics_detail || (currentS?.metrics || [metricKey || 'value']).map(m => ({ key: m, label: m, unit: currentS?.unit || '' }));

  const handleSave = (e) => {
    e.preventDefault();
    onSave({
      ...widget,
      title,
      sensorCode,
      metricKey,
      minVal: Number(minVal),
      maxVal: Number(maxVal),
      unit
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-border shadow-2xl w-full max-w-sm overflow-hidden animate-fadeIn">
        <div className="p-4 bg-slate-900 text-white flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Settings2 size={16} />
            <h3 className="font-bold text-sm">Personalizar Widget</h3>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-3.5 text-xs">
          <div>
            <label className="font-bold text-text block mb-1">Título del Widget:</label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full p-2 bg-surface-alt border border-border rounded-xl font-medium"
              required
            />
          </div>

          <div>
            <label className="font-bold text-text block mb-1">Sensor Vinculado:</label>
            <select
              value={sensorCode}
              onChange={e => {
                setSensorCode(e.target.value);
                const s = sensors.find(x => x.sensor_code === e.target.value);
                const firstD = (s?.metrics_detail || []).find(d => !d.is_boolean);
                const mk = firstD?.key || s?.metrics?.[0] || 'value';
                setMetricKey(mk);
                const cfg = getMetricPresetConfig(mk, firstD?.unit || s?.unit || '');
                setUnit(cfg.unit);
                setMinVal(cfg.minVal);
                setMaxVal(cfg.maxVal);
              }}
              className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono text-text"
            >
              {sensors.map(s => (
                <option key={s.sensor_code} value={s.sensor_code}>
                  {s.sensor_code} ({s.name || s.type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-bold text-text block mb-1">Variable de Telemetría:</label>
            <select
              value={metricKey}
              onChange={e => {
                const mk = e.target.value;
                setMetricKey(mk);
                const d = metricOptions.find(x => x.key === mk);
                const cfg = getMetricPresetConfig(mk, d?.unit || '');
                setUnit(cfg.unit);
                setMinVal(cfg.minVal);
                setMaxVal(cfg.maxVal);
              }}
              className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono text-text"
            >
              {metricOptions.map(d => (
                <option key={d.key} value={d.key}>
                  {d.label} ({d.key}){d.unit ? ` — ${d.unit}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold text-text block mb-1">Mínimo Escala:</label>
              <input
                type="number"
                value={minVal}
                onChange={e => setMinVal(e.target.value)}
                className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-text block mb-1">Máximo Escala:</label>
              <input
                type="number"
                value={maxVal}
                onChange={e => setMaxVal(e.target.value)}
                className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-text block mb-1">Unidad (°C, %, ppm, lux, W):</label>
            <input
              type="text"
              value={unit}
              onChange={e => setUnit(e.target.value)}
              className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 border border-border rounded-xl text-text-secondary hover:bg-surface-alt"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 bg-uc-blue text-white rounded-xl font-bold shadow-xs hover:bg-blue-900 flex items-center gap-1.5"
            >
              <Check size={14} />
              <span>Guardar Cambios</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
