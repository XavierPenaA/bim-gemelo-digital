import React, { useState, useEffect, useRef } from 'react';
import { sendDeviceCommand } from '../services/api';
import { Lightbulb, Bell, BellOff, Sliders, RefreshCw, AlertTriangle, Wind, Power, Check } from 'lucide-react';
import { normalizeCommands } from '../utils/commandHelper';

/**
 * Lista interactiva de dispositivos y actuadores IoT conectados al Gemelo Digital.
 * Permite monitoreo en tiempo real y control bidireccional (BIM -> IoT / Raspberry Pi)
 * sin depender de plataformas externas como ThingsBoard.
 */
export default function DeviceList({ metrics, onDeviceClick, onAnalyzeDevice }) {
  const [baseDevices, setBaseDevices] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [sendingCmd, setSendingCmd] = useState({});
  const loadedRef = useRef(false);

  // Carga inicial única de dispositivos registrados
  const loadDevices = () => {
    fetch('/api/devices')
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data)) setBaseDevices(data);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    loadDevices();
  }, []);

  const handleCommand = async (e, deviceId, method, params) => {
    e.stopPropagation();
    const cmdKey = `${deviceId}_${method}`;
    setSendingCmd(prev => ({ ...prev, [cmdKey]: true }));
    try {
      await sendDeviceCommand(deviceId, method, params);
    } catch (err) {
      console.error('Error enviando comando al dispositivo:', err);
    } finally {
      setTimeout(() => {
        setSendingCmd(prev => ({ ...prev, [cmdKey]: false }));
      }, 600);
    }
  };

  // Merge métricas actuales con estados de base de datos
  const devices = baseDevices.map(d => {
    const mData = metrics && metrics[d.device_id];
    const rawStatus = (mData?.status || d.status || 'ACTIVO').toUpperCase();
    const isDisabled = rawStatus === 'DESHABILITADO' || rawStatus === 'INACTIVO' || rawStatus === 'OFFLINE' || mData?.disabled;
    const isMaint = rawStatus === 'MANTENIMIENTO';
    const rawPayload = mData?.raw_payload || {};

    let valueDisplay = '--';
    if (isDisabled) {
      valueDisplay = 'APAGADO';
    } else if (isMaint) {
      valueDisplay = 'EN REVISIÓN';
    } else if (mData && mData.value !== null && mData.value !== undefined) {
      valueDisplay = `${typeof mData.value === 'number' ? mData.value.toFixed(1) : mData.value} ${mData.unit || ''}`;
    }

    const statusLabel = isDisabled ? 'DESHABILITADO' : isMaint ? 'MANTENIMIENTO' : (mData ? 'EN LÍNEA' : 'STANDBY');

    let dotColor = 'bg-success';
    let statusTextColor = 'text-success';
    if (isDisabled) {
      dotColor = 'bg-slate-400';
      statusTextColor = 'text-slate-400';
    } else if (isMaint) {
      dotColor = 'bg-amber-500';
      statusTextColor = 'text-amber-500';
    } else {
      dotColor = d.category === 'Solar' ? 'bg-amber-500' : (d.category === 'Eléctrico' || d.category === 'Electrico' ? 'bg-uc-blue' : 'bg-emerald-500');
    }

    // Telemetría enriquecida y estados de actuadores
    const temp = rawPayload.temperature !== undefined ? rawPayload.temperature : null;
    const hum = rawPayload.humidity !== undefined ? rawPayload.humidity : null;
    const occ = rawPayload.occupancy !== undefined ? rawPayload.occupancy : null;
    const co2 = rawPayload.co2 !== undefined ? rawPayload.co2 : null;
    const lux = rawPayload.lux !== undefined ? rawPayload.lux : null;
    const l1 = !!rawPayload.light_1_status;
    const l2 = !!rawPayload.light_2_status;
    const l3 = !!rawPayload.light_3_status;
    const alarm = !!rawPayload.alarm_status;
    const servoOpen = !!rawPayload.servo_open;
    const openPct = rawPayload.open_pct !== undefined ? rawPayload.open_pct : (servoOpen ? 100 : 0);
    const mainState = rawPayload.main_state !== undefined ? rawPayload.main_state : true;
    const powerLevel = rawPayload.power_level !== undefined ? rawPayload.power_level : 100;

    return {
      id: d.device_id,
      name: d.name,
      type: d.category,
      value: valueDisplay,
      status: statusLabel,
      isDisabled,
      isMaint,
      guid: d.ifc_global_id,
      dotColor,
      statusTextColor,
      desc: d.category,
      rawPayload,
      temp,
      hum,
      occ,
      co2,
      lux,
      l1,
      l2,
      l3,
      alarm,
      servoOpen,
      openPct,
      mainState,
      powerLevel,
      isActuator: Boolean(d.is_actuator),
      supportedCommands: Array.isArray(d.supported_commands) && d.supported_commands.length > 0 
        ? normalizeCommands(d.supported_commands) 
        : (d.is_actuator ? normalizeCommands(['setState', 'toggleState', 'setOpen']) : []),
      commandTopic: d.command_topic || `ucuenca/bim-iot/commands/${d.device_id}`
    };
  });

  if (!metrics && baseDevices.length === 0) return null;

  return (
    <div className="bg-surface border border-border rounded-xl p-3 shadow-sm flex flex-col gap-2">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined text-uc-blue text-[16px]">wifi_tethering</span>
          <span className="text-xs font-bold text-text">Nodos IoT Gemelo Digital ({devices.length})</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-text-muted font-mono">Bidireccional MQTT</span>
          <button 
            onClick={loadDevices}
            title="Recargar dispositivos"
            className="text-text-muted hover:text-uc-blue text-[12px] p-0.5 flex items-center justify-center"
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      <div className="space-y-2 font-mono max-h-[380px] overflow-y-auto pr-0.5">
        {devices.length === 0 && (
          <div className="text-center py-4 text-text-muted text-[11px]">
            Sin dispositivos registrados en la base de datos
          </div>
        )}
        {devices.map(dev => {
          const isExpanded = expandedId === dev.id;
          return (
            <div
              key={dev.id}
              className={`rounded-lg border transition-all ${
                dev.alarm ? 'border-rose-400 bg-rose-50/40' : 'bg-surface-alt border-border'
              }`}
            >
              {/* Encabezado del Dispositivo */}
              <div
                onClick={() => {
                  onDeviceClick && onDeviceClick(dev);
                  setExpandedId(isExpanded ? null : dev.id);
                }}
                className="p-2 flex items-center justify-between cursor-pointer hover:bg-surface/80 rounded-t-lg transition-colors group"
                title={`Haz clic para enfocar cámara 3D o expandir controles`}
              >
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${dev.alarm ? 'bg-rose-500 animate-ping' : dev.dotColor} ${dev.status === 'EN LÍNEA' ? 'animate-pulse' : ''}`} />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-text font-bold block text-[11px] group-hover:text-uc-blue transition-colors">
                        {dev.id}
                      </span>
                      {dev.isActuator && (
                        <span className="px-1 py-0.2 text-[8px] font-sans font-bold uppercase bg-blue-100 text-uc-blue rounded">
                          Actuador
                        </span>
                      )}
                    </div>
                    <span className="text-text-muted text-[10px] font-sans truncate max-w-[130px] block">
                      {dev.name}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <span className={`text-[11px] font-bold block ${dev.isDisabled ? 'text-slate-400' : 'text-text'}`}>
                      {dev.value}
                    </span>
                    <span className={`text-[9px] font-semibold ${dev.alarm ? 'text-rose-600 font-bold flex items-center gap-0.5 justify-end' : dev.statusTextColor}`}>
                      {dev.alarm ? (
                        <>
                          <AlertTriangle size={10} className="text-rose-600" />
                          <span>ALERTA</span>
                        </>
                      ) : dev.status}
                    </span>
                  </div>
                  <span className="text-text-muted text-xs">
                    {isExpanded ? '▲' : '▼'}
                  </span>
                </div>
              </div>

              {/* Sub-panel expandible de Control y Telemetría Bidireccional */}
              {isExpanded && (
                <div className="p-2.5 pt-1.5 border-t border-border/60 bg-surface/90 rounded-b-lg space-y-2 text-[11px] font-sans">
                  
                  {/* Resumen de Telemetría si viene de Raspberry Pi */}
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                    {dev.temp !== null && (
                      <div className="bg-surface-alt p-1.5 rounded border border-border flex justify-between">
                        <span className="text-text-muted">Temp:</span>
                        <span className="font-bold text-text">{dev.temp.toFixed(1)} °C</span>
                      </div>
                    )}
                    {dev.hum !== null && (
                      <div className="bg-surface-alt p-1.5 rounded border border-border flex justify-between">
                        <span className="text-text-muted">Humedad:</span>
                        <span className="font-bold text-text">{dev.hum.toFixed(1)} %</span>
                      </div>
                    )}
                    {dev.occ !== null && (
                      <div className="bg-surface-alt p-1.5 rounded border border-border flex justify-between">
                        <span className="text-text-muted">Ocupación:</span>
                        <span className={`font-bold tabular-nums ${dev.occ === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {dev.occ} pers.
                        </span>
                      </div>
                    )}
                    {dev.co2 !== null && (
                      <div className="bg-surface-alt p-1.5 rounded border border-border flex justify-between">
                        <span className="text-text-muted">CO2:</span>
                        <span className="font-bold text-text tabular-nums">{Math.round(dev.co2)} ppm</span>
                      </div>
                    )}
                    {dev.lux !== null && (
                      <div className="bg-surface-alt p-1.5 rounded border border-border flex justify-between">
                        <span className="text-text-muted">Luz:</span>
                        <span className="font-bold text-text tabular-nums">{Math.round(dev.lux)} lx</span>
                      </div>
                    )}
                  </div>

                  {onAnalyzeDevice && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const preferredMetric = dev.temp !== null ? 'temperature' : (dev.type === 'Solar' ? 'total_power_w' : 'value');
                        onAnalyzeDevice(dev.id, preferredMetric);
                      }}
                      className="w-full py-1.5 px-2.5 rounded-lg bg-blue-50/70 hover:bg-blue-100 text-uc-blue border border-uc-blue/25 text-[10px] font-semibold flex items-center justify-between transition cursor-pointer"
                    >
                      <span>Abrir Analítica Predictiva ML ({dev.id})</span>
                      <span className="font-mono">→</span>
                    </button>
                  )}

                  {/* Panel Dinámico de Actuadores y Comandos Remotos (BIM -> Dispositivo) */}
                  {dev.isActuator ? (
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase text-text-muted tracking-wider">
                          Control de Actuadores ({dev.supportedCommands.length}):
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded font-semibold font-mono">
                          MQTT Downlink
                        </span>
                      </div>

                      {/* Botones dinámicos generados desde los comandos declarados por el dispositivo */}
                      <div className="space-y-1.5">
                        <div className="flex flex-col gap-1.5">
                          {dev.supportedCommands.map((cmd, cIdx) => {
                            const method = cmd.method;
                            const isSending = sendingCmd[`${dev.id}_${method}`];

                            // 1. Tipo: Pulsador / Trigger (o Alarma)
                            if (cmd.type === 'trigger') {
                              const isAlarm = method.toLowerCase().includes('alarm');
                              return (
                                <button
                                  key={cmd.id || cIdx}
                                  onClick={e => handleCommand(e, dev.id, method, cmd.trigger_value)}
                                  disabled={isSending}
                                  className={`w-full px-2 py-1 rounded text-[10px] font-semibold border flex items-center justify-center gap-1 transition-all cursor-pointer ${
                                    isAlarm && dev.alarm 
                                      ? 'bg-rose-600 text-white border-rose-700 animate-pulse' 
                                      : 'bg-surface-alt text-text border-border hover:bg-surface'
                                  }`}
                                >
                                  {isAlarm ? <Bell size={11} className={dev.alarm ? "text-white" : "text-rose-500"} /> : <Power size={11} className="text-amber-500" />}
                                  <span>{isAlarm && dev.alarm ? 'Silenciar Alarma Activa' : cmd.name}</span>
                                  {isSending && <RefreshCw size={9} className="animate-spin ml-1" />}
                                </button>
                              );
                            }

                            // 2. Tipo: Rango / Slider / Apertura
                            if (cmd.type === 'range') {
                              let currentVal = dev.openPct !== undefined ? dev.openPct : (cmd.min || 0);
                              if (dev.rawPayload && dev.rawPayload[method] !== undefined) {
                                currentVal = Number(dev.rawPayload[method]);
                              }
                              const isOpenState = currentVal > (cmd.min || 0);

                              return (
                                <div key={cmd.id || cIdx} className="w-full bg-surface-alt p-1.5 rounded-lg border border-border flex items-center justify-between text-[10px]">
                                  <div className="flex items-center gap-1.5 font-medium truncate">
                                    <Wind size={12} className={isOpenState ? "text-cyan-600 animate-pulse" : "text-text-muted"} />
                                    <span className="truncate">{cmd.name}:</span>
                                    <span className={`font-bold font-mono ${isOpenState ? 'text-cyan-700' : 'text-slate-500'}`}>
                                      {currentVal}{cmd.unit || '%'}
                                    </span>
                                  </div>
                                  <div className="flex gap-1 shrink-0">
                                    <button
                                      onClick={e => handleCommand(e, dev.id, method, cmd.min)}
                                      disabled={isSending}
                                      className="px-1.5 py-0.5 rounded font-mono text-[9px] border bg-white hover:bg-slate-100 text-text border-border cursor-pointer"
                                      title={`Ajustar a mínimo (${cmd.min})`}
                                    >
                                      Min ({cmd.min})
                                    </button>
                                    <button
                                      onClick={e => handleCommand(e, dev.id, method, cmd.max)}
                                      disabled={isSending}
                                      className="px-1.5 py-0.5 rounded font-mono text-[9px] font-bold border bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border-cyan-200 cursor-pointer"
                                      title={`Ajustar a máximo (${cmd.max})`}
                                    >
                                      Max ({cmd.max})
                                    </button>
                                  </div>
                                </div>
                              );
                            }

                            // 3. Tipo: Selector (Enum)
                            if (cmd.type === 'enum' && Array.isArray(cmd.options) && cmd.options.length > 0) {
                              return (
                                <div key={cmd.id || cIdx} className="w-full bg-surface-alt p-1.5 rounded-lg border border-border text-[10px]">
                                  <span className="font-semibold block mb-1 text-text-muted">{cmd.name}:</span>
                                  <div className="flex flex-wrap gap-1">
                                    {cmd.options.map(opt => (
                                      <button
                                        key={opt}
                                        onClick={e => handleCommand(e, dev.id, method, opt)}
                                        disabled={isSending}
                                        className="px-2 py-0.5 rounded text-[9px] font-mono font-medium border bg-white hover:bg-slate-100 text-text border-border cursor-pointer"
                                      >
                                        {opt}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              );
                            }

                            // 4. Tipo: Booleano (Interruptor ON/OFF) por defecto
                            let active = false;
                            if (method === 'setLight1') active = dev.l1;
                            else if (method === 'setLight2') active = dev.l2;
                            else if (method === 'setLight3') active = dev.l3;
                            else if (method === 'setState') active = dev.mainState;
                            else if (dev.rawPayload && dev.rawPayload[method] !== undefined) {
                              active = dev.rawPayload[method] === cmd.on_value || Boolean(dev.rawPayload[method]);
                            } else {
                              const rawKey = Object.keys(dev.rawPayload).find(k => 
                                method.toLowerCase().includes(k.toLowerCase().replace(/_/g, '').replace('status', '').replace('state', ''))
                              );
                              if (rawKey) active = dev.rawPayload[rawKey] === cmd.on_value || Boolean(dev.rawPayload[rawKey]);
                            }

                            return (
                              <button
                                key={cmd.id || cIdx}
                                onClick={e => handleCommand(e, dev.id, method, active ? cmd.off_value : cmd.on_value)}
                                disabled={isSending}
                                className={`px-2 py-1 rounded text-[10px] font-semibold border flex items-center justify-between gap-1.5 transition cursor-pointer ${
                                  active 
                                    ? 'bg-amber-100 text-amber-800 border-amber-300 shadow-2xs font-bold' 
                                    : 'bg-surface-alt text-text border-border hover:bg-white'
                                }`}
                              >
                                <div className="flex items-center gap-1">
                                  <Power size={11} className={active ? "text-amber-600" : "text-text-muted"} />
                                  <span>{cmd.name}</span>
                                </div>
                                <span className={`text-[9px] font-mono px-1 py-0.2 rounded ${
                                  active ? 'bg-amber-200/80 text-amber-900' : 'bg-slate-200/70 text-slate-600'
                                }`}>
                                  {active ? 'ON' : 'OFF'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Consola Rápida Downlink Libre: Permite enviar cualquier método arbitrario */}
                      <form
                        onSubmit={e => {
                          e.preventDefault();
                          const form = e.target;
                          const m = form.methodInput.value.trim();
                          const p = form.paramInput.value.trim();
                          if (!m) return;
                          let parsed = p;
                          if (p.toLowerCase() === 'true') parsed = true;
                          else if (p.toLowerCase() === 'false') parsed = false;
                          else if (!isNaN(Number(p)) && p !== '') parsed = Number(p);
                          handleCommand(e, dev.id, m, parsed);
                          form.methodInput.value = '';
                          form.paramInput.value = '';
                        }}
                        className="flex items-center gap-1 pt-1.5 border-t border-border/40"
                      >
                        <input
                          name="methodInput"
                          placeholder="Método (ej. setSpeed)..."
                          className="w-1/2 px-1.5 py-0.5 text-[9px] font-mono border border-border rounded bg-white"
                        />
                        <input
                          name="paramInput"
                          placeholder="Valor..."
                          className="w-1/3 px-1.5 py-0.5 text-[9px] font-mono border border-border rounded bg-white"
                        />
                        <button
                          type="submit"
                          className="px-2 py-0.5 text-[9px] font-bold bg-uc-blue text-white rounded hover:bg-blue-600 shrink-0"
                        >
                          Enviar
                        </button>
                      </form>

                      <div className="text-[9px] text-text-muted text-right font-mono">
                        Tópico: {dev.commandTopic}
                      </div>
                    </div>
                  ) : (
                    <div className="pt-1.5 pb-0.5 flex items-center justify-between text-[10px] text-text-muted border-t border-border/40 font-mono">
                      <span className="flex items-center gap-1.5 text-slate-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                        Nodo de solo telemetría
                      </span>
                      <span className="text-[9px] text-slate-400 font-sans">Sin actuadores</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
