import React, { useState, useEffect, useMemo } from 'react';
import { 
  Zap, Plus, Trash2, Edit3, Check, X, AlertTriangle, 
  Bell, Sliders, ToggleLeft, ToggleRight, Clock, 
  ShieldAlert, RefreshCw, Power, ArrowRight, Lightbulb, Play,
  Sparkles, CheckCircle2, ChevronRight, Info, Eye, Layers, Search, Filter, AlertCircle, Send
} from 'lucide-react';
import { 
  fetchRules, createRule, updateRule, toggleRule, deleteRule, fetchSensors,
  ingestUniversalTelemetry, sendDeviceCommand 
} from '../../services/api';
import { normalizeCommands } from '../../utils/commandHelper';

// Catálogo amigable de variables conocidas para usuarios finales
const VARIABLE_CATALOG = {
  temperature: { label: 'Temperatura', unit: '°C', icon: '🌡️', defaultThreshold: 25.0, op: '>' },
  humidity: { label: 'Humedad Relativa', unit: '%', icon: '💧', defaultThreshold: 70.0, op: '>' },
  occupancy: { label: 'Conteo de Ocupación', unit: 'personas', icon: '👥', defaultThreshold: 0, op: '==' },
  co2: { label: 'Calidad de Aire (CO2)', unit: 'ppm', icon: '💨', defaultThreshold: 800, op: '>' },
  lux: { label: 'Nivel de Iluminación', unit: 'lux', icon: '💡', defaultThreshold: 300, op: '<' },
  power: { label: 'Potencia Activa', unit: 'kW', icon: '⚡', defaultThreshold: 5.0, op: '>' },
  power_kw: { label: 'Potencia Activa', unit: 'kW', icon: '⚡', defaultThreshold: 5.0, op: '>' },
  voltage: { label: 'Voltaje de Red', unit: 'V', icon: '🔌', defaultThreshold: 220.0, op: '>' },
  current: { label: 'Corriente', unit: 'A', icon: '⚡', defaultThreshold: 15.0, op: '>' },
  value: { label: 'Valor Principal', unit: '', icon: '📊', defaultThreshold: 10.0, op: '>' }
};

// Acciones Genéricas de Control para Edificaciones (Agnósticas a la variable)
const GENERIC_BUILDING_ACTIONS = [
  { id: 'generic_on', group: 'Control Bivalente (ON / OFF)', label: '🟢 Activar / Encender Actuador (true)', method: 'setState', param: true },
  { id: 'generic_off', group: 'Control Bivalente (ON / OFF)', label: '🔴 Desactivar / Apagar Actuador (false)', method: 'setState', param: false },
  { id: 'generic_toggle', group: 'Control Bivalente (ON / OFF)', label: '🔄 Conmutar Estado (Toggle)', method: 'toggleState', param: true },
  { id: 'generic_open', group: 'Compuertas y Válvulas', label: '🪟 Abrir al 100% (Compuerta / Válvula / Ventana)', method: 'setOpen', param: 100 },
  { id: 'generic_close', group: 'Compuertas y Válvulas', label: '🪟 Cerrar al 0% (Compuerta / Válvula / Ventana)', method: 'setOpen', param: 0 },
  { id: 'generic_power_max', group: 'Potencia y Consigna', label: '⚡ Nivel Máximo (100% / Potencia Plena)', method: 'setLevel', param: 100 },
  { id: 'generic_power_eco', group: 'Potencia y Consigna', label: '🍃 Modo Eco / Reducción (50%)', method: 'setLevel', param: 50 }
];

const ALL_KNOWN_ACTIONS = [...GENERIC_BUILDING_ACTIONS];

export default function RulesView() {
  const [rules, setRules] = useState([]);
  const [sensors, setSensors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState(null);

  // Filtros y Búsqueda
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('ALL'); // 'ALL', 'PREDICTED_HORIZON', 'REALTIME_THRESHOLD'
  const [filterSeverity, setFilterSeverity] = useState('ALL'); // 'ALL', 'CRÍTICO', 'AVISO', 'INFO'
  const [filterStatus, setFilterStatus] = useState('ALL'); // 'ALL', 'ENABLED', 'DISABLED'

  // Modal de Simulación y Prueba de Regla
  const [testingRule, setTestingRule] = useState(null);
  const [simulatedValue, setSimulatedValue] = useState(26.0);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simulationResult, setSimulationResult] = useState(null);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    enabled: true,
    trigger_sensor_code: '',
    metric_key: 'temperature',
    operator: '>',
    threshold_value: 25.0,
    evaluation_mode: 'PREDICTED_HORIZON', // 'REALTIME_THRESHOLD' o 'PREDICTED_HORIZON'
    forecast_horizon_hours: 0.25, // 15 minutos por defecto
    action_type: 'ALERT_AND_COMMAND', // 'ALERT_ONLY', 'SEND_COMMAND', 'ALERT_AND_COMMAND'
    alert_severity: 'AVISO', // 'INFO', 'AVISO', 'CRÍTICO'
    alert_message: '',
    target_device_id: '',
    selected_action_id: 'servo_open',
    command_method: 'setServo',
    command_params: 90,
    cooldown_seconds: 15,
    custom_metric_mode: false,
    custom_metric_name: ''
  });

  useEffect(() => {
    loadData();
  }, []);

  const showToast = (msg, type = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3500);
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [rulesData, sensorsData] = await Promise.all([
        fetchRules().catch(() => []),
        fetchSensors().catch(() => [])
      ]);
      setRules(rulesData || []);
      setSensors(sensorsData || []);
      
      if (sensorsData && sensorsData.length > 0) {
        const first = sensorsData[0];
        const actuatorSensors = sensorsData.filter(s => s.is_actuator || (s.sensor_code && s.sensor_code.includes('AULA')));
        const defaultTarget = actuatorSensors.length > 0 ? actuatorSensors[0].sensor_code : first.sensor_code;
        
        setFormData(prev => ({
          ...prev,
          trigger_sensor_code: prev.trigger_sensor_code || first.sensor_code,
          target_device_id: prev.target_device_id || defaultTarget
        }));
      }
    } catch (e) {
      console.error('Error cargando reglas y sensores:', e);
      showToast('Error cargando reglas de automatización', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Obtener lista de variables para el sensor seleccionado
  const getVariablesForSensor = (sensorCode) => {
    const s = sensors.find(item => item.sensor_code === sensorCode);
    const vars = [];
    const added = new Set();

    if (s && Array.isArray(s.selected_keys) && s.selected_keys.length > 0) {
      s.selected_keys.forEach(k => {
        // Ignorar variables de estado si queremos métricas continuas o incluirlas
        const cat = VARIABLE_CATALOG[k] || { label: k.replace(/_/g, ' '), unit: '', icon: '📊' };
        vars.push({ key: k, label: cat.label, unit: cat.unit, icon: cat.icon });
        added.add(k);
      });
    }

    // Asegurar métricas comunes si no estaban explícitas
    ['temperature', 'humidity', 'occupancy', 'co2', 'lux'].forEach(k => {
      if (!added.has(k)) {
        const cat = VARIABLE_CATALOG[k];
        vars.push({ key: k, label: cat.label, unit: cat.unit, icon: cat.icon });
      }
    });

    return vars;
  };

  // Encontrar el ID de acción a partir de method y params
  const findActionId = (method, params) => {
    const found = ALL_KNOWN_ACTIONS.find(a => 
      a.method === method && String(a.param) === String(params)
    );
    return found ? found.id : 'custom';
  };

  // Construye la lista de acciones disponibles dinámicamente según el actuador seleccionado
  const getActionsForTarget = (targetSensorCode) => {
    const s = sensors.find(item => item.sensor_code === targetSensorCode);
    const groups = [];

    // 1. Acciones Genéricas de Edificación (Siempre aplicables a cualquier actuador)
    groups.push({
      group: 'Acciones Genéricas de Edificación',
      actions: GENERIC_BUILDING_ACTIONS
    });

    // 2. Si el actuador tiene comandos específicos declarados en la base de datos
    if (s && Array.isArray(s.supported_commands) && s.supported_commands.length > 0) {
      const specific = [];
      const normalized = normalizeCommands(s.supported_commands);
      normalized.forEach(cmd => {
        if (cmd.type === 'trigger') {
          const isAlarm = cmd.method.toLowerCase().includes('alarm');
          specific.push({
            id: `dev_${cmd.method}_trigger`,
            label: isAlarm ? `🚨 Silenciar / Reset ${cmd.name}` : `⚡ Disparar ${cmd.name} (${JSON.stringify(cmd.trigger_value)})`,
            method: cmd.method,
            param: cmd.trigger_value
          });
        } else if (cmd.type === 'range') {
          specific.push({
            id: `dev_${cmd.method}_max`,
            label: `🪟 Ajustar ${cmd.name} al Máximo (${cmd.max}${cmd.unit || ''})`,
            method: cmd.method,
            param: cmd.max
          });
          specific.push({
            id: `dev_${cmd.method}_min`,
            label: `🪟 Ajustar ${cmd.name} al Mínimo (${cmd.min}${cmd.unit || ''})`,
            method: cmd.method,
            param: cmd.min
          });
        } else if (cmd.type === 'enum') {
          (cmd.options || []).forEach(opt => {
            specific.push({
              id: `dev_${cmd.method}_${opt}`,
              label: `⚙️ Poner ${cmd.name} en ${opt}`,
              method: cmd.method,
              param: opt
            });
          });
        } else {
          // boolean
          specific.push({
            id: `dev_${cmd.method}_on`,
            label: `⚡ Activar / Encender ${cmd.name} (${JSON.stringify(cmd.on_value)})`,
            method: cmd.method,
            param: cmd.on_value
          });
          specific.push({
            id: `dev_${cmd.method}_off`,
            label: `⚡ Desactivar / Apagar ${cmd.name} (${JSON.stringify(cmd.off_value)})`,
            method: cmd.method,
            param: cmd.off_value
          });
        }
      });

      if (specific.length > 0) {
        groups.push({
          group: `Comandos Declarados en ${s.sensor_code}`,
          actions: specific
        });
      }
    }

    // 3. Modo Manual Libre
    groups.push({
      group: 'Configuración Manual',
      actions: [
        { id: 'custom', label: '⚙️ Comando Técnico Manual (Método y Parámetro libre)...', method: 'custom', param: null }
      ]
    });

    return groups;
  };

  // Auto-componer mensaje en lenguaje humano
  const generateSuggestedMessage = (data) => {
    const varInfo = VARIABLE_CATALOG[data.metric_key] || { label: data.metric_key, unit: '' };
    const sensorLabel = data.trigger_sensor_code || 'Dispositivo';
    const isPred = data.evaluation_mode === 'PREDICTED_HORIZON';
    const horizonMin = Math.round((data.forecast_horizon_hours || 0.25) * 60);

    if (isPred) {
      return `Aviso Preventivo: Se proyecta que ${varInfo.label} superará ${data.threshold_value} ${varInfo.unit} en ${horizonMin} min en ${sensorLabel}.`;
    } else {
      return `Alerta: ${varInfo.label} superó ${data.threshold_value} ${varInfo.unit} en ${sensorLabel}.`;
    }
  };

  const openCreateModal = () => {
    setEditingRule(null);
    const firstCode = sensors[0]?.sensor_code || 'DHT11-AULA';
    const actuatorSensors = sensors.filter(s => s.is_actuator || (s.sensor_code && s.sensor_code.includes('AULA')));
    const defaultTarget = actuatorSensors.length > 0 ? actuatorSensors[0].sensor_code : firstCode;

    const initial = {
      name: 'Anticipación Térmica en Aula',
      enabled: true,
      trigger_sensor_code: firstCode,
      metric_key: 'temperature',
      operator: '>',
      threshold_value: 25.0,
      evaluation_mode: 'PREDICTED_HORIZON',
      forecast_horizon_hours: 0.25,
      action_type: 'ALERT_AND_COMMAND',
      alert_severity: 'AVISO',
      alert_message: '',
      target_device_id: defaultTarget,
      selected_action_id: 'servo_open',
      command_method: 'setServo',
      command_params: 90,
      cooldown_seconds: 15,
      custom_metric_mode: false,
      custom_metric_name: ''
    };
    initial.alert_message = generateSuggestedMessage(initial);
    setFormData(initial);
    setShowModal(true);
  };

  const openEditModal = (rule) => {
    setEditingRule(rule);
    const actId = findActionId(rule.command_method, rule.command_params);
    const isCustomMetric = !VARIABLE_CATALOG[rule.metric_key];

    setFormData({
      name: rule.name,
      enabled: rule.enabled,
      trigger_sensor_code: rule.trigger_sensor_code,
      metric_key: rule.metric_key || 'temperature',
      operator: rule.operator || '>',
      threshold_value: rule.threshold_value,
      evaluation_mode: rule.evaluation_mode || 'REALTIME_THRESHOLD',
      forecast_horizon_hours: rule.forecast_horizon_hours || 0.25,
      action_type: rule.action_type || 'ALERT_AND_COMMAND',
      alert_severity: rule.alert_severity || 'AVISO',
      alert_message: rule.alert_message || '',
      target_device_id: rule.target_device_id || rule.trigger_sensor_code,
      selected_action_id: actId,
      command_method: rule.command_method || 'setServo',
      command_params: rule.command_params !== undefined ? rule.command_params : 90,
      cooldown_seconds: rule.cooldown_seconds || 15,
      custom_metric_mode: isCustomMetric,
      custom_metric_name: isCustomMetric ? rule.metric_key : ''
    });
    setShowModal(true);
  };

  const handleActionSelect = (actionId) => {
    const groups = getActionsForTarget(formData.target_device_id);
    let found = null;
    for (const g of groups) {
      const match = g.actions.find(a => a.id === actionId);
      if (match) { found = match; break; }
    }

    if (found && found.id !== 'custom') {
      setFormData(prev => ({
        ...prev,
        selected_action_id: actionId,
        command_method: found.method,
        command_params: found.param
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        selected_action_id: 'custom'
      }));
    }
  };

  const handleMetricSelect = (metricKey) => {
    if (metricKey === '__CUSTOM__') {
      setFormData(prev => ({
        ...prev,
        custom_metric_mode: true
      }));
    } else {
      const cat = VARIABLE_CATALOG[metricKey];
      const updated = {
        ...formData,
        metric_key: metricKey,
        custom_metric_mode: false,
        operator: cat?.op || formData.operator,
        threshold_value: cat?.defaultThreshold !== undefined ? cat.defaultThreshold : formData.threshold_value
      };
      updated.alert_message = generateSuggestedMessage(updated);
      setFormData(updated);
    }
  };

  const handleToggle = async (rule) => {
    try {
      const updated = await toggleRule(rule.id);
      setRules(prev => prev.map(r => r.id === rule.id ? { ...r, enabled: updated.enabled } : r));
      showToast(`Regla "${rule.name}" ${updated.enabled ? 'activada' : 'en pausa'}`);
    } catch (e) {
      showToast('Error cambiando estado de la regla', 'error');
    }
  };

  const handleDelete = async (rule) => {
    if (!confirm(`¿Eliminar permanentemente la regla "${rule.name}"?`)) return;
    try {
      await deleteRule(rule.id);
      setRules(prev => prev.filter(r => r.id !== rule.id));
      showToast('Regla eliminada exitosamente');
    } catch (e) {
      showToast('Error eliminando la regla', 'error');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      alert('Ingresa un nombre descriptivo para la regla.');
      return;
    }

    const finalMetricKey = formData.custom_metric_mode 
      ? formData.custom_metric_name.trim() 
      : formData.metric_key;

    if (!finalMetricKey) {
      alert('Selecciona o ingresa la variable a monitorear.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: formData.name,
        enabled: formData.enabled,
        trigger_sensor_code: formData.trigger_sensor_code,
        metric_key: finalMetricKey,
        operator: formData.operator,
        threshold_value: parseFloat(formData.threshold_value) || 0.0,
        evaluation_mode: formData.evaluation_mode,
        forecast_horizon_hours: parseFloat(formData.forecast_horizon_hours) || 0.25,
        action_type: formData.action_type,
        alert_severity: formData.alert_severity,
        alert_message: formData.alert_message || generateSuggestedMessage(formData),
        target_device_id: formData.target_device_id,
        command_method: formData.command_method,
        command_params: formData.command_params,
        cooldown_seconds: parseInt(formData.cooldown_seconds, 10) || 15
      };

      if (editingRule) {
        const updated = await updateRule(editingRule.id, payload);
        setRules(prev => prev.map(r => r.id === editingRule.id ? updated : r));
        showToast('Regla actualizada correctamente');
      } else {
        const created = await createRule(payload);
        setRules(prev => [created, ...prev]);
        showToast('Regla creada y activa en tiempo real');
      }
      setShowModal(false);
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Error guardando la regla', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Plantillas Rápidas con 1 Clic
  const applyPreset = (presetKey) => {
    const firstCode = sensors[0]?.sensor_code || 'DHT11-AULA';
    const actuatorSensors = sensors.filter(s => s.is_actuator || (s.sensor_code && s.sensor_code.includes('AULA')));
    const defaultTarget = actuatorSensors.length > 0 ? actuatorSensors[0].sensor_code : firstCode;

    let p = {};
    if (presetKey === 'anticipacion_termica') {
      p = {
        name: 'Anticipación Térmica (Abrir Ventilación a 25 °C)',
        trigger_sensor_code: firstCode,
        metric_key: 'temperature',
        operator: '>',
        threshold_value: 25.0,
        evaluation_mode: 'PREDICTED_HORIZON',
        forecast_horizon_hours: 0.25,
        action_type: 'ALERT_AND_COMMAND',
        alert_severity: 'AVISO',
        target_device_id: defaultTarget,
        selected_action_id: 'servo_open',
        command_method: 'setServo',
        command_params: 90,
        cooldown_seconds: 15
      };
    } else if (presetKey === 'apagado_vacio') {
      p = {
        name: 'Ahorro Energético (Apagar Luces si Aula Vacía)',
        trigger_sensor_code: firstCode,
        metric_key: 'occupancy',
        operator: '==',
        threshold_value: 0,
        evaluation_mode: 'REALTIME_THRESHOLD',
        forecast_horizon_hours: 0.25,
        action_type: 'ALERT_AND_COMMAND',
        alert_severity: 'INFO',
        target_device_id: defaultTarget,
        selected_action_id: 'l1_off',
        command_method: 'setLight1',
        command_params: false,
        cooldown_seconds: 30
      };
    } else if (presetKey === 'co2_renovacion') {
      p = {
        name: 'Renovación de Aire por CO2 > 800 ppm',
        trigger_sensor_code: firstCode,
        metric_key: 'co2',
        operator: '>',
        threshold_value: 800,
        evaluation_mode: 'REALTIME_THRESHOLD',
        forecast_horizon_hours: 0.25,
        action_type: 'ALERT_AND_COMMAND',
        alert_severity: 'AVISO',
        target_device_id: defaultTarget,
        selected_action_id: 'servo_open',
        command_method: 'setServo',
        command_params: 90,
        cooldown_seconds: 30
      };
    } else if (presetKey === 'temp_critica') {
      p = {
        name: 'Alerta Crítica Térmica > 30 °C',
        trigger_sensor_code: firstCode,
        metric_key: 'temperature',
        operator: '>',
        threshold_value: 30.0,
        evaluation_mode: 'REALTIME_THRESHOLD',
        forecast_horizon_hours: 0.25,
        action_type: 'ALERT_AND_COMMAND',
        alert_severity: 'CRÍTICO',
        target_device_id: defaultTarget,
        selected_action_id: 'alarm_on',
        command_method: 'resetAlarm',
        command_params: true,
        cooldown_seconds: 30
      };
    }

    const merged = { ...formData, ...p, custom_metric_mode: false };
    merged.alert_message = generateSuggestedMessage(merged);
    setFormData(merged);
  };

  // Construir resumen en lenguaje natural humano
  const buildNaturalLanguageSummary = () => {
    const varInfo = VARIABLE_CATALOG[formData.metric_key] || { label: formData.metric_key, unit: '' };
    const devCode = formData.trigger_sensor_code || 'Dispositivo';
    const opText = {
      '>': 'supere',
      '<': 'sea menor a',
      '>=': 'alcance al menos',
      '<=': 'baje hasta',
      '==': 'sea exactamente igual a',
      '!=': 'sea diferente de'
    }[formData.operator] || 'sea';

    const isPred = formData.evaluation_mode === 'PREDICTED_HORIZON';
    const horizonMin = Math.round((formData.forecast_horizon_hours || 0.25) * 60);

    const conditionText = isPred 
      ? `proyecte con ${horizonMin} min de anticipación que su ${varInfo.label} ${opText} ${formData.threshold_value} ${varInfo.unit}`
      : `registre en vivo que su ${varInfo.label} ${opText} ${formData.threshold_value} ${varInfo.unit}`;

    const groups = getActionsForTarget(formData.target_device_id);
    let currentAct = null;
    for (const g of groups) {
      const match = g.actions.find(a => a.id === formData.selected_action_id);
      if (match) { currentAct = match; break; }
    }
    const actionText = currentAct ? currentAct.label : `${formData.command_method}(${JSON.stringify(formData.command_params)})`;

    let thenText = '';
    if (formData.action_type === 'ALERT_ONLY') {
      thenText = `emitir una Alerta BIM (${formData.alert_severity}) en el Gemelo 3D.`;
    } else if (formData.action_type === 'SEND_COMMAND') {
      thenText = `enviar la orden "${actionText}" a ${formData.target_device_id}.`;
    } else {
      thenText = `enviar la orden "${actionText}" a ${formData.target_device_id} Y emitir una Alerta BIM en el Gemelo 3D.`;
    }

    return `SI ${devCode} ${conditionText} ➔ ENTONCES ${thenText}`;
  };

  const activeSensorVars = getVariablesForSensor(formData.trigger_sensor_code);
  const selectedVarUnit = (VARIABLE_CATALOG[formData.metric_key] || {}).unit || '';

  // Modal de Simulación y Prueba de Disparo
  const openTestRuleModal = (rule) => {
    setTestingRule(rule);
    setSimulationResult(null);
    let triggerVal = rule.threshold_value;
    if (rule.operator === '>') triggerVal = rule.threshold_value + 1.5;
    else if (rule.operator === '<') triggerVal = rule.threshold_value - 1.5;
    else if (rule.operator === '>=') triggerVal = rule.threshold_value;
    else if (rule.operator === '<=') triggerVal = rule.threshold_value;
    else if (rule.operator === '==') triggerVal = rule.threshold_value;
    setSimulatedValue(Number(triggerVal.toFixed(1)));
  };

  const handleExecuteRuleSimulation = async () => {
    if (!testingRule) return;
    setIsSimulating(true);
    setSimulationResult(null);
    try {
      const metricObj = { [testingRule.metric_key]: Number(simulatedValue) };
      const res = await ingestUniversalTelemetry(testingRule.trigger_sensor_code, metricObj, {});
      
      let cmdMsg = '';
      if (testingRule.target_device_id && testingRule.command_method) {
        try {
          await sendDeviceCommand(testingRule.target_device_id, testingRule.command_method, testingRule.command_params);
          cmdMsg = `Orden de control "${testingRule.command_method}" telemandada a ${testingRule.target_device_id}.`;
        } catch(e) {
          cmdMsg = `Nota comando: ${e.message}`;
        }
      }

      setSimulationResult({
        success: true,
        message: `Simulación exitosa: Telemetría inyectada (${testingRule.metric_key} = ${simulatedValue}). Reglas evaluadas: ${res.evaluated_rules_count}. Alertas generadas: ${res.triggered_alerts?.length || 0}. ${cmdMsg}`,
        data: res
      });
      showToast(`Regla "${testingRule.name}" probada con éxito`);
      await loadData();
    } catch(e) {
      console.error(e);
      setSimulationResult({
        success: false,
        message: e.message || 'Error durante la simulación de la regla'
      });
    } finally {
      setIsSimulating(false);
    }
  };

  // Filtrado de Reglas
  const filteredRules = useMemo(() => {
    return rules.filter(rule => {
      const matchesSearch = !searchQuery.trim() ||
        (rule.name && rule.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (rule.trigger_sensor_code && rule.trigger_sensor_code.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (rule.metric_key && rule.metric_key.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (rule.target_device_id && rule.target_device_id.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesMode = filterMode === 'ALL' || rule.evaluation_mode === filterMode;
      const matchesSeverity = filterSeverity === 'ALL' || rule.alert_severity === filterSeverity;
      const matchesStatus = filterStatus === 'ALL' || 
        (filterStatus === 'ENABLED' && rule.enabled) ||
        (filterStatus === 'DISABLED' && !rule.enabled);

      return matchesSearch && matchesMode && matchesSeverity && matchesStatus;
    });
  }, [rules, searchQuery, filterMode, filterSeverity, filterStatus]);

  // KPIs
  const totalRules = rules.length;
  const activeRulesCount = rules.filter(r => r.enabled).length;
  const predictiveRulesCount = rules.filter(r => r.evaluation_mode === 'PREDICTED_HORIZON').length;
  const realtimeRulesCount = rules.filter(r => r.evaluation_mode !== 'PREDICTED_HORIZON').length;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xl border flex items-center gap-2 transition-all ${
          notification.type === 'error' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
        }`}>
          {notification.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{notification.msg}</span>
        </div>
      )}

      {/* Encabezado y Acciones */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="text-xl font-bold text-uc-blue flex items-center gap-2">
            <Zap size={22} className="text-amber-500 fill-amber-400" />
            Motor de Reglas y Automatizaciones IoT
          </h3>
          <p className="text-xs text-text-secondary mt-1 max-w-2xl">
            Supervisión continua en lenguaje humano: define condiciones (IF) para telemetría en tiempo real o predicciones ML a futuro, y acciona actuadores y alertas 3D (THEN).
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={loadData}
            title="Recargar reglas"
            className="p-2 border border-border bg-white text-text-secondary hover:text-text rounded-xl text-xs font-semibold hover:bg-surface-alt transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={openCreateModal}
            className="bg-uc-blue hover:bg-uc-blue/90 text-white px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition cursor-pointer"
          >
            <Plus size={16} />
            Nueva Regla Inteligente
          </button>
        </div>
      </div>

      {/* Tarjetas KPI de Automatización */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-uc-blue shrink-0">
            <Zap size={20} className="fill-uc-blue/20" />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Total Reglas</span>
            <div className="text-2xl font-bold text-text mt-0.5">{totalRules}</div>
            <span className="text-[10px] text-text-muted">Políticas registradas</span>
          </div>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Reglas Activas</span>
            <div className="text-2xl font-bold text-emerald-700 mt-0.5">{activeRulesCount}</div>
            <span className="text-[10px] text-emerald-600 font-medium">{totalRules > 0 ? Math.round((activeRulesCount / totalRules) * 100) : 0}% supervisando</span>
          </div>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 shrink-0">
            <Sparkles size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Predictivas (ML)</span>
            <div className="text-2xl font-bold text-purple-700 mt-0.5">{predictiveRulesCount}</div>
            <span className="text-[10px] text-text-muted">Anticipación por horizontes</span>
          </div>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
            <Clock size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Tiempo Real</span>
            <div className="text-2xl font-bold text-amber-700 mt-0.5">{realtimeRulesCount}</div>
            <span className="text-[10px] text-text-muted">Umbrales instantáneos</span>
          </div>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="bg-white border border-border rounded-xl p-3 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            placeholder="Buscar por nombre, sensor, métrica o actuador..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2 text-xs border border-border rounded-lg bg-surface focus:bg-white focus:outline-uc-blue transition"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text p-0.5 rounded cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={filterMode}
            onChange={e => setFilterMode(e.target.value)}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text font-medium cursor-pointer"
          >
            <option value="ALL">Modo: Todos</option>
            <option value="PREDICTED_HORIZON">Predictiva ML</option>
            <option value="REALTIME_THRESHOLD">Tiempo Real</option>
          </select>

          <select
            value={filterSeverity}
            onChange={e => setFilterSeverity(e.target.value)}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text font-medium cursor-pointer"
          >
            <option value="ALL">Severidad: Todas</option>
            <option value="CRÍTICO">Crítico</option>
            <option value="AVISO">Aviso</option>
            <option value="INFO">Informativo</option>
          </select>

          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text font-medium cursor-pointer"
          >
            <option value="ALL">Estado: Todas</option>
            <option value="ENABLED">Activas</option>
            <option value="DISABLED">Pausadas</option>
          </select>

          {(searchQuery || filterMode !== 'ALL' || filterSeverity !== 'ALL' || filterStatus !== 'ALL') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setFilterMode('ALL');
                setFilterSeverity('ALL');
                setFilterStatus('ALL');
              }}
              className="text-xs text-uc-blue hover:underline font-medium px-2 py-1 cursor-pointer"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Catálogo de Reglas Existentes */}
      <div className="bg-white border border-border rounded-xl shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-text-muted text-sm flex items-center justify-center gap-2">
            <RefreshCw size={18} className="animate-spin text-uc-blue" />
            Cargando motor de reglas...
          </div>
        ) : filteredRules.length === 0 ? (
          <div className="p-10 text-center text-text-muted space-y-3">
            <div className="w-12 h-12 bg-amber-50 border border-amber-200 rounded-full flex items-center justify-center mx-auto text-amber-600">
              <Zap size={24} />
            </div>
            <h4 className="font-bold text-text text-base">
              {rules.length === 0 ? 'No hay reglas ni automatizaciones configuradas' : 'No se encontraron reglas con los filtros aplicados'}
            </h4>
            <p className="text-xs max-w-md mx-auto">
              {rules.length === 0 
                ? 'Crea tu primera regla para que el Gemelo Digital actúe proactivamente (por ejemplo, encender ventilación antes de que el aula supere 25 °C).'
                : 'Intenta ajustar los términos de búsqueda o restablecer los filtros para ver las reglas existentes.'}
            </p>
            {rules.length === 0 ? (
              <button
                onClick={openCreateModal}
                className="mt-2 bg-uc-blue text-white px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus size={14} /> Crear Primera Regla
              </button>
            ) : (
              <button
                onClick={() => { setSearchQuery(''); setFilterMode('ALL'); setFilterSeverity('ALL'); setFilterStatus('ALL'); }}
                className="text-xs text-uc-blue hover:underline font-semibold cursor-pointer"
              >
                Restablecer Filtros
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {filteredRules.map(rule => {
              const varMeta = VARIABLE_CATALOG[rule.metric_key] || { label: rule.metric_key, unit: '', icon: '📊' };
              const isPred = rule.evaluation_mode === 'PREDICTED_HORIZON';
              const groups = getActionsForTarget(rule.target_device_id);
              let actName = null;
              for (const g of groups) {
                const match = g.actions.find(a => a.method === rule.command_method && String(a.param) === String(rule.command_params));
                if (match) { actName = match.label; break; }
              }
              if (!actName) actName = `${rule.command_method || 'Comando'}(${JSON.stringify(rule.command_params)})`;

              return (
                <div key={rule.id} className="p-4 hover:bg-surface-alt/40 transition flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-text">{rule.name}</span>
                      
                      {/* Badge Modo */}
                      {isPred ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                          <Sparkles size={11} /> Predictiva (+{Math.round((rule.forecast_horizon_hours || 0.25)*60)}m)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                          <Clock size={11} /> Tiempo Real
                        </span>
                      )}

                      {/* Badge Severidad */}
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        rule.alert_severity === 'CRÍTICO' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                        rule.alert_severity === 'AVISO' ? 'bg-amber-50 text-amber-800 border-amber-200' :
                        'bg-blue-50 text-blue-700 border-blue-200'
                      }`}>
                        {rule.alert_severity || 'AVISO'}
                      </span>
                    </div>

                    {/* Explicación de la condición en lenguaje humano */}
                    <div className="text-xs text-text-secondary flex items-center gap-2 flex-wrap font-sans">
                      <span className="bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200 font-mono text-[11px] text-slate-800 font-bold">
                        {rule.trigger_sensor_code}
                      </span>
                      <span>mide</span>
                      <span className="font-semibold text-slate-800 bg-amber-50/60 px-2 py-0.5 rounded-lg border border-amber-200/60">
                        {varMeta.icon} {varMeta.label} {rule.operator} {rule.threshold_value} {varMeta.unit}
                      </span>
                      <ArrowRight size={13} className="text-text-muted" />
                      <span className="text-uc-blue font-semibold bg-blue-50/60 px-2 py-0.5 rounded-lg border border-blue-200/60">
                        {rule.action_type === 'ALERT_ONLY' ? 'Emitir Alerta en Gemelo' : actName}
                      </span>
                    </div>

                    <div className="text-[11px] text-text-muted flex items-center gap-3">
                      <span>Último disparo: <b className="text-slate-700">{rule.last_triggered_at ? new Date(rule.last_triggered_at).toLocaleString() : 'Nunca'}</b></span>
                      <span>•</span>
                      <span>Anti-rebote: {rule.cooldown_seconds || 15}s</span>
                      {rule.target_device_id && (
                        <>
                          <span>•</span>
                          <span>Destino: <b className="text-slate-700">{rule.target_device_id}</b></span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Acciones de la fila */}
                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    {/* Botón Probar Disparo */}
                    <button
                      onClick={() => openTestRuleModal(rule)}
                      title="Simular disparo de la regla con telemetría de prueba"
                      className="px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Play size={13} className="fill-emerald-600" />
                      <span>Probar</span>
                    </button>

                    <button
                      onClick={() => handleToggle(rule)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition border cursor-pointer ${
                        rule.enabled 
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      {rule.enabled ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                      {rule.enabled ? 'Activa' : 'Pausada'}
                    </button>

                    <button
                      onClick={() => openEditModal(rule)}
                      className="p-1.5 text-text-muted hover:text-uc-blue hover:bg-surface rounded-xl border border-border transition cursor-pointer"
                      title="Editar parámetros"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      onClick={() => handleDelete(rule)}
                      className="p-1.5 text-text-muted hover:text-rose-600 hover:bg-rose-50 rounded-xl border border-border transition cursor-pointer"
                      title="Eliminar regla"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL: PROBAR DISPARO DE REGLA */}
      {testingRule && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-border overflow-hidden animate-fadeIn">
            <div className="px-6 py-4 bg-gradient-to-r from-amber-500 to-amber-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-white">
                  <Play size={18} className="fill-white" />
                </div>
                <div>
                  <h4 className="font-bold text-sm">Simular Disparo de Regla</h4>
                  <p className="text-[11px] text-amber-100">{testingRule.name}</p>
                </div>
              </div>
              <button 
                onClick={() => setTestingRule(null)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-amber-50/70 p-3.5 rounded-xl border border-amber-200 text-xs text-amber-900 leading-relaxed">
                <span className="font-bold block mb-1">Condición evaluada:</span>
                Sensor <b>{testingRule.trigger_sensor_code}</b> mide <b>{testingRule.metric_key} {testingRule.operator} {testingRule.threshold_value}</b>
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">
                  Valor Simulado a Inyectar ({testingRule.metric_key}):
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    step="0.1"
                    value={simulatedValue}
                    onChange={e => setSimulatedValue(e.target.value)}
                    className="border border-border rounded-xl px-3 py-2 text-sm font-mono font-bold bg-white text-slate-900 w-36 focus:outline-amber-500"
                  />
                  <span className="text-xs text-text-muted font-semibold">
                    {(VARIABLE_CATALOG[testingRule.metric_key] || {}).unit || ''}
                  </span>
                </div>
                <span className="text-[10px] text-text-muted mt-1 block">
                  El valor por defecto supera el umbral para forzar la activación de la regla y el envío de la orden.
                </span>
              </div>

              {simulationResult && (
                <div className={`p-3 rounded-xl text-xs border ${
                  simulationResult.success ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'bg-rose-50 text-rose-900 border-rose-200'
                }`}>
                  <div className="flex items-center gap-1.5 font-bold mb-1">
                    {simulationResult.success ? <CheckCircle2 size={14} className="text-emerald-600" /> : <AlertCircle size={14} className="text-rose-600" />}
                    <span>{simulationResult.success ? '¡Disparo Evaluado Exitosamente!' : 'Fallo en la Simulación'}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed">{simulationResult.message}</p>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setTestingRule(null)}
                  className="px-4 py-2 border border-border rounded-xl text-xs font-semibold text-text hover:bg-surface-alt transition cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={handleExecuteRuleSimulation}
                  disabled={isSimulating}
                  className="bg-amber-500 hover:bg-amber-600 text-white px-5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  <Send size={14} />
                  <span>{isSimulating ? 'Simulando...' : 'Ejecutar Disparo de Prueba'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CREAR / EDITAR REGLA (INTUITIVO Y AMIGABLE) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full border border-border overflow-hidden my-6 animate-fadeIn">
            
            {/* Header del Modal */}
            <div className="px-6 py-4 border-b border-border bg-gradient-to-r from-uc-blue to-blue-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-amber-300">
                  <Zap size={18} />
                </div>
                <div>
                  <h4 className="font-bold text-sm">
                    {editingRule ? 'Editar Regla de Automatización' : 'Nueva Regla Inteligente (Fácil de Usar)'}
                  </h4>
                  <p className="text-[11px] text-blue-100">
                    Configuración guiada paso a paso para supervisión y control preventivo.
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setShowModal(false)} 
                className="text-white/80 hover:text-white p-1 rounded-md hover:bg-white/10 transition"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
              
              {/* Plantillas Rápidas con 1 Clic */}
              <div className="bg-amber-50/60 p-3 rounded-xl border border-amber-200">
                <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-amber-600" /> Plantillas Sugeridas (1 Solo Clic):
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => applyPreset('anticipacion_termica')}
                    className="px-2.5 py-1 text-xs bg-white border border-amber-300 rounded-lg hover:bg-amber-100 text-amber-900 font-medium transition shadow-2xs"
                  >
                    🌡️ Anticipar Calor en Aula (&gt; 25°C ➔ Ventilar)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('apagado_vacio')}
                    className="px-2.5 py-1 text-xs bg-white border border-amber-300 rounded-lg hover:bg-amber-100 text-amber-900 font-medium transition shadow-2xs"
                  >
                    💡 Ahorro si Aula Vacía (Ocup = 0 ➔ Apagar)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('co2_renovacion')}
                    className="px-2.5 py-1 text-xs bg-white border border-amber-300 rounded-lg hover:bg-amber-100 text-amber-900 font-medium transition shadow-2xs"
                  >
                    💨 Ventilar por CO2 (&gt; 800 ppm)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('temp_critica')}
                    className="px-2.5 py-1 text-xs bg-white border border-amber-300 rounded-lg hover:bg-amber-100 text-amber-900 font-medium transition shadow-2xs"
                  >
                    🚨 Emergencia Térmica (&gt; 30°C ➔ Alarma)
                  </button>
                </div>
              </div>

              {/* Nombre de la Regla */}
              <div>
                <label className="block text-xs font-semibold text-text mb-1">
                  Nombre de la Regla *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Anticipar sobrecalentamiento y ventilar el aula"
                  className="w-full border border-border rounded-lg px-3 py-2 text-xs font-sans focus:outline-none focus:border-uc-blue bg-white"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                />
              </div>

              {/* PASO 1: CONDICIÓN DISPARADORA (IF) */}
              <div className="p-4 bg-surface-alt/70 rounded-xl border border-border space-y-4">
                <span className="text-xs font-bold text-uc-blue flex items-center gap-1.5 uppercase tracking-wider">
                  <Sliders size={15} /> 1. ¿Cuándo debe dispararse la regla? (Condición IF)
                </span>

                {/* Selección de Modo de Disparo (Reactivo vs Predictivo) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div
                    onClick={() => setFormData({ ...formData, evaluation_mode: 'REALTIME_THRESHOLD' })}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      formData.evaluation_mode === 'REALTIME_THRESHOLD'
                        ? 'border-emerald-500 bg-emerald-50/60 shadow-xs'
                        : 'border-border bg-white hover:bg-surface-alt'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Clock size={16} className="text-emerald-600" />
                      <span className="text-xs font-bold text-text">En Tiempo Real (Reactivo)</span>
                    </div>
                    <p className="text-[11px] text-text-secondary">
                      Se dispara inmediatamente cuando la lectura actual cruce el umbral.
                    </p>
                  </div>

                  <div
                    onClick={() => setFormData({ ...formData, evaluation_mode: 'PREDICTED_HORIZON' })}
                    className={`p-3 rounded-xl border cursor-pointer transition ${
                      formData.evaluation_mode === 'PREDICTED_HORIZON'
                        ? 'border-purple-500 bg-purple-50/70 shadow-xs'
                        : 'border-border bg-white hover:bg-surface-alt'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Sparkles size={16} className="text-purple-600" />
                      <span className="text-xs font-bold text-purple-900">Predictivo / Preventivo (Anticipación)</span>
                    </div>
                    <p className="text-[11px] text-text-secondary">
                      Se anticipa y actúa ANTES de que ocurra, si la proyección analítica calcula que cruzará el umbral.
                    </p>
                  </div>
                </div>

                {/* Si es predictivo, tiempo de anticipación */}
                {formData.evaluation_mode === 'PREDICTED_HORIZON' && (
                  <div className="p-2.5 bg-purple-50/50 rounded-lg border border-purple-200 flex items-center justify-between text-xs text-purple-900">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Clock size={13} className="text-purple-600" /> Tiempo de anticipación antes de alcanzar el límite:
                    </span>
                    <select
                      className="border border-purple-300 rounded px-2 py-1 font-bold text-xs bg-white text-purple-900"
                      value={String(formData.forecast_horizon_hours)}
                      onChange={e => setFormData({ ...formData, forecast_horizon_hours: parseFloat(e.target.value) })}
                    >
                      <option value="0.25">15 minutos antes</option>
                      <option value="0.5">30 minutos antes</option>
                      <option value="1.0">1 hora antes</option>
                      <option value="2.0">2 horas antes</option>
                    </select>
                  </div>
                )}

                {/* Inputs de Dispositivo, Métrica, Operador y Umbral */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-text mb-1">
                      Dispositivo Fuente *
                    </label>
                    <select
                      className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold bg-white text-uc-blue"
                      value={formData.trigger_sensor_code}
                      onChange={e => {
                        const newCode = e.target.value;
                        const vars = getVariablesForSensor(newCode);
                        const firstVar = vars[0]?.key || 'temperature';
                        setFormData({
                          ...formData,
                          trigger_sensor_code: newCode,
                          metric_key: firstVar,
                          custom_metric_mode: false
                        });
                      }}
                    >
                      {sensors.map(s => (
                        <option key={s.id} value={s.sensor_code}>
                          {s.sensor_code} ({s.type})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-text mb-1">
                      Variable a Medir *
                    </label>
                    {!formData.custom_metric_mode ? (
                      <select
                        className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white font-medium"
                        value={formData.metric_key}
                        onChange={e => handleMetricSelect(e.target.value)}
                      >
                        {activeSensorVars.map(v => (
                          <option key={v.key} value={v.key}>
                            {v.icon} {v.label} {v.unit ? `(${v.unit})` : ''}
                          </option>
                        ))}
                        <option value="__CUSTOM__">➕ Otra variable personalizada...</option>
                      </select>
                    ) : (
                      <div className="flex gap-1">
                        <input
                          type="text"
                          required
                          placeholder="nombre_variable"
                          className="w-full border border-border rounded-lg px-2 py-1 text-xs font-mono bg-white"
                          value={formData.custom_metric_name}
                          onChange={e => setFormData({ ...formData, custom_metric_name: e.target.value })}
                        />
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, custom_metric_mode: false })}
                          className="px-2 py-1 text-[10px] bg-slate-100 hover:bg-slate-200 rounded border"
                        >
                          Lista
                        </button>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-text mb-1">
                      Condición *
                    </label>
                    <select
                      className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs font-bold bg-white text-center"
                      value={formData.operator}
                      onChange={e => setFormData({ ...formData, operator: e.target.value })}
                    >
                      <option value=">">&gt; (Mayor a)</option>
                      <option value="<">&lt; (Menor a)</option>
                      <option value=">=">&gt;= (Mayor o igual a)</option>
                      <option value="<=">&lt;= (Menor o igual a)</option>
                      <option value="==">== (Exactamente igual a)</option>
                      <option value="!=">!= (Diferente de)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-text mb-1">
                      Valor Límite * {selectedVarUnit && <span className="text-text-muted">({selectedVarUnit})</span>}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="any"
                        required
                        className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold bg-white pr-10"
                        value={formData.threshold_value}
                        onChange={e => setFormData({ ...formData, threshold_value: e.target.value })}
                      />
                      {selectedVarUnit && (
                        <span className="absolute right-2.5 top-1.5 text-xs font-bold text-text-muted">
                          {selectedVarUnit}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* PASO 2: ACCIÓN A EJECUTAR (THEN) */}
              <div className="p-4 bg-surface-alt/70 rounded-xl border border-border space-y-4">
                <span className="text-xs font-bold text-uc-blue flex items-center gap-1.5 uppercase tracking-wider">
                  <ArrowRight size={15} /> 2. ¿Qué acción realizar cuando se cumpla? (THEN)
                </span>

                {/* Selector visual de tipo de acción */}
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, action_type: 'ALERT_ONLY' })}
                    className={`p-3 rounded-xl border text-xs font-semibold text-center transition flex flex-col items-center gap-1 ${
                      formData.action_type === 'ALERT_ONLY'
                        ? 'border-uc-blue bg-blue-50/80 text-uc-blue shadow-xs'
                        : 'border-border bg-white text-text-secondary hover:bg-surface'
                    }`}
                  >
                    <Bell size={18} />
                    <span>Solo Alerta BIM</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, action_type: 'SEND_COMMAND' })}
                    className={`p-3 rounded-xl border text-xs font-semibold text-center transition flex flex-col items-center gap-1 ${
                      formData.action_type === 'SEND_COMMAND'
                        ? 'border-uc-blue bg-blue-50/80 text-uc-blue shadow-xs'
                        : 'border-border bg-white text-text-secondary hover:bg-surface'
                    }`}
                  >
                    <Sliders size={18} />
                    <span>Solo Comando Actuador</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, action_type: 'ALERT_AND_COMMAND' })}
                    className={`p-3 rounded-xl border text-xs font-semibold text-center transition flex flex-col items-center gap-1 ${
                      formData.action_type === 'ALERT_AND_COMMAND'
                        ? 'border-uc-blue bg-blue-50/80 text-uc-blue shadow-xs'
                        : 'border-border bg-white text-text-secondary hover:bg-surface'
                    }`}
                  >
                    <Zap size={18} />
                    <span>Ambas (Alerta + Comando)</span>
                  </button>
                </div>

                {/* Si envía comando hacia actuador */}
                {formData.action_type !== 'ALERT_ONLY' && (
                  <div className="p-3 bg-white rounded-lg border border-border space-y-3">
                    <span className="text-[11px] font-bold text-slate-700 block">
                      Configuración del Comando Físico (MQTT Downlink):
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-semibold text-text-secondary mb-1">
                          Actuador Destino *
                        </label>
                        <select
                          className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold bg-white"
                          value={formData.target_device_id}
                          onChange={e => setFormData({ ...formData, target_device_id: e.target.value })}
                        >
                          {sensors.map(s => (
                            <option key={s.id} value={s.sensor_code}>
                              {s.sensor_code} {s.is_actuator ? '(Actuador Habilitado)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold text-text-secondary mb-1">
                          Acción a Ejecutar (Fácil de entender) *
                        </label>
                        <select
                          className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white"
                          value={formData.selected_action_id}
                          onChange={e => handleActionSelect(e.target.value)}
                        >
                          {getActionsForTarget(formData.target_device_id).map((grp, gIdx) => (
                            <optgroup key={gIdx} label={grp.group}>
                              {grp.actions.map(act => (
                                <option key={act.id} value={act.id}>
                                  {act.label}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Modo técnico si seleccionó custom */}
                    {formData.selected_action_id === 'custom' && (
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border">
                        <div>
                          <label className="block text-[10px] font-medium text-text-muted mb-0.5">Método MQTT</label>
                          <input
                            type="text"
                            placeholder="setServo, setLight..."
                            value={formData.command_method}
                            onChange={e => setFormData({ ...formData, command_method: e.target.value })}
                            className="w-full border rounded px-2 py-1 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-medium text-text-muted mb-0.5">Parámetro</label>
                          <input
                            type="text"
                            placeholder="true, 90, etc."
                            value={String(formData.command_params)}
                            onChange={e => setFormData({ ...formData, command_params: e.target.value })}
                            className="w-full border rounded px-2 py-1 text-xs font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Si genera Alerta BIM */}
                {formData.action_type !== 'SEND_COMMAND' && (
                  <div className="p-3 bg-white rounded-lg border border-border space-y-3">
                    <span className="text-[11px] font-bold text-slate-700 block">
                      Parámetros de la Alerta en el Gemelo Digital:
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-text-secondary mb-1">
                          Nivel de Severidad
                        </label>
                        <select
                          className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white"
                          value={formData.alert_severity}
                          onChange={e => setFormData({ ...formData, alert_severity: e.target.value })}
                        >
                          <option value="INFO">INFO (Informativo)</option>
                          <option value="AVISO">AVISO (Preventivo)</option>
                          <option value="CRÍTICO">CRÍTICO (Urgente)</option>
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-semibold text-text-secondary mb-1">
                          Mensaje que verán los usuarios
                        </label>
                        <input
                          type="text"
                          required={formData.action_type !== 'SEND_COMMAND'}
                          className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white font-sans"
                          value={formData.alert_message}
                          onChange={e => setFormData({ ...formData, alert_message: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* RESUMEN EN LENGUAJE NATURAL */}
              <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50/60 rounded-xl border border-blue-200">
                <div className="flex items-center gap-2 mb-1.5 text-uc-blue font-bold text-xs">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span>Resumen de la Regla en Lenguaje Natural:</span>
                </div>
                <p className="text-xs text-slate-800 leading-relaxed font-medium">
                  {buildNaturalLanguageSummary()}
                </p>
              </div>

              {/* Anti-rebote */}
              <div className="flex items-center justify-between p-3 bg-surface-alt/40 rounded-xl border border-border text-xs">
                <div>
                  <span className="font-semibold text-text block">Anti-rebote (Cooldown)</span>
                  <span className="text-[11px] text-text-muted">Tiempo mínimo de espera entre ejecuciones para no saturar actuadores.</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="5"
                    max="600"
                    value={formData.cooldown_seconds}
                    onChange={e => setFormData({ ...formData, cooldown_seconds: e.target.value })}
                    className="w-16 border rounded px-2 py-1 text-center font-mono font-bold bg-white"
                  />
                  <span className="text-text-muted">segundos</span>
                </div>
              </div>

              {/* Botones del Modal */}
              <div className="pt-2 flex justify-end gap-2.5 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-border rounded-lg text-xs font-semibold text-text hover:bg-surface-alt transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-uc-blue hover:bg-uc-blue/90 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
                >
                  {saving && <RefreshCw size={13} className="animate-spin" />}
                  {editingRule ? 'Guardar Cambios' : 'Activar Regla Inteligente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
