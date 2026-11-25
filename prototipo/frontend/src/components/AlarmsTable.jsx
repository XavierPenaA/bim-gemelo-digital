import React, { useState, useEffect } from 'react';
import { createTelemetryStore } from '../services/telemetryStore';

// Instancia compartida importada desde App.jsx (idealmente se pasaría por Context o Props, 
// para este prototipo usaremos un prop directo o la misma importación)
// Para que sea reactivo, App.jsx debe pasar las alarmas.

export default function AlarmsTable({ alarms, onAcknowledgeAll }) {
  if (!alarms || alarms.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-text-muted">
        <span className="material-symbols-outlined text-[48px] mb-4 opacity-50">check_circle</span>
        <h2 className="text-xl font-bold text-text mb-2">Sistema Estable</h2>
        <p>No se han registrado alarmas ni eventos recientes.</p>
      </div>
    );
  }

  const getSeverityColor = (severity) => {
    switch (severity) {
      case 'CRÍTICO': return 'bg-danger/20 text-danger border-danger/40';
      case 'AVISO': return 'bg-warning/20 text-warning border-warning/40';
      case 'INFO': return 'bg-info/20 text-info border-info/40';
      default: return 'bg-border text-text-secondary';
    }
  };

  return (
    <div className="flex-1 p-6 flex flex-col overflow-hidden max-w-7xl mx-auto w-full">
      <div className="flex items-center justify-between border-b border-border pb-3 mb-4 shrink-0">
        <div>
          <h2 className="text-xl font-bold text-text">Bitácora de Eventos</h2>
          <p className="text-xs text-text-secondary mt-1">
            Registro cronológico de eventos de telemetría y umbrales de seguridad en el campus.
          </p>
        </div>
        <div className="flex gap-2">
          <button className="px-3 py-1.5 bg-surface-alt border border-border rounded font-mono text-xs text-text hover:bg-white transition shadow-sm">
            Exportar Bitácora (CSV)
          </button>
          <button 
            onClick={onAcknowledgeAll}
            className="px-3 py-1.5 bg-uc-red rounded font-mono text-xs text-white hover:bg-uc-red/90 transition shadow-sm"
          >
            Reconocer Todas
          </button>
        </div>
      </div>

      <div className="flex-1 rounded-xl border border-border overflow-hidden bg-surface shadow-sm flex flex-col">
        <div className="overflow-y-auto scrollbar-thin">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-surface-alt text-text-secondary border-b border-border text-[11px] sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="p-3 font-semibold">TIMESTAMP</th>
                <th className="p-3 font-semibold">SEVERIDAD</th>
                <th className="p-3 font-semibold">DISPOSITIVO</th>
                <th className="p-3 font-semibold">DESCRIPCIÓN DEL EVENTO</th>
                <th className="p-3 font-semibold">VALOR</th>
                <th className="p-3 font-semibold text-center">ESTADO</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {alarms.map(alarm => (
                <tr key={alarm.id} className={`hover:bg-surface-alt/50 transition-colors ${alarm.acknowledged ? 'opacity-60' : ''}`}>
                  <td className="p-3 text-text-secondary whitespace-nowrap">
                    {new Date(alarm.timestamp).toLocaleString()}
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getSeverityColor(alarm.severity)}`}>
                      {alarm.severity}
                    </span>
                  </td>
                  <td className="p-3 text-text font-semibold">{alarm.device}</td>
                  <td className="p-3 text-text-secondary font-sans">{alarm.description}</td>
                  <td className="p-3 font-medium text-text">{alarm.value}</td>
                  <td className="p-3 text-center">
                    {alarm.acknowledged ? (
                      <span className="text-success text-[10px] font-bold">OK</span>
                    ) : (
                      <span className="text-warning text-[10px] font-bold animate-pulse">NUEVO</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
