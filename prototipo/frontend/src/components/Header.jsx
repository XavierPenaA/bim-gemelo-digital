import React, { useState } from 'react';

/**
 * Header institucional UCuenca — Responsive.
 * Desktop: barra horizontal con tabs.
 * Mobile: hamburger menu con drawer lateral + tabs apilados.
 */
export default function Header({
  connectionStatus,
  simMode,
  setSimMode,
  formattedHour,
  activeTab,
  setActiveTab,
  onOpenQrScanner,
  onOpenCommandPalette,
  alarmCount = 0,
  projects = [],
  activeProjectId,
  onSelectProject
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const tabs = [
    { id: 'monitor-3d', label: 'Monitor 3D', icon: 'view_in_ar' },
    { id: 'activos', label: 'Activos & Préstamos', icon: 'inventory_2' },
    { id: 'analitica', label: 'Analítica & Reportes', icon: 'analytics' },
    { id: 'inventario-ifc', label: 'Inventario IFC', icon: 'account_tree' },
    { id: 'admin', label: 'Administración', icon: 'admin_panel_settings' }
  ];

  const isConnected = connectionStatus === 'connected';
  const effectiveTab = activeTab === 'historicos' ? 'analitica' : activeTab;
  const activeTabLabel = tabs.find(t => t.id === effectiveTab)?.label || '';

  return (
    <>
      <header className="h-14 w-full bg-white border-b border-border px-3 sm:px-4 flex items-center justify-between shrink-0 z-50 shadow-sm">
        {/* Left: Brand + Mobile menu toggle */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
          {/* Hamburger — solo mobile */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-1.5 -ml-1 rounded-lg hover:bg-surface-alt transition-colors"
            aria-label="Abrir menú de navegación"
          >
            <span className="material-symbols-outlined text-[22px] text-text">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>

          <div className="flex items-center gap-2.5">
            <img
              src="/logo-gemelo-uc.svg"
              alt="Logo Gemelo Digital Open-BIM Universidad de Cuenca"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg shadow-xs shrink-0"
            />
            <div className="flex flex-col justify-center leading-none">
              <span className="font-semibold text-xs sm:text-sm text-text tracking-tight">
                Gemelo Digital
              </span>
              <span className="text-[10px] sm:text-[11px] text-text-secondary hidden xs:block">
                Universidad de Cuenca
              </span>
            </div>
          </div>

          {/* Selector de Proyecto — solo desktop */}
          {projects && projects.length > 0 && (
            <div className="hidden lg:flex items-center gap-1.5 pl-3 border-l border-border">
              <span className="material-symbols-outlined text-[16px] text-uc-blue">domain</span>
              <div className="flex flex-col">
                <span className="text-[9px] uppercase tracking-wider font-bold text-text-muted leading-none">
                  Proyecto / Edificio
                </span>
                <select
                  value={activeProjectId || ''}
                  onChange={(e) => onSelectProject && onSelectProject(e.target.value)}
                  className="bg-transparent text-xs font-bold text-text focus:outline-none cursor-pointer pr-1"
                  title="Cambiar proyecto o edificio activo"
                >
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Center: Navigation Tabs — solo desktop */}
        <nav className="hidden md:flex items-center gap-1 bg-surface-alt rounded-lg p-0.5 border border-border">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                effectiveTab === tab.id
                  ? 'bg-uc-blue text-white shadow-sm'
                  : 'text-text-secondary hover:text-text hover:bg-white'
              }`}
            >
              <span>{tab.label}</span>
              {tab.id === 'analitica' && alarmCount > 0 && (
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold tabular-nums ${
                  effectiveTab === tab.id ? 'bg-amber-400 text-slate-950' : 'bg-amber-100 text-amber-800 border border-amber-300'
                }`}>
                  {alarmCount}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Mobile: Tab label indicator */}
        <div className="md:hidden flex-1 min-w-0 mx-2">
          <span className="text-[11px] font-bold text-uc-blue truncate block text-center">
            {activeTabLabel}
          </span>
        </div>

        {/* Right: Quick Search + Status & QR Scanner */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="flex items-center gap-1.5 bg-surface-alt hover:bg-slate-100 text-text-secondary hover:text-text border border-border px-2 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer"
              title="Navegación rápida y búsqueda de sensores (Ctrl+K)"
            >
              <span className="material-symbols-outlined text-[15px]">search</span>
              <span className="hidden xl:inline text-[11px]">Buscar</span>
              <kbd className="hidden sm:inline px-1.5 py-0.2 text-[9px] font-mono bg-white border border-border rounded text-text-muted">Ctrl+K</kbd>
            </button>
          )}
          {/* Botón de Escanear QR Físico */}
          <button
            type="button"
            onClick={onOpenQrScanner}
            className="flex items-center gap-1.5 bg-gradient-to-r from-uc-blue to-blue-700 hover:from-uc-blue/90 hover:to-blue-800 text-white px-2 sm:px-3 py-1.5 rounded-lg text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer"
            title="Escanear sticker físico de un mueble en el aula con la cámara"
          >
            <span className="material-symbols-outlined text-[16px]">qr_code_scanner</span>
            <span className="hidden sm:inline">Escanear QR</span>
          </button>

          {/* WebSocket status — compacto en mobile */}
          <div className="flex items-center gap-1.5 sm:gap-2 bg-surface-alt border border-border px-1.5 sm:px-2.5 py-1 rounded-md">
            <span className="relative flex h-2 w-2">
              {isConnected && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
              )}
              <span className={`relative inline-flex rounded-full h-2 w-2 ${isConnected ? 'bg-success' : 'bg-danger'}`} />
            </span>
            <span className={`font-mono text-[10px] sm:text-[11px] font-medium ${isConnected ? 'text-success' : 'text-danger'} hidden sm:inline`}>
              {isConnected ? 'Conectado' : 'Reconectando...'}
            </span>
          </div>

          {/* Time & Mode — solo desktop */}
          <div className="hidden lg:flex items-center gap-2">
            <span className="font-mono text-xs text-text-secondary">{formattedHour}</span>
            <div className="flex items-center bg-surface-alt p-0.5 rounded-md border border-border">
              <button
                onClick={() => setSimMode('realtime')}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                  simMode === 'realtime'
                    ? 'bg-uc-blue text-white shadow-sm'
                    : 'text-text-secondary hover:text-text'
                }`}
              >
                Real
              </button>
              <button
                onClick={() => setSimMode('simulation')}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                  simMode === 'simulation'
                    ? 'bg-uc-blue text-white shadow-sm'
                    : 'text-text-secondary hover:text-text'
                }`}
              >
                Simulación
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ═══ Mobile Navigation Drawer ═══ */}
      {mobileMenuOpen && (
        <>
          {/* Backdrop */}
          <div 
            className="md:hidden fixed inset-0 z-[60] bg-black/40 backdrop-blur-xs animate-fadeIn"
            onClick={() => setMobileMenuOpen(false)}
          />
          {/* Drawer */}
          <div className="md:hidden fixed top-0 left-0 bottom-0 z-[70] w-72 bg-white shadow-2xl flex flex-col animate-slideInLeft">
            {/* Drawer header */}
            <div className="p-4 border-b border-border bg-uc-blue text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/logo-gemelo-uc.svg"
                    alt="Logo Gemelo Digital"
                    className="w-8 h-8 rounded-lg border border-white/25 shrink-0"
                  />
                  <div>
                    <div className="text-sm font-bold">Gemelo Digital BIM-IoT</div>
                    <div className="text-[10px] text-white/70">Universidad de Cuenca</div>
                  </div>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            </div>

            {/* Project selector — mobile */}
            {projects && projects.length > 0 && (
              <div className="p-3 border-b border-border bg-surface-alt">
                <span className="text-[9px] uppercase tracking-wider font-bold text-text-muted block mb-1">
                  Proyecto / Edificio
                </span>
                <select
                  value={activeProjectId || ''}
                  onChange={(e) => { onSelectProject && onSelectProject(e.target.value); }}
                  className="w-full bg-white border border-border rounded-lg px-2.5 py-1.5 text-xs font-bold text-text focus:outline-none"
                >
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Nav tabs — mobile */}
            <nav className="flex-1 overflow-y-auto p-2">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => { setActiveTab(tab.id); setMobileMenuOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium transition-all mb-1 ${
                    effectiveTab === tab.id
                      ? 'bg-uc-blue text-white shadow-sm'
                      : 'text-text-secondary hover:text-text hover:bg-surface-alt'
                  }`}
                >
                  <span className="material-symbols-outlined text-[20px]">{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              ))}
            </nav>

            {/* Drawer footer: time & mode */}
            <div className="p-3 border-t border-border bg-surface-alt space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-text-muted">Hora simulada:</span>
                <span className="font-mono font-bold text-text">{formattedHour}</span>
              </div>
              <div className="flex items-center bg-white p-0.5 rounded-lg border border-border">
                <button
                  onClick={() => setSimMode('realtime')}
                  className={`flex-1 px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                    simMode === 'realtime' ? 'bg-uc-blue text-white shadow-sm' : 'text-text-secondary'
                  }`}
                >
                  Tiempo Real
                </button>
                <button
                  onClick={() => setSimMode('simulation')}
                  className={`flex-1 px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors ${
                    simMode === 'simulation' ? 'bg-uc-blue text-white shadow-sm' : 'text-text-secondary'
                  }`}
                >
                  Simulación
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
