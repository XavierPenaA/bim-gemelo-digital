import React from 'react';

const PILL_META = {
  temperature: { label: 'Temp', unit: '°C' },
  humidity: { label: 'Hum', unit: '%' },
  occupancy: { label: 'Ocup', unit: 'p' },
  co2: { label: 'CO2', unit: 'ppm' },
  lux: { label: 'Lux', unit: 'lx' },
  open_pct: { label: 'Vent', unit: '%' },
  total_power_w: { label: 'Pot', unit: 'W' },
};

/**
 * Tarjetas de métricas dinámicas generadas desde el backend.
 */
export default function TelemetryCards({ metrics, onAnalyzeSensor }) {
  if (!metrics || Object.keys(metrics).length === 0) {
    return (
      <div className="bg-surface border border-border p-4 rounded-xl shadow-sm text-center">
        <p className="text-text-muted text-sm font-mono">Esperando telemetría de sensores...</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2 shrink-0">
      {Object.entries(metrics).map(([sensorCode, data]) => {
        let icon = 'sensors';
        let colorClass = 'text-uc-blue';
        
        if (data.type === 'Solar') {
          icon = 'wb_sunny';
          colorClass = 'text-warning';
        } else if (data.type === 'Red') {
          icon = 'electric_meter';
          colorClass = 'text-info';
        } else if (data.type === 'Clima' || (data.type || '').includes('Multi')) {
          icon = 'thermostat';
          colorClass = 'text-success';
        } else if (data.type === 'IAQ') {
          icon = 'air';
          colorClass = 'text-emerald-500';
        } else if (data.type === 'MEP') {
          icon = 'hvac';
          colorClass = 'text-indigo-500';
        }

        const rawKeys = data.keys_data || {};
        const numericPills = Object.entries(rawKeys).filter(([k, v]) =>
          typeof v === 'number' && !k.endsWith('_status') && !['main_state', 'servo_open', 'room_empty', 'power_level'].includes(k)
        );
        const primaryKey = numericPills[0]?.[0] || 'temperature';

        return (
          <div key={sensorCode} className="bg-surface border border-border p-2.5 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1 gap-1">
              <span className="text-[10px] text-text-secondary font-semibold flex items-center gap-1 truncate" title={data.name}>
                <span className={`material-symbols-outlined ${colorClass} text-[14px]`}>{icon}</span>
                {sensorCode}
              </span>
              {onAnalyzeSensor && (
                <button
                  type="button"
                  onClick={() => onAnalyzeSensor(sensorCode, primaryKey)}
                  className="text-[9px] font-mono text-uc-blue hover:underline shrink-0 cursor-pointer"
                  title="Abrir Analítica Predictiva ML"
                >
                  Predecir →
                </button>
              )}
            </div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="font-mono text-2xl font-bold text-text tabular-nums">
                {typeof data.value === 'number' ? data.value.toFixed(1) : (data.value ?? '--')}
              </span>
              <span className="font-mono text-xs text-text-secondary">{data.unit}</span>
            </div>
            {numericPills.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {numericPills.slice(0, 4).map(([k, v]) => {
                  const meta = PILL_META[k];
                  return (
                    <span key={k} className="text-[9px] bg-surface-alt text-text-secondary px-1.5 py-0.5 rounded border border-border/70 font-mono tabular-nums truncate max-w-[125px]">
                      {meta?.label || k}: <b className="text-text">{Number.isInteger(v) ? v : v.toFixed(1)}</b>{meta?.unit ? ` ${meta.unit}` : ''}
                    </span>
                  );
                })}
              </div>
            )}
            <span className="text-[10px] text-text-muted mt-1.5 truncate" title={data.name}>
              {data.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}
