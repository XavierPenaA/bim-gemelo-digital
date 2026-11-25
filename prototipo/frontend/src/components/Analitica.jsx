import React, { useState, useEffect, useCallback } from 'react';
import { 
  fetchAnalyticsSensors, fetchAnalyticsHistory, purgeOrphanTelemetry, sendDeviceCommand,
  fetchPredictiveForecast, runAnomalyCheck
} from '../services/api';
import { normalizeCommands } from '../utils/commandHelper';
import { 
  BarChart2, TrendingUp, RefreshCw, Calendar, Download, 
  Trash2, Plus, Clock, Activity, Thermometer, Wind, Users, Zap,
  Gauge, LayoutGrid, CheckCircle2, AlertTriangle, Lightbulb, Bell, 
  Sliders, Eye, SlidersHorizontal, Settings2, Power, Layers,
  Sparkles, Wand2, HelpCircle, Edit3, X, Check, Brain, Shield, Target
} from 'lucide-react';

export default function Analitica() {
  const [sensors, setSensors] = useState([]);
  const [widgets, setWidgets] = useState(() => {
    try {
      const saved = localStorage.getItem('bim_iot_tb_widgets_v3');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return []; // Cero hardcodeo: inicia limpio si no hay configuración guardada
  });

  const [autoRefreshRate, setAutoRefreshRate] = useState(3000); // 3s
  const [globalTimeRange, setGlobalTimeRange] = useState('24h');
  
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

  // 1. Cargar catálogo real de sensores desde la base de datos
  useEffect(() => {
    loadSensors();
  }, []);

  // 2. Persistir widgets en localStorage
  useEffect(() => {
    try {
      localStorage.setItem('bim_iot_tb_widgets_v3', JSON.stringify(widgets));
    } catch (e) {}
  }, [widgets]);

  const loadSensors = async () => {
    try {
      const data = await fetchAnalyticsSensors();
      const validSensors = data || [];
      setSensors(validSensors);

      // Si los sensores fueron borrados en la BD, limpiar widgets huérfanos que apuntan a la nada
      if (validSensors.length === 0) {
        setWidgets(prev => prev.filter(w => w.type === 'table'));
      } else {
        const validCodes = validSensors.map(s => s.sensor_code);
        setWidgets(prev => prev.filter(w => w.type === 'table' || validCodes.includes(w.sensorCode)));
      }

      if (validSensors.length > 0 && !newWidgetSensor) {
        setNewWidgetSensor(validSensors[0].sensor_code);
        setNewWidgetMetric(validSensors[0].metrics?.[0] || 'value');
        setNewWidgetTitle(`${validSensors[0].sensor_code}`);
      }
    } catch (err) {
      console.error("Error cargando sensores en analítica:", err);
    }
  };

  const handleSensorSelect = (code) => {
    setNewWidgetSensor(code);
    const s = sensors.find(item => item.sensor_code === code);
    const metric = s?.metrics?.[0] || 'value';
    setNewWidgetMetric(metric);
    setNewWidgetTitle(`${s?.name || code} - ${metric}`);
  };

  const handleAddWidgetManual = (e) => {
    e.preventDefault();
    const id = `w_${newWidgetType}_${Date.now()}`;
    const selectedS = sensors.find(s => s.sensor_code === newWidgetSensor);

    const newW = {
      id,
      type: newWidgetType,
      sensorCode: newWidgetSensor || (sensors[0]?.sensor_code || 'SENS'),
      metricKey: newWidgetMetric || 'value',
      title: newWidgetTitle.trim() || `${newWidgetType.toUpperCase()} - ${newWidgetSensor}`,
      timeRange: globalTimeRange,
      unit: selectedS?.unit || '',
      minVal: newWidgetType === 'gauge' ? 0 : undefined,
      maxVal: newWidgetType === 'gauge' ? (selectedS?.type === 'Clima' ? 50 : 100) : undefined,
      threshold: newWidgetType === 'gauge' ? 30 : undefined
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

  // Motor de Auto-Generación Inteligente basado en los sensores reales de la BD
  const autoGenerateOptimalDashboard = () => {
    if (sensors.length === 0) {
      alert("No hay sensores registrados en la base de datos. Agrégalos en Administración > Descubrimiento IoT o enciende el simulador.");
      return;
    }

    const generated = [];
    const usedSensors = new Set();

    sensors.forEach((s, idx) => {
      usedSensors.add(s.sensor_code);
      const isClima = s.type === 'Clima';
      const isSolar = s.type === 'Solar' || s.type === 'Eléctrico';
      const isOcup = s.type === 'Ocupación';
      const isActuator = s.type === 'Actuador' || s.sensor_code.includes('AULA');

      if (isClima && (s.unit.includes('°C') || s.metrics?.includes('temperature'))) {
        generated.push({
          id: `w_gauge_${s.sensor_code}_${Date.now()}_${idx}`,
          type: 'gauge',
          sensorCode: s.sensor_code,
          metricKey: s.metrics?.[0] || 'temperature',
          title: `Medidor Térmico (${s.name || s.sensor_code})`,
          minVal: 0,
          maxVal: 50,
          threshold: 28,
          unit: s.unit || '°C'
        });
        generated.push({
          id: `w_chart_${s.sensor_code}_${Date.now()}_${idx}`,
          type: 'chart',
          sensorCode: s.sensor_code,
          metricKey: s.metrics?.[0] || 'temperature',
          title: `Curva Temporal (${s.name || s.sensor_code})`,
          timeRange: '24h',
          unit: s.unit || '°C'
        });
      } else if (isClima && (s.unit.includes('%') || s.metrics?.includes('humidity'))) {
        generated.push({
          id: `w_kpi_${s.sensor_code}_${Date.now()}_${idx}`,
          type: 'kpi',
          sensorCode: s.sensor_code,
          metricKey: s.metrics?.[0] || 'humidity',
          title: `Humedad (${s.name || s.sensor_code})`,
          unit: s.unit || '%'
        });
      } else if (isOcup) {
        generated.push({
          id: `w_kpi_${s.sensor_code}_${Date.now()}_${idx}`,
          type: 'kpi',
          sensorCode: s.sensor_code,
          metricKey: s.metrics?.[0] || 'occupancy',
          title: `Conteo de Ocupación (${s.name || s.sensor_code})`,
          unit: 'personas'
        });
      } else if (isSolar) {
        generated.push({
          id: `w_gauge_${s.sensor_code}_${Date.now()}_${idx}`,
          type: 'gauge',
          sensorCode: s.sensor_code,
          metricKey: s.metrics?.[0] || 'value',
          title: `Potencia Solar (${s.name || s.sensor_code})`,
          minVal: 0,
          maxVal: 15,
          threshold: 12,
          unit: s.unit || 'kW'
        });
        generated.push({
          id: `w_chart_${s.sensor_code}_${Date.now()}_${idx}`,
          type: 'chart',
          sensorCode: s.sensor_code,
          metricKey: s.metrics?.[0] || 'value',
          title: `Generación Solar (${s.name || s.sensor_code})`,
          timeRange: '24h',
          unit: s.unit || 'kW'
        });
      } else {
        generated.push({
          id: `w_kpi_${s.sensor_code}_${Date.now()}_${idx}`,
          type: 'kpi',
          sensorCode: s.sensor_code,
          metricKey: s.metrics?.[0] || 'value',
          title: s.name || s.sensor_code,
          unit: s.unit || ''
        });
      }
    });

    // Añadir panel de control si hay sensores tipo actuador o nodo de aula
    const hasActuators = sensors.some(s => s.type === 'Actuador' || s.sensor_code.includes('AULA'));
    if (hasActuators) {
      const targetS = sensors.find(s => s.sensor_code.includes('AULA')) || sensors[0];
      generated.push({
        id: `w_actuators_${Date.now()}`,
        type: 'actuators',
        sensorCode: targetS.sensor_code,
        title: `Control de Actuadores (${targetS.sensor_code})`
      });
    }

    // Añadir Widget Predictivo ML del Gemelo Digital para el primer sensor con métricas continuas
    const forecastSensor = sensors.find(s => s.metrics && s.metrics.length > 0) || sensors[0];
    if (forecastSensor) {
      const fMetric = (forecastSensor.metrics || ['value']).find(m => 
        ['temperature', 'humidity', 'co2', 'power', 'lux', 'pressure', 'voltage', 'current', 'value'].includes(m)
      ) || forecastSensor.metrics?.[0] || 'value';
      generated.push({
        id: `w_forecast_${forecastSensor.sensor_code}_${Date.now()}`,
        type: 'forecast',
        sensorCode: forecastSensor.sensor_code,
        metricKey: fMetric,
        title: `Gemelo Predictivo ML — ${fMetric} (${forecastSensor.sensor_code})`,
        horizonHours: 6,
        unit: forecastSensor.unit || ''
      });
    }

    // Añadir tabla general en vivo
    generated.push({
      id: `w_table_${Date.now()}`,
      type: 'table',
      title: 'Monitor de Telemetría en Vivo'
    });

    setWidgets(generated);
    setNotification(`Tablero auto-generado dinámicamente con ${generated.length} widgets a partir de tus ${sensors.length} sensores activos.`);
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

      {/* Barra de Asistente IA Local / Zero-Token SLM Dashboard Generator */}
      <AIDashboardPromptBar 
        sensors={sensors}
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
        <div className="p-12 text-center bg-white rounded-2xl border-2 border-dashed border-border text-text-muted flex flex-col items-center justify-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-surface-alt border border-border flex items-center justify-center text-slate-400">
            <LayoutGrid size={28} />
          </div>
          <div>
            <h3 className="font-bold text-sm text-text">Tablero Limpio y Personalizable</h3>
            <p className="text-xs text-text-secondary max-w-md mx-auto mt-1">
              No hay widgets estáticos ni datos hardcodeados. Utiliza el asistente de IA local o agrega manualmente tus widgets para monitorear exactamente lo que necesitas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              onClick={autoGenerateOptimalDashboard}
              className="px-4 py-2 bg-uc-blue text-white rounded-xl text-xs font-bold shadow-xs hover:bg-uc-blue-dark flex items-center gap-2 transition cursor-pointer"
            >
              <Wand2 size={15} />
              <span>Auto-Generar Tablero con Sensores Activos</span>
            </button>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-4 py-2 bg-surface-alt border border-border text-text rounded-xl text-xs font-bold hover:bg-white flex items-center gap-2 transition cursor-pointer"
            >
              <Plus size={15} />
              <span>Agregar Widget Manualmente</span>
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
      {showAddModal && (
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
                  <label className="font-bold text-text block mb-1">Variable de Telemetría:</label>
                  <input
                    type="text"
                    value={newWidgetMetric}
                    onChange={e => setNewWidgetMetric(e.target.value)}
                    placeholder="temperature, humidity, value..."
                    className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono"
                    required
                  />
                </div>
              )}

              <div>
                <label className="font-bold text-text block mb-1">Título del Widget:</label>
                <input
                  type="text"
                  value={newWidgetTitle}
                  onChange={e => setNewWidgetTitle(e.target.value)}
                  placeholder="Ej: Medidor de Temperatura Aula 101"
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
      )}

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
function AIDashboardPromptBar({ sensors, onGenerate, onAutoGenerate }) {
  const [promptText, setPromptText] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!promptText.trim()) return;
    onGenerate(promptText);
  };

  const suggestions = [
    "Medidor radial y curva de temperatura",
    "Monitoreo de energía y actuadores de luz",
    "Tarjetas de humedad y conteo de personas",
    "Tablero completo de todos los sensores"
  ];

  return (
    <div className="bg-white p-4 rounded-xl text-text shadow-xs border border-border space-y-3">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-uc-blue shrink-0">
            <Sparkles size={16} />
          </div>
          <div>
            <h3 className="font-semibold text-xs text-text flex items-center gap-1.5">
              <span>Asistente de Tableros en Lenguaje Natural</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-uc-blue font-mono border border-blue-200">
                NLU Local / Procesamiento Semántico
              </span>
            </h3>
            <p className="text-[11px] text-text-muted mt-0.5">
              Escribe en lenguaje natural qué sensores o visualizaciones deseas desplegar (análisis semántico local, sin tokens ni dependencias externas).
            </p>
          </div>
        </div>

        <button
          onClick={onAutoGenerate}
          className="px-3 py-1.5 bg-surface-alt hover:bg-slate-100 text-text rounded-lg text-xs font-semibold border border-border transition flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <Wand2 size={13} className="text-uc-blue" />
          <span>Auto-generar</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={promptText}
            onChange={e => setPromptText(e.target.value)}
            placeholder="Ej: Quiero un medidor de temperatura, una tarjeta para la humedad y controlar las luces..."
            className="w-full px-3 py-2 text-xs bg-surface-alt border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-uc-blue focus:bg-white font-medium transition"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 bg-uc-blue hover:bg-uc-blue-dark text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer"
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
// 1. WIDGET: SERIE TEMPORAL (LINE CHART) CON EDICIÓN
// -------------------------------------------------------------
function WidgetTimeSeriesChart({ widget, sensors, globalTimeRange, refreshRate, onEdit, onRemove }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [timeRange, setTimeRange] = useState(widget.timeRange || globalTimeRange || '24h');

  useEffect(() => {
    setTimeRange(globalTimeRange);
  }, [globalTimeRange]);

  useEffect(() => {
    loadData();
    if (refreshRate > 0) {
      const interval = setInterval(loadData, refreshRate);
      return () => clearInterval(interval);
    }
  }, [widget.sensorCode, widget.metricKey, timeRange, refreshRate]);

  const loadData = async () => {
    try {
      const res = await fetchAnalyticsHistory(widget.sensorCode, widget.metricKey, timeRange);
      setData(res);
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  };

  const points = data?.points || [];
  const unit = data?.unit || widget.unit || '';

  const W = 520;
  const H = 170;
  const PAD_X = 20;
  const PAD_Y = 20;

  const minVal = data?.min ?? 0;
  const maxVal = Math.max(data?.max ?? 10, minVal + 1);
  const range = maxVal - minVal || 1;

  const getCoords = (val, i, total) => {
    const x = PAD_X + (i / Math.max(1, total - 1)) * (W - PAD_X * 2);
    const normalizedY = (val - minVal) / range;
    const y = H - PAD_Y - (normalizedY * (H - PAD_Y * 2));
    return { x, y };
  };

  const pathStr = points.length > 0 
    ? points.map((p, i) => {
        const { x, y } = getCoords(p.value, i, points.length);
        return `${i === 0 ? 'M' : 'L'} ${x},${y}`;
      }).join(' ')
    : '';

  const areaStr = points.length > 0 
    ? `${pathStr} L ${W - PAD_X},${H - PAD_Y} L ${PAD_X},${H - PAD_Y} Z` 
    : '';

  return (
    <div className="bg-white border border-border rounded-2xl shadow-xs overflow-hidden flex flex-col h-full group hover:border-slate-300 transition-all">
      <div className="p-3.5 border-b border-border bg-surface-alt flex justify-between items-center">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-uc-blue text-[18px]">show_chart</span>
          <div>
            <h3 className="font-bold text-xs text-text">{widget.title}</h3>
            <span className="text-[10px] text-text-muted font-mono">{widget.sensorCode} • {widget.metricKey}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex bg-white rounded-lg p-0.5 border border-border text-[10px] font-mono">
            {['1h', '6h', '24h', '7d'].map(r => (
              <button
                key={r}
                onClick={() => setTimeRange(r)}
                className={`px-1.5 py-0.5 rounded transition ${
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

      {/* Gráfico SVG */}
      <div className="p-3 flex-1 h-[170px] relative bg-gradient-to-b from-white to-surface/30">
        {points.length > 0 ? (
          <div className="w-full h-full relative">
            <svg className="w-full h-full overflow-visible" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
              <defs>
                <linearGradient id={`grad-${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0284c7" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <line x1={PAD_X} y1={PAD_Y} x2={W - PAD_X} y2={PAD_Y} stroke="#e2e8f0" strokeDasharray="3 3" />
              <line x1={PAD_X} y1={H - PAD_Y} x2={W - PAD_X} y2={H - PAD_Y} stroke="#e2e8f0" />
              <path d={areaStr} fill={`url(#grad-${widget.id})`} />
              <path d={pathStr} fill="none" stroke="#0284c7" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          </div>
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
// 5. WIDGET: MONITOR EN VIVO
// -------------------------------------------------------------
function WidgetLiveTable({ widget, sensors, onRemove }) {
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
                <th className="py-2 px-3">Código</th>
                <th className="py-2 px-3">Nombre</th>
                <th className="py-2 px-3">Categoría</th>
                <th className="py-2 px-3">Variables</th>
                <th className="py-2 px-3 text-center">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {sensors.map(s => (
                <tr key={s.sensor_code} className="hover:bg-surface-alt/60">
                  <td className="py-2 px-3 font-mono font-bold text-uc-blue">{s.sensor_code}</td>
                  <td className="py-2 px-3 text-text">{s.name || s.sensor_code}</td>
                  <td className="py-2 px-3 text-text-secondary">{s.type}</td>
                  <td className="py-2 px-3 font-mono text-[11px] text-text-muted">
                    {(s.metrics || ['value']).join(', ')}
                  </td>
                  <td className="py-2 px-3 text-center">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-mono text-[10px] font-bold border border-emerald-200">
                      ACTIVO
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// 6. WIDGET: GEMELO PREDICTIVO ML (FORECAST + ANOMALÍAS + PRESCRIPCIÓN)
//    100% genérico: funciona con CUALQUIER sensor y CUALQUIER métrica.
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

  // Métricas disponibles del sensor seleccionado
  const sensorObj = sensors.find(s => s.sensor_code === selectedSensor);
  const availableMetrics = sensorObj?.metrics?.filter(m =>
    !m.includes('status') && m !== 'alarm_status'
  ) || ['value'];

  const loadAll = useCallback(async (forceRetrain = false) => {
    setLoading(true);
    setError(null);
    try {
      const [fc, hist] = await Promise.all([
        fetchPredictiveForecast(selectedSensor, selectedMetric, horizonHours, { force_retrain: forceRetrain }),
        fetchAnalyticsHistory(selectedSensor, selectedMetric, '6h')
      ]);
      setForecast(fc);
      setHistoricalData(hist);
      
      // Anomaly check in background (non-blocking)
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

  // Auto-refresh every 60s using cached artifact (< 5ms inference)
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
  const unit = historicalData?.unit || widget.unit || '';
  const peakVal = forecast?.exogenous_summary?.predicted_peak_value;
  const peakTime = forecast?.exogenous_summary?.peak_timestamp;

  // Estado para la inspección interactiva al pasar el mouse (Scrubbing / Tooltip)
  const [hoveredPoint, setHoveredPoint] = useState(null);

  // --- SVG Dual Curve ---
  const W = 720;
  const H = 230;
  const PAD_X = 45;
  const PAD_Y = 25;
  const chartW = W - PAD_X * 2;
  const chartH = H - PAD_Y * 2;

  // Proporción visual equilibrada: 55% para histórico y 45% para proyección ML
  const histFrac = 0.55;
  const dividerX = PAD_X + chartW * histFrac;

  // Combine historical and forecast values for unified Y-scale
  const histVals = histPoints.map(p => p.value);
  const fcVals = fcPoints.map(p => p.predicted);
  const ciLows = fcPoints.map(p => p.ci_lower);
  const ciHighs = fcPoints.map(p => p.ci_upper);
  const allVals = [...histVals, ...fcVals, ...ciLows, ...ciHighs].filter(v => v != null);

  const yMin = allVals.length > 0 ? Math.min(...allVals) - 0.5 : 0;
  const yMax = allVals.length > 0 ? Math.max(...allVals) + 0.5 : 50;
  const yRange = yMax - yMin || 1;

  const getHistCoord = (val, i) => {
    const totalH = Math.max(1, histVals.length - 1);
    const x = PAD_X + (i / totalH) * (chartW * histFrac);
    const y = PAD_Y + chartH - ((val - yMin) / yRange) * chartH;
    return { x, y };
  };

  const getFcCoord = (val, i) => {
    const totalF = Math.max(1, fcVals.length);
    const x = dividerX + ((i + 1) / totalF) * (chartW * (1 - histFrac));
    const y = PAD_Y + chartH - ((val - yMin) / yRange) * chartH;
    return { x, y };
  };

  // Historical path
  const histPath = histVals.length > 1
    ? histVals.map((v, i) => {
        const { x, y } = getHistCoord(v, i);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ')
    : '';

  // Conexión continua: el último punto histórico se enlaza exactamente sobre la línea de AHORA
  const lastHistCoord = histVals.length > 0
    ? { x: dividerX, y: PAD_Y + chartH - ((histVals[histVals.length - 1] - yMin) / yRange) * chartH }
    : null;

  const fcPathParts = fcVals.map((v, i) => {
    const { x, y } = getFcCoord(v, i);
    return `L ${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const fcPath = lastHistCoord
    ? `M ${lastHistCoord.x.toFixed(1)},${lastHistCoord.y.toFixed(1)} ${fcPathParts.join(' ')}`
    : fcPathParts.length > 0 ? `M ${fcPathParts[0].replace('L', '')} ${fcPathParts.slice(1).join(' ')}` : '';

  // Confidence band polygon (se expande desde dividerX hacia el horizonte)
  const ciBandPoints = [];
  if (lastHistCoord && fcVals.length > 0) {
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

  // Ticks para el eje Y
  const yTicks = [];
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    const val = yMin + (yRange * i / tickCount);
    const y = PAD_Y + chartH - (i / tickCount) * chartH;
    yTicks.push({ val: val.toFixed(1), y });
  }

  // Ticks con marcas de tiempo en el eje X para la serie histórica
  const histTimeTicks = [];
  if (histPoints.length >= 2) {
    const indices = [0, Math.floor(histPoints.length * 0.35), Math.floor(histPoints.length * 0.70)];
    indices.forEach(idx => {
      const p = histPoints[idx];
      const coord = getHistCoord(p.value, idx);
      const raw = p.timestamp || '';
      let label = raw.includes('T') ? raw.split('T')[1].substring(0, 5) : raw.substring(11, 16);
      if (!label && raw) label = raw.substring(0, 5);
      if (label) histTimeTicks.push({ x: coord.x, label });
    });
  }

  // Controlador de inspección interactiva con el mouse
  const handleSvgMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX = e.clientX - rect.left;
    const scaleX = W / rect.width;
    const mouseX = clientX * scaleX;

    if (mouseX < PAD_X || mouseX > W - PAD_X) {
      setHoveredPoint(null);
      return;
    }

    let nearest = null;
    let minDiff = Infinity;

    // Buscar en histórico
    histPoints.forEach((p, i) => {
      const coord = getHistCoord(p.value, i);
      const diff = Math.abs(coord.x - mouseX);
      if (diff < minDiff) {
        minDiff = diff;
        nearest = {
          x: coord.x,
          y: coord.y,
          value: p.value,
          timestamp: p.timestamp,
          isForecast: false
        };
      }
    });

    // Buscar en pronóstico
    fcPoints.forEach((p, i) => {
      const coord = getFcCoord(p.predicted, i);
      const diff = Math.abs(coord.x - mouseX);
      if (diff < minDiff) {
        minDiff = diff;
        nearest = {
          x: coord.x,
          y: coord.y,
          value: p.predicted,
          timestamp: p.timestamp,
          ci_lower: p.ci_lower,
          ci_upper: p.ci_upper,
          isForecast: true
        };
      }
    });

    setHoveredPoint(nearest);
  };

  // Model label map SOTA
  const MODEL_LABELS = {
    'XGBOOST_WEATHER_AWARE_SOTA': 'XGBoost SOTA + Clima Exógeno + Inercia Térmica',
    'XGBOOST_AUTOREGRESSIVE_SOTA': 'XGBoost SOTA Autorregresivo (Lags + Ciclos)',
    'RIDGE_CV_REGULARIZED': 'RidgeCV Regularizado (L2 + Escalado)',
    'RIDGE_REGULARIZED_FALLBACK': 'Ridge ML Regularizado (L2 Adaptativo)',
    'RIDGE_WEATHER_AWARE_ML': 'Ridge ML + Clima Exógeno (Open-Meteo)',
    'AUTOREGRESSIVE_RIDGE_ML': 'Ridge ML Autorregresivo (Lags + Ciclos)',
    'COLD_START_SEASONAL_NAIVE': 'Línea Base Estacional (Cold-Start)',
    'PRIOR_BIOCLIMATIC_BASELINE': 'Línea Base Bioclimática UCuenca',
    'HEURISTIC_PRIOR': 'Estimación Heurística (datos insuficientes)'
  };

  return (
    <div className="bg-white border border-border rounded-2xl shadow-xs overflow-hidden group hover:border-slate-300 transition-all">
      {/* Header */}
      <div className="p-4 border-b border-border bg-gradient-to-r from-indigo-50/80 to-purple-50/50 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
            <Brain size={20} />
          </div>
          <div>
            <h3 className="font-bold text-sm text-text flex items-center gap-1.5 flex-wrap">
              <span>Gemelo Predictivo SOTA</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 font-mono">
                {selectedSensor} › {selectedMetric}
              </span>
              {forecast?.cadence && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-700 font-mono">
                  Δt: {forecast.cadence}
                </span>
              )}
              {weatherActive && (
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 font-mono border border-sky-200">
                  🌤️ Open-Meteo Cuenca
                </span>
              )}
            </h3>
            <span className="text-[10px] text-text-muted font-mono block mt-0.5">
              Modelo: <b>{MODEL_LABELS[modelUsed] || modelUsed}</b>
              {forecast?.metrics?.rmse != null && (
                <span className="ml-1 text-emerald-700 font-semibold">
                  • RMSE: {forecast.metrics.rmse} • R²: {forecast.metrics.r2}
                </span>
              )}
              {' '}• Última lectura: <b className="text-slate-700">{historicalData?.current?.toFixed(1) ?? '--'} {unit}</b> ({histPoints.length} muestras)
            </span>
          </div>
        </div>


        <div className="flex items-center gap-2 flex-wrap">
          {/* Sensor Selector */}
          <select
            value={selectedSensor}
            onChange={e => {
              setSelectedSensor(e.target.value);
              const s = sensors.find(x => x.sensor_code === e.target.value);
              const m = s?.metrics?.find(mk => !mk.includes('status')) || s?.metrics?.[0] || 'value';
              setSelectedMetric(m);
            }}
            className="text-[11px] bg-white border border-border rounded-lg px-2 py-1 font-mono text-text cursor-pointer"
          >
            {sensors.map(s => (
              <option key={s.sensor_code} value={s.sensor_code}>
                {s.sensor_code}
              </option>
            ))}
          </select>

          {/* Metric Selector */}
          <select
            value={selectedMetric}
            onChange={e => setSelectedMetric(e.target.value)}
            className="text-[11px] bg-white border border-border rounded-lg px-2 py-1 font-mono text-text cursor-pointer"
          >
            {availableMetrics.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          {/* Horizon Selector */}
          <div className="flex bg-white rounded-lg p-0.5 border border-border text-[10px] font-mono">
            {[6, 12, 24].map(h => (
              <button
                key={h}
                onClick={() => setHorizonHours(h)}
                className={`px-2 py-0.5 rounded transition ${
                  horizonHours === h ? 'bg-indigo-600 text-white font-bold' : 'text-text-muted hover:text-text'
                }`}
              >
                +{h}h
              </button>
            ))}
          </div>

          <button onClick={() => loadAll(true)} title="Reentrenar modelo y recalcular predicción" className="p-1.5 text-text-muted hover:text-indigo-600 transition">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={onEdit} title="Editar widget" className="text-text-muted hover:text-indigo-600 p-1">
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
          <RefreshCw size={20} className="animate-spin text-indigo-400" />
          Entrenando modelo Ridge ML sobre datos históricos...
        </div>
      ) : (
        <>
          {/* KPI Row: Current | Predicted Peak | Anomalies | Model */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-surface border-b border-border/60 text-center font-mono">
            <div className="bg-white p-2 rounded-lg border border-border">
              <span className="text-[9px] text-text-muted uppercase block">Valor Actual ({selectedMetric})</span>
              <span className="text-sm font-bold text-uc-blue tabular-nums">
                {historicalData?.current?.toFixed(1) ?? '--'}
              </span>
              <span className="text-[9px] text-text-muted ml-0.5">{unit}</span>
            </div>
            <div className="bg-white p-2 rounded-lg border border-border">
              <span className="text-[9px] text-text-muted uppercase block">Pico Proyectado</span>
              <span className="text-sm font-bold text-purple-600 tabular-nums">
                {peakVal?.toFixed(1) ?? '--'}
              </span>
              <span className="text-[9px] text-text-muted ml-0.5">{unit}</span>
              {peakTime && (
                <span className="text-[9px] text-text-muted block">
                  {peakTime.substring(11, 16)} UTC
                </span>
              )}
            </div>
            <div className="bg-white p-2 rounded-lg border border-border">
              <span className="text-[9px] text-text-muted uppercase block">Anomalías Detectadas</span>
              <span className={`text-sm font-bold tabular-nums ${anomalies.length > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {anomalies.length}
              </span>
              <span className="text-[9px] text-text-muted block">
                {anomalies.length === 0 ? 'Saludable (0 alertas)' : anomalies.map(a => a.type).join(', ')}
              </span>
            </div>
            <div className="bg-white p-2 rounded-lg border border-border">
              <span className="text-[9px] text-text-muted uppercase block">Inferencia ML</span>
              <span className={`text-[10px] font-bold ${modelUsed.includes('XGBOOST') || modelUsed.includes('RIDGE') ? 'text-indigo-600' : 'text-amber-600'}`}>
                {modelUsed.includes('XGBOOST') ? '🌲 XGBoost SOTA' : modelUsed.includes('RIDGE') ? '🧠 RidgeCV L2' : '📐 Cold-Start'}
              </span>
              <span className="text-[9px] text-text-muted block">
                Horizonte +{horizonHours}h {forecast?.domain_type ? `• ${forecast.domain_type}` : ''}
              </span>
            </div>
          </div>

          {/* SVG Chart: Dual Curve con Scrubbing Interactivo */}
          <div className="p-4 relative" style={{ minHeight: '260px' }}>
            {/* Tooltip flotante interactivo de inspección al pasar el mouse */}
            {hoveredPoint && (
              <div className="absolute top-2 right-4 bg-slate-900/95 text-white px-3.5 py-2 rounded-xl text-xs shadow-xl border border-slate-700 pointer-events-none z-20 flex items-center gap-3 font-mono animate-fadeIn">
                <div className="flex items-center gap-1.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${hoveredPoint.isForecast ? 'bg-indigo-400 animate-pulse' : 'bg-sky-400'}`} />
                  <span className="font-semibold text-[11px] text-slate-200">
                    {hoveredPoint.isForecast ? 'Predicción ML' : 'Lectura Observada'}
                  </span>
                </div>
                <div className="text-slate-300 text-[11px] border-l border-slate-700 pl-2">
                  🕒 {hoveredPoint.timestamp ? (hoveredPoint.timestamp.includes('T') ? hoveredPoint.timestamp.replace('T', ' ').substring(0, 19) : hoveredPoint.timestamp.substring(0, 19)) : '--'}
                </div>
                <div className="font-bold text-amber-300 text-sm border-l border-slate-700 pl-2">
                  {hoveredPoint.value.toFixed(2)} {unit}
                </div>
                {hoveredPoint.isForecast && hoveredPoint.ci_lower !== undefined && (
                  <div className="text-indigo-200 text-[10px] bg-indigo-950/80 px-2 py-0.5 rounded border border-indigo-800">
                    IC 95%: [{hoveredPoint.ci_lower.toFixed(1)} – {hoveredPoint.ci_upper.toFixed(1)} {unit}]
                  </div>
                )}
              </div>
            )}

            {(histVals.length > 1 || fcVals.length > 0) ? (
              <svg 
                className="w-full overflow-visible cursor-crosshair" 
                viewBox={`0 0 ${W} ${H}`} 
                preserveAspectRatio="xMidYMid meet"
                onMouseMove={handleSvgMouseMove}
                onMouseLeave={() => setHoveredPoint(null)}
              >
                <defs>
                  <linearGradient id={`fc-grad-${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#818cf8" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#818cf8" stopOpacity="0.03" />
                  </linearGradient>
                  <linearGradient id={`hist-grad-${widget.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0284c7" stopOpacity="0.2" />
                    <stop offset="100%" stopColor="#0284c7" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Y-axis grid lines and labels */}
                {yTicks.map((t, i) => (
                  <g key={i}>
                    <line x1={PAD_X} y1={t.y} x2={W - PAD_X} y2={t.y} stroke="#e2e8f0" strokeDasharray="3 3" />
                    <text x={PAD_X - 5} y={t.y + 3} textAnchor="end" fontSize="9" fill="#94a3b8" fontFamily="monospace">
                      {t.val}
                    </text>
                  </g>
                ))}

                {/* Marcas de tiempo en el eje X para la serie histórica */}
                {histTimeTicks.map((ht, idx) => (
                  <g key={`ht-${idx}`}>
                    <line x1={ht.x} y1={H - PAD_Y} x2={ht.x} y2={H - PAD_Y + 4} stroke="#94a3b8" />
                    <text x={ht.x} y={H - PAD_Y + 14} textAnchor="middle" fontSize="8" fill="#94a3b8" fontFamily="monospace">
                      {ht.label}
                    </text>
                  </g>
                ))}

                {/* Divider line: Historical | Forecast */}
                <line x1={dividerX} y1={PAD_Y - 5} x2={dividerX} y2={H - PAD_Y + 5} stroke="#6366f1" strokeDasharray="4 3" strokeOpacity="0.6" strokeWidth="1.5" />
                <text x={dividerX - 6} y={PAD_Y - 8} textAnchor="end" fontSize="8" fill="#6366f1" fontWeight="700">
                  AHORA
                </text>
                <text x={dividerX + 6} y={PAD_Y - 8} textAnchor="start" fontSize="8" fill="#818cf8" fontWeight="700">
                  PREDICCIÓN ML (+{horizonHours}h) →
                </text>

                {/* Confidence Band Polygon */}
                {ciBandPath && (
                  <path d={ciBandPath} fill={`url(#fc-grad-${widget.id})`} />
                )}

                {/* Historical Area */}
                {histPath && lastHistCoord && (
                  <path
                    d={`${histPath} L ${lastHistCoord.x.toFixed(1)},${H - PAD_Y} L ${PAD_X},${H - PAD_Y} Z`}
                    fill={`url(#hist-grad-${widget.id})`}
                  />
                )}

                {/* Historical Line (solid blue) */}
                {histPath && (
                  <path d={histPath} fill="none" stroke="#0284c7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                )}

                {/* Forecast Line (dashed purple) */}
                {fcPath && (
                  <path d={fcPath} fill="none" stroke="#6366f1" strokeWidth="2.5" strokeDasharray="6 4" strokeLinecap="round" strokeLinejoin="round" />
                )}

                {/* CI boundary lines (thin dashed) */}
                {fcPoints.length > 0 && lastHistCoord && (
                  <>
                    <path
                      d={`M ${lastHistCoord.x.toFixed(1)},${lastHistCoord.y.toFixed(1)} ${fcPoints.map((p, i) => {
                        const { x, y } = getFcCoord(p.ci_upper, i);
                        return `L ${x.toFixed(1)},${y.toFixed(1)}`;
                      }).join(' ')}`}
                      fill="none" stroke="#a5b4fc" strokeWidth="1" strokeDasharray="3 3" opacity="0.6"
                    />
                    <path
                      d={`M ${lastHistCoord.x.toFixed(1)},${lastHistCoord.y.toFixed(1)} ${fcPoints.map((p, i) => {
                        const { x, y } = getFcCoord(p.ci_lower, i);
                        return `L ${x.toFixed(1)},${y.toFixed(1)}`;
                      }).join(' ')}`}
                      fill="none" stroke="#a5b4fc" strokeWidth="1" strokeDasharray="3 3" opacity="0.6"
                    />
                  </>
                )}

                {/* Forecast data point circles con horas */}
                {fcPoints.map((p, i) => {
                  const { x, y } = getFcCoord(p.predicted, i);
                  return (
                    <g key={i}>
                      <circle cx={x} cy={y} r="3.5" fill="#6366f1" stroke="white" strokeWidth="1.5" />
                      <text x={x} y={y - 8} textAnchor="middle" fontSize="8" fill="#6366f1" fontWeight="600" fontFamily="monospace">
                        {p.predicted.toFixed(1)}
                      </text>
                      <text x={x} y={H - PAD_Y + 14} textAnchor="middle" fontSize="7" fill="#94a3b8" fontFamily="monospace">
                        {(p.timestamp || '').substring(11, 16)}
                      </text>
                    </g>
                  );
                })}

                {/* Línea de cursor interactiva al pasar el mouse */}
                {hoveredPoint && (
                  <g>
                    <line
                      x1={hoveredPoint.x}
                      y1={PAD_Y}
                      x2={hoveredPoint.x}
                      y2={H - PAD_Y}
                      stroke={hoveredPoint.isForecast ? "#818cf8" : "#38bdf8"}
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={hoveredPoint.x}
                      cy={hoveredPoint.y}
                      r="6"
                      fill={hoveredPoint.isForecast ? "#6366f1" : "#0284c7"}
                      stroke="white"
                      strokeWidth="2"
                    />
                  </g>
                )}

                {/* Unit label */}
                <text x={3} y={PAD_Y - 5} fontSize="9" fill="#64748b" fontFamily="monospace" fontWeight="600">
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
                <span className="w-5 h-0.5 bg-sky-600 rounded inline-block" /> Observado (Histórico)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-5 h-0.5 bg-indigo-500 rounded inline-block" style={{ borderBottom: '2px dashed #6366f1' }} /> Predicción ML ({modelUsed.includes('XGBOOST') ? 'XGBoost' : modelUsed.includes('RIDGE') ? 'RidgeCV' : 'Baseline'})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-3 bg-indigo-100 rounded inline-block border border-indigo-200" /> Conformal IC 95%
              </span>
            </div>
            {forecast?.evaluation_summary?.evaluated_count > 0 && (
              <span className="font-mono text-[10px] text-emerald-700 font-semibold">
                Auditoría Real ({forecast.evaluation_summary.evaluated_count} pts): MAE {forecast.evaluation_summary.live_mae}
              </span>
            )}
          </div>

          {forecast?.feature_importances && Object.keys(forecast.feature_importances).length > 0 && (
            <div className="px-4 pb-2 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
              <span className="text-text-muted font-semibold mr-1">Top Features:</span>
              {Object.entries(forecast.feature_importances).slice(0, 3).map(([k, v]) => (
                <span key={k} className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {k}: <b>{(v * 100).toFixed(0)}%</b>
                </span>
              ))}
            </div>
          )}

          {/* Forecast Points Table */}
          {fcPoints.length > 0 && (
            <div className="px-4 pb-3">
              <div className="bg-surface-alt rounded-xl border border-border overflow-hidden">
                <table className="w-full text-[11px] text-left">
                  <thead>
                    <tr className="border-b border-border bg-indigo-50/50 text-text-secondary font-semibold">
                      <th className="py-1.5 px-3">Hora (UTC)</th>
                      <th className="py-1.5 px-3 text-right">Predicho</th>
                      <th className="py-1.5 px-3 text-right">IC Inferior</th>
                      <th className="py-1.5 px-3 text-right">IC Superior</th>
                      <th className="py-1.5 px-3 text-right">Rango ±</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-mono">
                    {fcPoints.map((p, i) => (
                      <tr key={i} className="hover:bg-white">
                        <td className="py-1.5 px-3 text-text">{(p.timestamp || '').substring(11, 16)}</td>
                        <td className="py-1.5 px-3 text-right font-bold text-indigo-600">{p.predicted.toFixed(2)} {unit}</td>
                        <td className="py-1.5 px-3 text-right text-text-muted">{p.ci_lower.toFixed(2)}</td>
                        <td className="py-1.5 px-3 text-right text-text-muted">{p.ci_upper.toFixed(2)}</td>
                        <td className="py-1.5 px-3 text-right text-text-muted">± {((p.ci_upper - p.ci_lower) / 2).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Prescriptive Actions */}
          {suggestedActions.length > 0 && (
            <div className="px-4 pb-3 space-y-2">
              <h4 className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">
                <Target size={13} /> Acciones Prescriptivas de la IA ({suggestedActions.length})
              </h4>
              {suggestedActions.map((a, i) => (
                <div key={i} className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle size={12} className="text-amber-600" />
                    {a.rule_name} — <span className="font-mono text-[10px]">{a.severity}</span>
                  </div>
                  <div className="text-[10px]">{a.trigger_condition}</div>
                  <div className="text-[10px] font-semibold text-amber-800">
                    ➜ {a.recommended_action}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Anomaly Diagnostics */}
          {anomalies.length > 0 && (
            <div className="px-4 pb-3 space-y-2">
              <h4 className="text-[11px] font-bold text-rose-700 flex items-center gap-1.5">
                <Shield size={13} /> Diagnóstico Preventivo ({anomalies.length} anomalías)
              </h4>
              {anomalies.map((a, i) => (
                <div key={i} className={`p-2.5 rounded-xl text-[11px] border space-y-0.5 ${
                  a.severity === 'CRÍTICO' 
                    ? 'bg-rose-50 border-rose-200 text-rose-900' 
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}>
                  <div className="font-bold font-mono">{a.type} — {a.severity}</div>
                  <div className="text-[10px]">{a.description}</div>
                </div>
              ))}
            </div>
          )}

          {/* Empty prescriptive/anomaly state */}
          {suggestedActions.length === 0 && anomalies.length === 0 && (
            <div className="px-4 pb-3">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                <div>
                  <span className="font-bold">Estado saludable.</span> La proyección ML de {selectedMetric} para las próximas {horizonHours}h no excede ningún umbral configurado y no se detectan anomalías estadísticas (Z-Score, Deriva, CBM).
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
                if (s?.metrics?.[0]) setMetricKey(s.metrics[0]);
                if (s?.unit) setUnit(s.unit);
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
            <label className="font-bold text-text block mb-1">Clave de Métrica (JSON Path):</label>
            <input
              type="text"
              value={metricKey}
              onChange={e => setMetricKey(e.target.value)}
              className="w-full p-2 bg-surface-alt border border-border rounded-xl font-mono"
              required
            />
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
            <label className="font-bold text-text block mb-1">Unidad (°C, %, kW, etc.):</label>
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
              className="px-4 py-1.5 bg-uc-blue text-white rounded-xl font-bold shadow-xs hover:bg-uc-blue-dark flex items-center gap-1.5"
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
