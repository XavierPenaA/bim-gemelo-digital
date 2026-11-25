import React from 'react';

/**
 * Tarjetas de métricas dinámicas generadas desde el backend.
 */
export default function TelemetryCards({ metrics }) {
  if (!metrics || Object.keys(metrics).length === 0) {
    return (
      <div className="bg-surface border border-border p-4 rounded-xl shadow-sm text-center">
        <p className="text-text-muted text-sm font-mono">Esperando telemetría de sensores...</p>
      </div>
    );
  }

  // metrics ahora es un diccionario: { "SENSOR-01": { name, type, value, unit } }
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
        } else if (data.type === 'Clima') {
          icon = 'thermostat';
          colorClass = 'text-success';
        } else if (data.type === 'IAQ') {
          icon = 'air';
          colorClass = 'text-emerald-500';
        } else if (data.type === 'MEP') {
          icon = 'hvac';
          colorClass = 'text-indigo-500';
        }

        return (
          <div key={sensorCode} className="bg-surface border border-border p-2.5 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] text-text-secondary uppercase font-bold tracking-wide flex items-center gap-1 truncate" title={data.name}>
                <span className={`material-symbols-outlined ${colorClass} text-[14px]`}>{icon}</span>
                {data.type}
              </span>
            </div>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="font-mono text-2xl font-bold text-text tabular-nums">
                {typeof data.value === 'number' ? data.value.toFixed(1) : (data.value ?? '--')}
              </span>
              <span className="font-mono text-xs text-text-secondary">{data.unit}</span>
            </div>
            {data.keys_data && Object.keys(data.keys_data).length > 1 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {Object.entries(data.keys_data).slice(0, 3).map(([k, v]) => (
                  <span key={k} className="text-[9px] bg-slate-100 text-slate-600 px-1 py-0.5 rounded font-mono truncate max-w-[120px]">
                    {k}: {typeof v === 'number' ? v.toFixed(1) : v}
                  </span>
                ))}
              </div>
            )}
            <span className="text-[10px] text-text-muted mt-1 truncate" title={sensorCode}>
              {data.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}
