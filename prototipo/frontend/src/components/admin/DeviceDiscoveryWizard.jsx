import React, { useState } from 'react';
import { 
  Cpu, Wifi, Globe, ShieldCheck, CheckCircle, ArrowRight, ArrowLeft, 
  Loader, RefreshCw, AlertCircle, Check, Sparkles, Layers, Hash, Zap, Box, Plus
} from 'lucide-react';
import { sniffMqttTopic, batchCreateSensors, createSensor } from '../../services/api';
import { normalizeCommands } from '../../utils/commandHelper';

export default function DeviceDiscoveryWizard({ onSensorCreated, onCancel }) {
  const [currentStep, setCurrentStep] = useState(1);

  // --- Paso 1: Configuración de Protocolo & Conexión IoT ---
  const [protocol, setProtocol] = useState('MQTT');
  const [brokerHost, setBrokerHost] = useState('broker.hivemq.com');
  const [brokerPort, setBrokerPort] = useState(1883);
  const [topic, setTopic] = useState('ucuenca/bim-iot/telemetry/DHT11-AULA');
  const [deviceCode, setDeviceCode] = useState('DHT11-AULA');
  const [deviceName, setDeviceName] = useState('Estación IoT Aula 101 - Multi-sensor');
  const [deviceType, setDeviceType] = useState('Multi-sensor y Actuadores');
  const [useTls, setUseTls] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  
  const [discovering, setDiscovering] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [isLiveDetected, setIsLiveDetected] = useState(false);

  // --- Paso 2: Variables de Telemetría Descubiertas ---
  const [discoveredVariables, setDiscoveredVariables] = useState([]);
  const [rawPayload, setRawPayload] = useState(null);
  const [sensorConfigs, setSensorConfigs] = useState({});
  const [isActuator, setIsActuator] = useState(true);
  const [actuatorCommands, setActuatorCommands] = useState(['setState', 'toggleState', 'setOpen']);
  const [newCmdInput, setNewCmdInput] = useState('');
  const [customKeyInput, setCustomKeyInput] = useState('');

  // --- Paso 3: Guardado y Resumen ---
  const [saving, setSaving] = useState(false);
  const [createdSummary, setCreatedSummary] = useState(null);

  // 1. Conectar y descubrir variables en tiempo real
  const handleDiscover = async (e) => {
    e.preventDefault();
    setDiscovering(true);
    setErrorMsg(null);

    try {
      if (protocol === 'MQTT') {
        const res = await sniffMqttTopic(brokerHost, brokerPort, topic, useTls, username || null, password || null);
        if (res && res.variables) {
          setDiscoveredVariables(res.variables);
          setRawPayload(res.raw_payload);
          setIsLiveDetected(res.live);

          // Derivar código del dispositivo a partir del tópico si es posible
          const inferredCode = topic.trim().split('/').filter(Boolean).pop() || deviceCode;
          setDeviceCode(inferredCode);
          setDeviceName(`Dispositivo IoT ${inferredCode} - Multi-sensor`);

          // Detectar si tiene actuadores y deducir sus comandos dinámicamente
          const inferredCmds = new Set(['setState', 'toggleState']);
          res.variables.forEach(v => {
            const k = v.key.toLowerCase();
            if (k.includes('alarm')) inferredCmds.add('resetAlarm');
            else if (k.includes('light_1') || k.includes('light1')) inferredCmds.add('setLight1');
            else if (k.includes('light_2') || k.includes('light2')) inferredCmds.add('setLight2');
            else if (k.includes('light_3') || k.includes('light3')) inferredCmds.add('setLight3');
            else if (k.includes('servo') || k.includes('open') || k.includes('vent')) inferredCmds.add('setOpen');
            else if (k.endsWith('_status') || k.endsWith('_state')) {
              const clean = k.replace('_status', '').replace('_state', '').replace(/_/g, '');
              inferredCmds.add(`set${clean.charAt(0).toUpperCase() + clean.slice(1)}`);
            }
          });

          const hasActuatorKeys = res.variables.some(v => 
            v.key.includes('light') || v.key.includes('alarm') || v.key.includes('servo') || v.key.includes('rele') || v.key.endsWith('_status') || v.key.endsWith('_state')
          );
          setIsActuator(hasActuatorKeys);
          setActuatorCommands(Array.from(inferredCmds));

          const initialConfigs = {};
          res.variables.forEach(v => {
            initialConfigs[v.key] = {
              selected: true,
              key: v.key,
              name: v.description || v.key,
              type: v.inferred_type || 'Clima',
              unit: v.inferred_unit || '',
              currentValue: v.value
            };
          });

          setSensorConfigs(initialConfigs);
          setCurrentStep(2);
        } else {
          throw new Error("No se obtuvieron variables del tópico.");
        }
      } else {
        // Para HTTP_WEBHOOK, THINGSBOARD o SIMULADO cargamos plantilla estándar
        const defaultVars = [
          { key: 'temperature', value: 22.5, inferred_type: 'Clima', inferred_unit: '°C', description: 'Temperatura' },
          { key: 'humidity', value: 58.0, inferred_type: 'Clima', inferred_unit: '%', description: 'Humedad Relativa' },
          { key: 'occupancy', value: 2, inferred_type: 'Ocupación', inferred_unit: 'personas', description: 'Ocupación' },
          { key: 'co2', value: 450, inferred_type: 'IAQ', inferred_unit: 'ppm', description: 'Dióxido de Carbono' },
          { key: 'light_1_status', value: true, inferred_type: 'Actuador', inferred_unit: 'estado', description: 'Luz 1' },
          { key: 'alarm_status', value: false, inferred_type: 'Alarma', inferred_unit: 'estado', description: 'Alarma Sonora' }
        ];
        setDiscoveredVariables(defaultVars);
        setIsLiveDetected(false);

        const initialConfigs = {};
        defaultVars.forEach(v => {
          initialConfigs[v.key] = {
            selected: true,
            key: v.key,
            name: v.description,
            type: v.inferred_type,
            unit: v.inferred_unit,
            currentValue: v.value
          };
        });
        setSensorConfigs(initialConfigs);
        setCurrentStep(2);
      }
    } catch (err) {
      setErrorMsg(err.message || "Error al conectar y descubrir variables del dispositivo.");
    } finally {
      setDiscovering(false);
    }
  };

  const toggleSelect = (key) => {
    setSensorConfigs(prev => ({
      ...prev,
      [key]: {
        ...prev[key],
        selected: !prev[key].selected
      }
    }));
  };

  const addCustomVariable = () => {
    const raw = customKeyInput.trim().toLowerCase().replace(/\s+/g, '_');
    if (!raw) return;
    if (!sensorConfigs[raw]) {
      setSensorConfigs(prev => ({
        ...prev,
        [raw]: {
          selected: true,
          key: raw,
          name: raw.replace(/_/g, ' '),
          type: 'Personalizado',
          unit: '',
          currentValue: 0
        }
      }));
      setDiscoveredVariables(prev => [
        ...prev,
        { key: raw, value: 0, inferred_type: 'Personalizado', inferred_unit: '', description: raw }
      ]);
      setCustomKeyInput('');
    } else {
      setCustomKeyInput('');
    }
  };

  // 2. Guardar como 1 Dispositivo Unificado
  const handleSaveUnifiedDevice = async () => {
    const selectedKeys = Object.entries(sensorConfigs)
      .filter(([_, cfg]) => cfg.selected)
      .map(([k, _]) => k);

    if (selectedKeys.length === 0) {
      alert("Selecciona al menos una variable para monitorear.");
      return;
    }

    setSaving(true);
    try {
      const code = deviceCode.trim() || 'DHT11-AULA';
      const metricProfile = {};
      selectedKeys.forEach(k => {
        const cfg = sensorConfigs[k] || {};
        metricProfile[k] = {
          unit: cfg.unit || '',
          z_threshold: 3.0,
          drift_tolerance_pct: 0.15,
          correlate_weather: k.includes('temp') || k.includes('power')
        };
      });

      const config = {
        status: 'ACTIVO',
        protocol: protocol,
        endpoint: brokerHost,
        port: parseInt(brokerPort) || 1883,
        topic_or_path: protocol === 'MQTT' ? topic : (protocol === 'HTTP_WEBHOOK' ? `/api/telemetry/ingest/${code}` : topic),
        unit: sensorConfigs['temperature']?.unit || '°C',
        json_path: 'metrics',
        use_tls: useTls,
        username_or_token: username || null,
        password: password || null,
        selected_keys: selectedKeys,
        is_actuator: Boolean(isActuator),
        command_topic: isActuator ? `ucuenca/bim-iot/commands/${code}` : null,
        supported_commands: isActuator ? normalizeCommands(actuatorCommands) : [],
        metric_profile: metricProfile
      };

      await createSensor(code, deviceType, deviceName, config);
      setCreatedSummary({
        mode: 'UNIFIED',
        device_code: code,
        name: deviceName,
        keys: selectedKeys,
        is_actuator: isActuator
      });
      setCurrentStep(3);
      if (onSensorCreated) onSensorCreated();
    } catch (err) {
      alert("Error registrando dispositivo unificado: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = Object.values(sensorConfigs).filter(c => c.selected).length;

  return (
    <div className="bg-white rounded-2xl border border-border shadow-lg overflow-hidden mb-6 animate-fadeIn">
      {/* Encabezado del Asistente */}
      <div className="bg-gradient-to-r from-uc-blue to-blue-800 text-white p-4 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={18} className="text-amber-300" />
            <h3 className="font-bold text-base">Asistente IoT: Conectar Broker y Seleccionar Variables</h3>
          </div>
          <p className="text-xs text-blue-100 mt-0.5">
            Flujo guiado único: Conecta el broker, detecta en tiempo real las variables de tu dispositivo y guárdalo en el Gemelo Digital.
          </p>
        </div>
        {onCancel && (
          <button
            onClick={onCancel}
            className="text-white/80 hover:text-white text-xs bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-md transition"
          >
            Cerrar Asistente
          </button>
        )}
      </div>

      {/* Barra de Pasos */}
      <div className="bg-surface-alt border-b border-border px-6 py-2.5 flex items-center gap-6 text-xs font-medium">
        <div className={`flex items-center gap-2 ${currentStep === 1 ? 'text-uc-blue font-bold' : 'text-text-secondary'}`}>
          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${currentStep === 1 ? 'bg-uc-blue text-white' : 'bg-border text-text-muted'}`}>1</span>
          1. Conectar al Broker / Dispositivo
        </div>
        <span className="text-text-muted">→</span>
        <div className={`flex items-center gap-2 ${currentStep === 2 ? 'text-uc-blue font-bold' : 'text-text-secondary'}`}>
          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${currentStep === 2 ? 'bg-uc-blue text-white' : 'bg-border text-text-muted'}`}>2</span>
          2. Seleccionar Variables Detectadas ({discoveredVariables.length})
        </div>
        <span className="text-text-muted">→</span>
        <div className={`flex items-center gap-2 ${currentStep === 3 ? 'text-success font-bold' : 'text-text-secondary'}`}>
          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${currentStep === 3 ? 'bg-success text-white' : 'bg-border text-text-muted'}`}>3</span>
          3. Dispositivo Registrado
        </div>
      </div>

      <div className="p-6">
        {errorMsg && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* PASO 1: Conexión y Tópico del Nodo */}
        {currentStep === 1 && (
          <form onSubmit={handleDiscover} className="space-y-4 max-w-2xl mx-auto">
            <div className="bg-blue-50 border border-blue-200 p-3.5 rounded-xl text-xs text-slate-700 flex items-start gap-2.5">
              <Wifi size={18} className="text-uc-blue mt-0.5 shrink-0" />
              <div>
                <b>Detección Automática de Variables:</b> Conecta tu broker MQTT (HiveMQ o institucional) y el sistema capturará un paquete en vivo para extraer cada una de las métricas que transmite tu dispositivo (temperatura, ocupación, luces, etc.).
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-text mb-1">Protocolo de Comunicación IoT *</label>
              <select
                value={protocol}
                onChange={e => setProtocol(e.target.value)}
                className="w-full border border-border rounded-lg px-3 py-2 text-xs font-medium bg-white text-uc-blue"
              >
                <option value="MQTT">MQTT (Broker Suscripción con TLS)</option>
                <option value="HTTP_WEBHOOK">HTTP Webhook (Direct Push / REST Ingest)</option>
                <option value="THINGSBOARD">ThingsBoard (REST / WebSocket)</option>
                <option value="SIMULATED">Virtual / Simulado en Gemelo Digital</option>
              </select>
            </div>

            {protocol === 'MQTT' && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-text mb-1">Broker MQTT (Host) *</label>
                    <input
                      type="text"
                      required
                      value={brokerHost}
                      onChange={e => setBrokerHost(e.target.value)}
                      placeholder="broker.hivemq.com"
                      className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text mb-1">Puerto MQTT *</label>
                    <input
                      type="number"
                      required
                      value={brokerPort}
                      onChange={e => setBrokerPort(e.target.value)}
                      className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-text mb-1">Tópico MQTT de Telemetría *</label>
                  <input
                    type="text"
                    required
                    value={topic}
                    onChange={e => setTopic(e.target.value)}
                    placeholder="ucuenca/bim-iot/telemetry/DHT11-AULA"
                    className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono font-bold text-uc-blue"
                  />
                  <span className="text-[11px] text-text-muted mt-1 block">
                    Canal donde tu Raspberry Pi, ESP32 o simulador está publicando su JSON de telemetría.
                  </span>
                </div>
              </>
            )}

            {protocol === 'HTTP_WEBHOOK' && (
              <div className="p-3 bg-surface-alt rounded-lg border border-border text-xs text-text-secondary space-y-1">
                <span className="font-bold text-text block">Endpoint HTTP para Ingesta Directa:</span>
                <code className="bg-white px-2 py-1 rounded border block font-mono text-[11px] text-uc-blue">
                  POST /api/telemetry/ingest/{deviceCode || 'CODIGO'}
                </code>
                <span>Podrás enviar payloads JSON directamente vía cURL, Python o microcontroladores Wi-Fi.</span>
              </div>
            )}

            <div className="pt-3 flex justify-end">
              <button
                type="submit"
                disabled={discovering}
                className="bg-uc-blue hover:bg-blue-600 text-white px-6 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition disabled:opacity-50"
              >
                {discovering ? <Loader size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                {discovering ? 'Conectando y analizando variables...' : 'Conectar y Descubrir Variables'}
              </button>
            </div>
          </form>
        )}

        {/* PASO 2: Variables Detectadas y Configuración Unificada */}
        {currentStep === 2 && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-border pb-3">
              <div>
                <h4 className="font-bold text-sm text-text flex items-center gap-2">
                  <Box size={18} className="text-uc-blue" />
                  Nodo IoT Detectado ({discoveredVariables.length} variables en el payload)
                </h4>
                <p className="text-xs text-text-secondary mt-0.5">
                  Marca las variables que deseas activar en el Gemelo Digital. Se registrarán bajo un <b>nodo unificado</b>.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border flex items-center gap-1 ${
                  isLiveDetected ? 'bg-emerald-50 text-emerald-700 border-emerald-300' : 'bg-amber-50 text-amber-700 border-amber-300'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${isLiveDetected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                  {isLiveDetected ? 'Telemetría en Vivo Detectada' : 'Plantilla Detectada'}
                </span>
                <span className="text-xs text-uc-blue font-mono font-bold bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  {selectedCount} variables seleccionadas
                </span>
              </div>
            </div>

            {/* Datos Generales del Dispositivo Unificado */}
            <div className="bg-surface-alt/70 p-4 rounded-xl border border-border grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-text mb-1">Código ID del Dispositivo *</label>
                <input
                  type="text"
                  required
                  value={deviceCode}
                  onChange={e => setDeviceCode(e.target.value)}
                  className="w-full border border-border bg-white rounded-md px-3 py-1.5 font-mono text-xs font-bold text-uc-blue"
                  placeholder="Ej. DHT11-AULA"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-text mb-1">Nombre Descriptivo *</label>
                <input
                  type="text"
                  required
                  value={deviceName}
                  onChange={e => setDeviceName(e.target.value)}
                  className="w-full border border-border bg-white rounded-md px-3 py-1.5 text-xs"
                  placeholder="Ej. Estación IoT Aula 101"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-text mb-1">Categoría</label>
                <select
                  value={deviceType}
                  onChange={e => setDeviceType(e.target.value)}
                  className="w-full border border-border bg-white rounded-md px-3 py-1.5 text-xs font-medium"
                >
                  <option value="Multi-sensor y Actuadores">Multi-sensor y Actuadores</option>
                  <option value="Clima / Ambiental">Clima / Ambiental</option>
                  <option value="Solar / Generación FV">Solar / Generación FV</option>
                  <option value="Monitoreo Eléctrico">Monitoreo Eléctrico</option>
                  <option value="Calidad de Aire IAQ">Calidad de Aire IAQ</option>
                  <option value="Instalación MEP">Instalación MEP / HVAC</option>
                </select>
              </div>
            </div>

            {/* Lista de Variables Detectadas */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-text-secondary uppercase tracking-wider">
                  Variables Físicas para Monitoreo y Analítica:
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="+ otra variable..."
                    value={customKeyInput}
                    onChange={e => setCustomKeyInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomVariable(); } }}
                    className="border bg-white rounded px-2 py-0.5 text-xs font-mono w-40"
                  />
                  <button
                    type="button"
                    onClick={addCustomVariable}
                    className="px-2 py-0.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 rounded font-medium border"
                  >
                    + Añadir
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
                {discoveredVariables.map(v => {
                  const cfg = sensorConfigs[v.key] || {};
                  const isChecked = !!cfg.selected;
                  const icon = v.key.includes('temp') ? '🌡️' : v.key.includes('hum') ? '💧' : v.key.includes('ocup') || v.key.includes('occup') ? '👥' : v.key.includes('co2') ? '💨' : v.key.includes('lux') ? '💡' : v.key.includes('power') ? '⚡' : '📊';

                  return (
                    <div
                      key={v.key}
                      onClick={() => toggleSelect(v.key)}
                      className={`p-3 rounded-xl border cursor-pointer transition flex items-center justify-between ${
                        isChecked ? 'border-uc-blue bg-blue-50/50 shadow-xs' : 'border-border bg-surface-alt opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="w-4 h-4 rounded text-uc-blue pointer-events-none"
                        />
                        <div>
                          <div className="font-mono text-xs font-bold text-text flex items-center gap-1.5">
                            <span>{icon}</span>
                            <span>{v.key}</span>
                            <span className="text-[10px] font-sans font-normal text-text-muted bg-white px-1.5 py-0.2 rounded border border-border">
                              {v.inferred_type}
                            </span>
                          </div>
                          <span className="text-[11px] text-text-secondary">
                            {v.description}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="font-mono text-xs font-bold bg-white px-2 py-0.5 rounded border border-border text-uc-blue">
                          {typeof v.value === 'boolean' ? (v.value ? 'ON' : 'OFF') : String(v.value)} {v.inferred_unit}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Control Bidireccional Configurable */}
            <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-xl text-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={isActuator}
                    onChange={e => setIsActuator(e.target.checked)}
                    className="rounded text-uc-blue w-4 h-4"
                  />
                  <span className="flex items-center gap-1.5">
                    <Zap size={14} className="text-amber-500 fill-amber-400" />
                    Habilitar Actuador Bidireccional (Comandos downlink MQTT)
                  </span>
                </label>
                <span className="text-[11px] text-text-muted font-mono">
                  Tópico: ucuenca/bim-iot/commands/{deviceCode || 'CODIGO'}
                </span>
              </div>

              {isActuator && (
                <div className="pt-2 border-t border-amber-200/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-950 uppercase tracking-wider">
                      Comandos que acepta este dispositivo ({actuatorCommands.length}):
                    </span>
                    <span className="text-[10px] text-amber-800">
                      Autodetectados del payload o añade los tuyos
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 items-center">
                    {actuatorCommands.map(cmd => (
                      <span key={cmd} className="inline-flex items-center gap-1.5 bg-white border border-amber-300 text-amber-950 px-2 py-0.5 rounded-lg font-mono text-[11px] shadow-2xs">
                        <span>{cmd}</span>
                        <button
                          type="button"
                          onClick={() => setActuatorCommands(prev => prev.filter(c => c !== cmd))}
                          className="text-amber-500 hover:text-rose-600 font-bold text-xs"
                          title="Eliminar comando"
                        >
                          ×
                        </button>
                      </span>
                    ))}

                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        placeholder="+ nuevo comando (ej. setPump)..."
                        value={newCmdInput}
                        onChange={e => setNewCmdInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const val = newCmdInput.trim();
                            if (val && !actuatorCommands.includes(val)) {
                              setActuatorCommands(prev => [...prev, val]);
                              setNewCmdInput('');
                            }
                          }
                        }}
                        className="px-2 py-0.5 text-xs font-mono border border-amber-300 rounded-lg bg-white w-48"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = newCmdInput.trim();
                          if (val && !actuatorCommands.includes(val)) {
                            setActuatorCommands(prev => [...prev, val]);
                            setNewCmdInput('');
                          }
                        }}
                        className="px-2.5 py-0.5 text-xs bg-amber-200 hover:bg-amber-300 text-amber-950 rounded-lg font-semibold border border-amber-300"
                      >
                        + Añadir
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Botones de Acción */}
            <div className="flex justify-between items-center gap-3 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                className="px-4 py-2 border border-border rounded-lg text-xs font-medium text-text-secondary hover:bg-surface-alt flex items-center gap-1.5"
              >
                <ArrowLeft size={14} /> Cambiar Broker / Tópico
              </button>

              <button
                type="button"
                onClick={handleSaveUnifiedDevice}
                disabled={saving || selectedCount === 0}
                className="bg-uc-blue hover:bg-blue-600 text-white px-6 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition disabled:opacity-50"
              >
                {saving ? <Loader size={16} className="animate-spin" /> : <Sparkles size={16} className="text-amber-300" />}
                {saving ? 'Guardando...' : `✨ Registrar Dispositivo en el Gemelo (${selectedCount} Variables)`}
              </button>
            </div>
          </div>
        )}

        {/* PASO 3: Resumen */}
        {currentStep === 3 && createdSummary && (
          <div className="text-center py-6 space-y-4 max-w-xl mx-auto">
            <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle size={32} />
            </div>

            <div>
              <h4 className="text-lg font-bold text-text">Dispositivo Unificado Registrado</h4>
              <p className="text-xs text-text-secondary mt-1">
                El nodo <b>{createdSummary.device_code}</b> se ha vinculado con éxito con {createdSummary.keys.length} variables activas.
              </p>
            </div>

            <div className="bg-surface-alt border border-border rounded-xl p-4 text-left text-xs space-y-2">
              <div className="flex justify-between items-center border-b border-border pb-2">
                <span className="font-bold text-uc-blue text-sm">{createdSummary.device_code}</span>
                <span className="text-[11px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-bold">ONLINE</span>
              </div>
              <div>
                <span className="text-text-secondary block font-medium mb-1">Variables monitoreadas:</span>
                <div className="flex flex-wrap gap-1.5">
                  {createdSummary.keys.map(k => (
                    <span key={k} className="bg-white px-2 py-0.5 rounded border border-border font-mono text-[11px] text-uc-blue">
                      {k}
                    </span>
                  ))}
                </div>
              </div>
              {createdSummary.is_actuator && (
                <div className="pt-2 border-t border-border/60 text-[11px] text-amber-800 flex items-center gap-1.5">
                  <Zap size={13} className="text-amber-600 fill-amber-400" />
                  <span>Control bidireccional habilitado vía tópicos MQTT Downlink.</span>
                </div>
              )}
            </div>

            <div className="pt-3 flex justify-center gap-3">
              <button
                type="button"
                onClick={onCancel}
                className="bg-uc-blue hover:bg-blue-600 text-white px-6 py-2.5 rounded-lg text-xs font-bold transition shadow-sm"
              >
                Terminar e Ir a la Lista de Dispositivos
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
