import React, { useState, useEffect } from 'react';
import { 
  FileText, Search, Download, Calendar, Filter, BarChart3, 
  Layers, CheckSquare, Square, RefreshCw, AlertTriangle, ArrowUpDown,
  Printer, Table, TrendingUp, SlidersHorizontal, Trash2
} from 'lucide-react';
import { fetchAnalyticsSensors, queryBIHistory } from '../services/api';
import AlarmsTable from './AlarmsTable';

const PALETTE = [
  '#0284c7', // UC Blue
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#ef4444', // Rose
  '#06b6d4', // Cyan
  '#ec4899', // Pink
  '#84cc16'  // Lime
];

export default function HistoricosBI({ alarms = [], onAcknowledgeAll, initialSubTab = 'bi-query' }) {
  const [activeSubTab, setActiveSubTab] = useState(initialSubTab);

  useEffect(() => {
    if (initialSubTab) setActiveSubTab(initialSubTab);
  }, [initialSubTab]);

  // --- Filtros de Consulta BI ---
  const [sensorsList, setSensorsList] = useState([]);
  const [selectedSensorCodes, setSelectedSensorCodes] = useState([]);
  const [selectedMetrics, setSelectedMetrics] = useState([]);
  const [timeRange, setTimeRange] = useState('24h');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [aggregation, setAggregation] = useState('15m');

  // --- Resultados de Consulta ---
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [queryResult, setQueryResult] = useState(null);

  // --- Estado de la Tabla de Datos ---
  const [searchTable, setSearchTable] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [hiddenSeries, setHiddenSeries] = useState({});

  useEffect(() => {
    loadSensors();
  }, []);

  const availableContinuousMetrics = Array.from(new Set(
    sensorsList
      .filter(s => selectedSensorCodes.includes(s.sensor_code))
      .flatMap(s => (s.metrics_detail || [])
        .filter(d => !d.is_boolean)
        .map(d => d.key)
      )
  ));

  const loadSensors = async () => {
    try {
      const data = await fetchAnalyticsSensors();
      setSensorsList(data || []);
      if (data && data.length > 0) {
        const defaultCodes = data.slice(0, 3).map(s => s.sensor_code);
        setSelectedSensorCodes(defaultCodes);
        const contKeys = Array.from(new Set(
          data.slice(0, 3).flatMap(s => (s.metrics_detail || []).filter(d => !d.is_boolean).map(d => d.key))
        ));
        const defaultMetrics = contKeys.slice(0, 3);
        setSelectedMetrics(defaultMetrics);
        executeBIQuery(defaultCodes, '24h', '', '', '15m', defaultMetrics);
      } else {
        setSelectedSensorCodes([]);
        setQueryResult(null);
      }
    } catch (err) {
      console.error("Error cargando sensores en Históricos BI:", err);
    }
  };

  const toggleSensorSelection = (code) => {
    setSelectedSensorCodes(prev => {
      if (prev.includes(code)) {
        return prev.filter(c => c !== code);
      } else {
        return [...prev, code];
      }
    });
  };

  const toggleMetricSelection = (mk) => {
    setSelectedMetrics(prev => (
      prev.includes(mk) ? prev.filter(m => m !== mk) : [...prev, mk]
    ));
  };

  const selectAllSensors = () => {
    if (selectedSensorCodes.length === sensorsList.length) {
      setSelectedSensorCodes([]);
    } else {
      setSelectedSensorCodes(sensorsList.map(s => s.sensor_code));
    }
  };

  const executeBIQuery = async (
    codes = selectedSensorCodes,
    tr = timeRange,
    st = startTime,
    et = endTime,
    agg = aggregation,
    mks = selectedMetrics
  ) => {
    if (codes.length === 0 && sensorsList.length > 0) {
      setErrorMsg("Selecciona al menos un sensor para ejecutar la consulta.");
      return;
    }
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await queryBIHistory({
        sensor_codes: codes,
        metric_keys: mks && mks.length > 0 ? mks : null,
        time_range: tr,
        start_time: tr === 'custom' && st ? new Date(st).toISOString() : null,
        end_time: tr === 'custom' && et ? new Date(et).toISOString() : null,
        aggregation: agg
      });
      setQueryResult(res);
      setCurrentPage(1);
    } catch (err) {
      setErrorMsg(err.message || "Error al procesar la consulta en el servidor.");
    } finally {
      setLoading(false);
    }
  };

  const exportCSV = () => {
    if (!queryResult || !queryResult.tabular || queryResult.tabular.length === 0) return;
    const headers = ["Fecha y Hora", "Codigo Sensor", "Nombre Dispositivo", "Metrica", "Valor", "Unidad"];
    const rows = queryResult.tabular.map(r => [
      `"${r.timestamp}"`,
      `"${r.sensor_code}"`,
      `"${r.sensor_name || ''}"`,
      `"${r.metric || ''}"`,
      r.value,
      `"${r.unit || ''}"`
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `reporte_bi_telemetria_${timeRange}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportJSON = () => {
    if (!queryResult) return;
    const blob = new Blob([JSON.stringify(queryResult, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `reporte_bi_telemetria_${timeRange}_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const toggleHideSeries = (code) => {
    setHiddenSeries(prev => ({ ...prev, [code]: !prev[code] }));
  };

  // Filtrado de la tabla tabular
  const filteredTabular = (queryResult?.tabular || []).filter(r => {
    if (!searchTable.trim()) return true;
    const term = searchTable.toLowerCase();
    return (
      r.sensor_code.toLowerCase().includes(term) ||
      (r.sensor_name && r.sensor_name.toLowerCase().includes(term)) ||
      r.timestamp.toLowerCase().includes(term) ||
      (r.metric && r.metric.toLowerCase().includes(term))
    );
  });

  const totalPages = Math.ceil(filteredTabular.length / pageSize) || 1;
  const paginatedTabular = filteredTabular.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="flex-1 p-4 md:p-6 flex flex-col overflow-y-auto w-full max-w-7xl mx-auto space-y-6">

      {/* VISTA 1: CONSULTA MULTIVARIABLE BI (sin barra redundante de sub-pestañas) */}
      {activeSubTab === 'bi-query' && (
        <div className="space-y-6">
          
          {/* Panel de Filtros y Configuración de Consulta */}
          <div className="bg-white p-5 rounded-2xl border border-border shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={16} className="text-uc-blue" />
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-text">
                    Consulta Multivariable & Exportación BI
                  </h3>
                  <span className="text-[11px] text-text-muted">Series separadas por sensor y variable física sin mezcla de unidades</span>
                </div>
              </div>
              <button
                onClick={() => executeBIQuery()}
                disabled={loading}
                className="px-4 py-2 bg-uc-blue text-white rounded-xl text-xs font-bold shadow-sm hover:bg-blue-900 transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
                <span>{loading ? "Ejecutando Consulta..." : "Ejecutar Consulta BI"}</span>
              </button>
            </div>

            {/* 1. Selección Multi-Sensor */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-text flex items-center gap-1.5">
                  <Layers size={14} className="text-text-muted" />
                  Sensores a Comparar ({selectedSensorCodes.length} de {sensorsList.length} seleccionados):
                </span>
                {sensorsList.length > 0 && (
                  <button 
                    onClick={selectAllSensors}
                    className="text-[11px] font-semibold text-uc-blue hover:underline"
                  >
                    {selectedSensorCodes.length === sensorsList.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                  </button>
                )}
              </div>

              {sensorsList.length === 0 ? (
                <div className="p-4 bg-surface-alt rounded-xl border border-dashed border-border text-center text-xs text-text-muted">
                  No hay sensores registrados en la base de datos. Agrégalos en el Panel de Administración o mediante el Descubrimiento IoT.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {sensorsList.map((s, idx) => {
                    const isSelected = selectedSensorCodes.includes(s.sensor_code);
                    const color = PALETTE[idx % PALETTE.length];
                    return (
                      <button
                        key={s.sensor_code}
                        type="button"
                        onClick={() => toggleSensorSelection(s.sensor_code)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all flex items-center gap-2 ${
                          isSelected 
                            ? 'bg-surface border-slate-400 shadow-xs' 
                            : 'bg-surface-alt border-border text-text-muted hover:bg-white'
                        }`}
                      >
                        <span 
                          className="w-2.5 h-2.5 rounded-full" 
                          style={{ backgroundColor: isSelected ? color : '#94a3b8' }} 
                        />
                        <span className="font-bold text-text">{s.sensor_code}</span>
                        <span className="text-[11px] text-text-muted">({s.name || s.type})</span>
                        {isSelected ? <CheckSquare size={13} className="text-uc-blue" /> : <Square size={13} className="text-text-muted" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 1b. Variables / Métricas Físicas */}
            {availableContinuousMetrics.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-text">
                    Variables a Comparar ({selectedMetrics.length === 0 ? 'Todas continuas' : `${selectedMetrics.length} seleccionadas`}):
                  </span>
                  {selectedMetrics.length > 0 && (
                    <button onClick={() => setSelectedMetrics([])} className="text-[11px] font-semibold text-uc-blue hover:underline">
                      Limpiar (mostrar todas)
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableContinuousMetrics.map(mk => {
                    const active = selectedMetrics.includes(mk);
                    return (
                      <button
                        key={mk}
                        type="button"
                        onClick={() => toggleMetricSelection(mk)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono transition cursor-pointer ${
                          active
                            ? 'bg-uc-blue text-white border-uc-blue font-semibold'
                            : 'bg-surface-alt text-text-secondary border-border hover:bg-white'
                        }`}
                      >
                        {mk}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. Rango de Tiempo y Agrupación */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="text-xs font-semibold text-text block mb-1.5">
                  Rango Temporal de Consulta:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: '1h', label: '1 Hora' },
                    { id: '6h', label: '6 Horas' },
                    { id: '24h', label: '24 Horas' },
                    { id: '7d', label: '7 Días' },
                    { id: '30d', label: '30 Días' },
                    { id: 'custom', label: 'Personalizado' },
                  ].map(r => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setTimeRange(r.id)}
                      className={`px-2.5 py-1 text-xs rounded-lg font-medium border transition-all ${
                        timeRange === r.id
                          ? 'bg-uc-blue text-white border-uc-blue shadow-xs font-bold'
                          : 'bg-surface-alt text-text-secondary border-border hover:bg-white'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                {timeRange === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-border/60">
                    <div>
                      <span className="text-[10px] text-text-muted block font-semibold mb-1">Desde:</span>
                      <input 
                        type="datetime-local" 
                        value={startTime}
                        onChange={e => setStartTime(e.target.value)}
                        className="w-full text-xs border border-border bg-surface-alt rounded-lg p-1.5 font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-text-muted block font-semibold mb-1">Hasta:</span>
                      <input 
                        type="datetime-local" 
                        value={endTime}
                        onChange={e => setEndTime(e.target.value)}
                        className="w-full text-xs border border-border bg-surface-alt rounded-lg p-1.5 font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-text block mb-1.5">
                  Resolución / Agrupación Temporal:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'raw', label: 'Muestras Crudas (Sin pérdida)' },
                    { id: '5m', label: 'Cada 5 min' },
                    { id: '1h', label: 'Cada 1 hora' },
                    { id: '1d', label: 'Diario (Promedios)' },
                  ].map(agg => (
                    <button
                      key={agg.id}
                      type="button"
                      onClick={() => setAggregation(agg.id)}
                      className={`px-2.5 py-1 text-xs rounded-lg font-medium border transition-all ${
                        aggregation === agg.id
                          ? 'bg-slate-800 text-white border-slate-800 font-bold shadow-xs'
                          : 'bg-surface-alt text-text-secondary border-border hover:bg-white'
                      }`}
                    >
                      {agg.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
              <AlertTriangle size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Tarjetas KPI de Resumen de Consulta (Scorecard Headline) */}
          {queryResult && queryResult.kpis && queryResult.kpis.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                  <TrendingUp size={14} className="text-uc-blue" />
                  Métricas Consolidadas de la Consulta ({queryResult.total_records} lecturas procesadas)
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {queryResult.kpis.map((kpi, idx) => {
                  const color = PALETTE[idx % PALETTE.length];
                  return (
                    <div 
                      key={kpi.series_key || `${kpi.sensor_code}_${kpi.metric_key || idx}`}
                      className="bg-white p-4 rounded-xl border border-border shadow-xs hover:border-slate-300 transition-all flex flex-col justify-between relative overflow-hidden"
                    >
                      <div className="absolute top-0 left-0 right-0 h-1" style={{ backgroundColor: color }} />
                      
                      <div>
                        <div className="flex justify-between items-start mb-1">
                          <span className="font-mono text-xs font-bold text-text truncate max-w-[170px]">
                            {kpi.series_key || kpi.sensor_code}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-alt font-medium text-text-secondary border border-border">
                            {kpi.type}
                          </span>
                        </div>
                        <span className="text-xs text-text-muted truncate block mb-2">
                          {kpi.name}
                        </span>

                        <div className="flex items-baseline gap-1 my-1">
                          <span className="text-2xl font-bold font-mono text-text tabular-nums">
                            {kpi.current !== null && kpi.current !== undefined ? kpi.current.toFixed(1) : '--'}
                          </span>
                          <span className="text-xs font-semibold text-text-secondary">
                            {kpi.unit}
                          </span>
                          <span className="text-[10px] text-text-muted ml-auto font-sans">
                            Actual
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1 pt-3 mt-2 border-t border-border/60 text-[10px] font-mono">
                        <div>
                          <span className="text-text-muted block text-[9px]">PROM</span>
                          <span className="font-semibold text-text">{kpi.avg.toFixed(1)} {kpi.unit}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block text-[9px]">MÍN</span>
                          <span className="font-semibold text-emerald-600">{kpi.min.toFixed(1)} {kpi.unit}</span>
                        </div>
                        <div>
                          <span className="text-text-muted block text-[9px]">MÁX</span>
                          <span className="font-semibold text-rose-600">{kpi.max.toFixed(1)} {kpi.unit}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Gráfico Comparativo Multi-Curva */}
          {queryResult && queryResult.timestamps && queryResult.timestamps.length > 0 && (
            <div className="bg-white p-5 rounded-2xl border border-border shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-2 border-b border-border">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-text flex items-center gap-1.5">
                    <BarChart3 size={15} className="text-uc-blue" />
                    Comparativa Temporal Superpuesta
                  </h4>
                  <span className="text-[11px] text-text-muted">
                    Haz clic en los sensores de la leyenda para ocultar o mostrar su curva correspondiente.
                  </span>
                </div>

                {/* Leyenda interactiva */}
                <div className="flex flex-wrap gap-2">
                  {Object.keys(queryResult.series).map((code, idx) => {
                    const color = PALETTE[idx % PALETTE.length];
                    const isHidden = hiddenSeries[code];
                    return (
                      <button
                        key={code}
                        onClick={() => toggleHideSeries(code)}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold border flex items-center gap-1.5 transition-all ${
                          isHidden 
                            ? 'opacity-40 line-through bg-surface-alt border-border text-text-muted' 
                            : 'bg-surface border-slate-300 text-text shadow-xs'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                        <span className="font-mono">{code}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Renderizado SVG Multi-Línea */}
              <div className="w-full h-72 relative">
                <MultiSeriesSvgChart 
                  timestamps={queryResult.timestamps}
                  series={queryResult.series}
                  kpis={queryResult.kpis}
                  hiddenSeries={hiddenSeries}
                />
              </div>
            </div>
          )}

          {/* Tabla de Detalle BI con Búsqueda, Paginación y Exportación */}
          {queryResult && queryResult.tabular && (
            <div className="bg-white p-5 rounded-2xl border border-border shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-border">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-text flex items-center gap-1.5">
                    <Table size={15} className="text-uc-blue" />
                    Registros Detallados ({filteredTabular.length} de {queryResult.tabular.length})
                  </h4>
                  <span className="text-[11px] text-text-muted">
                    Visualización tabular con alineación numérica estricta y formato listo para auditoría.
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:flex-initial">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
                    <input 
                      type="text" 
                      placeholder="Filtrar por código o fecha..."
                      value={searchTable}
                      onChange={e => { setSearchTable(e.target.value); setCurrentPage(1); }}
                      className="pl-8 pr-3 py-1.5 text-xs bg-surface-alt border border-border rounded-lg text-text w-full sm:w-48 font-mono focus:outline-none focus:border-uc-blue"
                    />
                  </div>

                  <button
                    onClick={exportCSV}
                    className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs hover:bg-emerald-800 transition-all flex items-center gap-1.5 cursor-pointer"
                    title="Exportar a archivo Excel / CSV"
                  >
                    <Download size={13} />
                    <span>CSV</span>
                  </button>

                  <button
                    onClick={exportJSON}
                    className="px-3 py-1.5 bg-slate-700 text-white text-xs font-bold rounded-lg shadow-xs hover:bg-slate-800 transition-all flex items-center gap-1.5 cursor-pointer"
                    title="Exportar formato JSON"
                  >
                    <Download size={13} />
                    <span>JSON</span>
                  </button>

                  <button
                    onClick={() => window.print()}
                    className="px-3 py-1.5 bg-surface-alt border border-border text-text text-xs font-bold rounded-lg shadow-xs hover:bg-surface transition-all flex items-center gap-1.5 cursor-pointer"
                    title="Imprimir vista de reporte"
                  >
                    <Printer size={13} />
                    <span>Imprimir</span>
                  </button>
                </div>
              </div>

              {filteredTabular.length === 0 ? (
                <div className="py-8 text-center text-xs text-text-muted">
                  No se encontraron registros históricos coincidentes con la consulta actual.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-surface-alt text-text-secondary text-[11px] font-semibold uppercase">
                        <th className="py-2.5 px-3">Fecha y Hora</th>
                        <th className="py-2.5 px-3">Sensor</th>
                        <th className="py-2.5 px-3">Dispositivo / Descripción</th>
                        <th className="py-2.5 px-3">Variable</th>
                        <th className="py-2.5 px-3 text-right">Valor Registrado</th>
                        <th className="py-2.5 px-3 text-center">Unidad</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {paginatedTabular.map((row, idx) => (
                        <tr key={idx} className="hover:bg-surface-alt/70 transition-colors">
                          <td className="py-2 px-3 font-mono text-[11px] text-text whitespace-nowrap">
                            {row.timestamp}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-uc-blue whitespace-nowrap">
                            {row.sensor_code}
                          </td>
                          <td className="py-2 px-3 text-text truncate max-w-[200px]">
                            {row.sensor_name}
                          </td>
                          <td className="py-2 px-3 font-mono text-text-secondary">
                            {row.metric}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-text">
                            {typeof row.value === 'number' ? row.value.toFixed(2) : row.value}
                          </td>
                          <td className="py-2 px-3 text-center font-mono text-text-muted text-[11px]">
                            {row.unit || '--'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Paginación */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-border text-xs text-text-secondary">
                  <span>
                    Mostrando {(currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, filteredTabular.length)} de {filteredTabular.length} registros
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="px-2.5 py-1 rounded border border-border bg-surface-alt text-text disabled:opacity-40"
                    >
                      Anterior
                    </button>
                    <span className="px-2 font-mono font-bold text-text">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className="px-2.5 py-1 rounded border border-border bg-surface-alt text-text disabled:opacity-40"
                    >
                      Siguiente
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      )}

      {/* VISTA 2: HISTÓRICO DE ALARMAS */}
      {activeSubTab === 'alarms' && (
        <AlarmsTable alarms={alarms} onAcknowledgeAll={onAcknowledgeAll} />
      )}

    </div>
  );
}

// Componente de renderizado de gráfico multi-serie con SVG puro y tooltips
function MultiSeriesSvgChart({ timestamps = [], series = {}, kpis = [], hiddenSeries = {} }) {
  const [hoverIndex, setHoverIndex] = useState(null);

  if (timestamps.length === 0) return null;

  // Calcular rango global Min / Max
  let globalMin = Infinity;
  let globalMax = -Infinity;

  Object.entries(series).forEach(([code, vals]) => {
    if (hiddenSeries[code]) return;
    vals.forEach(v => {
      if (v !== null && v !== undefined && !isNaN(v)) {
        if (v < globalMin) globalMin = v;
        if (v > globalMax) globalMax = v;
      }
    });
  });

  if (globalMin === Infinity) {
    globalMin = 0;
    globalMax = 100;
  } else if (globalMin === globalMax) {
    globalMin -= 1;
    globalMax += 1;
  } else {
    // Margen del 10%
    const span = globalMax - globalMin;
    globalMin = Math.max(0, globalMin - span * 0.08);
    globalMax = globalMax + span * 0.08;
  }

  const svgWidth = 800;
  const svgHeight = 260;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 35;

  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;

  const getX = (idx) => padLeft + (idx / Math.max(1, timestamps.length - 1)) * chartW;
  const getY = (val) => padTop + chartH - ((val - globalMin) / (globalMax - globalMin)) * chartH;

  // Gridlines
  const gridSteps = 4;
  const gridLines = [];
  for (let i = 0; i <= gridSteps; i++) {
    const val = globalMin + (i / gridSteps) * (globalMax - globalMin);
    const y = padTop + chartH - (i / gridSteps) * chartH;
    gridLines.push({ val: val.toFixed(1), y });
  }

  const activeCodes = Object.keys(series).filter(c => !hiddenSeries[c]);

  return (
    <div className="w-full h-full relative select-none">
      <svg 
        viewBox={`0 0 ${svgWidth} ${svgHeight}`} 
        className="w-full h-full overflow-visible"
        onMouseLeave={() => setHoverIndex(null)}
      >
        {/* Líneas horizontales de cuadrícula */}
        {gridLines.map((gl, i) => (
          <g key={i}>
            <line 
              x1={padLeft} 
              y1={gl.y} 
              x2={svgWidth - padRight} 
              y2={gl.y} 
              stroke="#e2e8f0" 
              strokeDasharray="3 3" 
            />
            <text 
              x={padLeft - 6} 
              y={gl.y + 3} 
              textAnchor="end" 
              fontSize="9" 
              fill="#64748b" 
              className="font-mono"
            >
              {gl.val}
            </text>
          </g>
        ))}

        {/* Eje X Fechas */}
        {[0, Math.floor(timestamps.length / 2), timestamps.length - 1].map((idx) => {
          if (!timestamps[idx]) return null;
          const x = getX(idx);
          const label = timestamps[idx].slice(11, 16) || timestamps[idx].slice(5, 10);
          return (
            <text 
              key={idx} 
              x={x} 
              y={svgHeight - 12} 
              textAnchor="middle" 
              fontSize="10" 
              fill="#64748b" 
              className="font-mono font-medium"
            >
              {label}
            </text>
          );
        })}

        {/* Trazado de cada curva */}
        {activeCodes.map((code, sIdx) => {
          const vals = series[code] || [];
          const color = PALETTE[sIdx % PALETTE.length];
          const points = vals
            .map((v, i) => (v !== null ? `${getX(i)},${getY(v)}` : null))
            .filter(Boolean);

          if (points.length < 2) return null;

          return (
            <g key={code}>
              <polyline
                fill="none"
                stroke={color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points.join(' ')}
              />
              {/* Puntos individuales si hay pocas muestras */}
              {timestamps.length < 30 && vals.map((v, i) => v !== null && (
                <circle
                  key={i}
                  cx={getX(i)}
                  cy={getY(v)}
                  r="3.5"
                  fill="#ffffff"
                  stroke={color}
                  strokeWidth="2"
                />
              ))}
            </g>
          );
        })}

        {/* Cursor Vertical Interactivo */}
        {hoverIndex !== null && hoverIndex >= 0 && hoverIndex < timestamps.length && (
          <g>
            <line
              x1={getX(hoverIndex)}
              y1={padTop}
              x2={getX(hoverIndex)}
              y2={svgHeight - padBottom}
              stroke="#0f172a"
              strokeWidth="1.5"
              strokeDasharray="2 2"
            />
          </g>
        )}

        {/* Zonas transparentes para capturar hover del mouse */}
        {timestamps.map((_, i) => (
          <rect
            key={i}
            x={getX(i) - (chartW / timestamps.length) / 2}
            y={padTop}
            width={chartW / timestamps.length}
            height={chartH}
            fill="transparent"
            className="cursor-crosshair"
            onMouseEnter={() => setHoverIndex(i)}
          />
        ))}
      </svg>

      {/* Tooltip flotante con todos los valores simultáneos */}
      {hoverIndex !== null && hoverIndex >= 0 && hoverIndex < timestamps.length && (
        <div 
          className="absolute z-30 bg-slate-900/95 text-white p-2.5 rounded-xl shadow-xl border border-white/20 text-xs backdrop-blur-md pointer-events-none min-w-[170px]"
          style={{
            left: `${Math.min(80, Math.max(10, (hoverIndex / timestamps.length) * 100))}%`,
            top: '15px',
            transform: 'translateX(-50%)'
          }}
        >
          <div className="font-mono text-[10px] text-slate-400 border-b border-slate-700 pb-1 mb-1.5 flex justify-between">
            <span>Hora:</span>
            <span className="font-bold text-slate-200">{timestamps[hoverIndex].replace('T', ' ')}</span>
          </div>

          <div className="space-y-1">
            {activeCodes.map((code, sIdx) => {
              const val = series[code]?.[hoverIndex];
              const color = PALETTE[sIdx % PALETTE.length];
              const kpi = kpis.find(k => (k.series_key || k.sensor_code) === code);
              return (
                <div key={code} className="flex items-center justify-between gap-3 text-[11px] font-mono">
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                    <span className="text-slate-300 truncate">{code}:</span>
                  </div>
                  <span className="font-bold text-white tabular-nums">
                    {val !== null && val !== undefined ? `${val.toFixed(1)} ${kpi?.unit || ''}` : '--'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
