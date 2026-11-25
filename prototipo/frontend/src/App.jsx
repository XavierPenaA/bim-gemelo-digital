import React, { useState, useEffect, useRef } from 'react';
import Header from './components/Header';
import BimViewer from './components/BimViewerFrag';
import PropertyPanel from './components/PropertyPanel';
import TelemetryCards from './components/TelemetryCards';
import EnergyChart from './components/EnergyChart';
import LayerManager from './components/LayerManager';
import DeviceList from './components/DeviceList';
import ToolBar3D from './components/ToolBar3D';
import SpatialTree from './components/SpatialTree';
import AlarmsTable from './components/AlarmsTable';
import HistoricosBI from './components/HistoricosBI';
import Analitica from './components/Analitica';
import DataLakehouseView from './components/DataLakehouseView';
import AdminPortal from './components/admin/AdminPortal';
import SemanticInventory from './components/SemanticInventory';
import AssetManagement from './components/AssetManagement';
import QrScannerModal from './components/QrScannerModal';
import CommandPalette from './components/CommandPalette';

import { createTelemetrySocket } from './services/socket';
import { createTelemetryStore } from './services/telemetryStore';
import { getElementProperties, getSpatialTree } from './services/ifcService';
import { createBinding, fetchIfcSpaces, fetchModels, getAsset, fetchAnalyticsSensors } from './services/api';

const store = createTelemetryStore();

export default function App() {
  const [activeTab, setActiveTab] = useState('monitor-3d');
  const [analiticaSubTab, setAnaliticaSubTab] = useState('widgets'); // 'widgets' | 'bi-query' | 'alarms'
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [simMode, setSimMode] = useState('realtime');
  const [simHour, setSimHour] = useState(14.5);
  
  const [latestTelemetry, setLatestTelemetry] = useState(null);
  const [chartData, setChartData] = useState([]);
  const [alarms, setAlarms] = useState([]);
  const [socketClient, setSocketClient] = useState(null);
  
  const [selectedElement, setSelectedElement] = useState(null);
  const [spatialTree, setSpatialTree] = useState(null);
  const [layers, setLayers] = useState({ models: true, iot: true, assets: true });
  const [renderMode, setRenderMode] = useState('normal');
  const [fps, setFps] = useState(60);
  const [ifcStoreys, setIfcStoreys] = useState([]);
  const [sidebarTab, setSidebarTab] = useState('properties'); // 'properties' | 'telemetry' | 'devices' | 'layers'
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [qrBannerMsg, setQrBannerMsg] = useState('');
  const [selectedSpatialNode, setSelectedSpatialNode] = useState(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileIfcView, setMobileIfcView] = useState('tree'); // 'tree' | 'inventory'

  const [projectsList, setProjectsList] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [paletteSensors, setPaletteSensors] = useState([]);
  const [analyticsFocus, setAnalyticsFocus] = useState(null);
  const [adminInitialMenu, setAdminInitialMenu] = useState('models');

  // Atajo global Ctrl+K / ⌘K para Paleta de Navegación Rápida
  useEffect(() => {
    const handleKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // Cargar sensores para paleta rápida y accesos directos
  useEffect(() => {
    fetchAnalyticsSensors().then(d => { if (Array.isArray(d)) setPaletteSensors(d); }).catch(() => {});
  }, [activeTab]);

  const handleOpenSensorAnalytics = (sensorCode, metricKey = 'temperature') => {
    setAnalyticsFocus({ sensorCode, metricKey, ts: Date.now() });
    setActiveTab('analitica');
    setAnaliticaSubTab('widgets');
    setMobileSidebarOpen(false);
  };

  // Cargar proyectos y modelos disponibles dinámicamente desde la BD
  useEffect(() => {
    fetchModels().then(dbModels => {
      const list = (dbModels || []).map(m => ({ id: m.id, name: m.name || 'Proyecto BIM', type: 'db' }));
      setProjectsList(list);
      if (list.length > 0) {
        setActiveProjectId(list[0].id);
      }
    }).catch(() => {
      setProjectsList([]);
    });
  }, []);

  // Cambiar automáticamente la pestaña del menú lateral a Propiedades y abrir panel en mobile
  useEffect(() => {
    if (selectedElement) {
      setSidebarTab('properties');
      setMobileSidebarOpen(true);
    }
  }, [selectedElement]);

  const bimViewerRef = useRef(null);

  // Cargar pisos dinámicos del modelo IFC para la barra 3D
  useEffect(() => {
    fetchIfcSpaces(activeProjectId)
      .then(data => {
        if (data?.storeys) setIfcStoreys(data.storeys);
      })
      .catch(err => console.warn('Error cargando pisos IFC en App:', err));
  }, [activeProjectId]);

  // FPS calculation
  useEffect(() => {
    let frameCount = 0;
    let lastTime = performance.now();
    let animFrame;

    const calcFps = () => {
      const now = performance.now();
      frameCount++;
      if (now >= lastTime + 1000) {
        setFps(Math.round((frameCount * 1000) / (now - lastTime)));
        frameCount = 0;
        lastTime = now;
      }
      animFrame = requestAnimationFrame(calcFps);
    };
    animFrame = requestAnimationFrame(calcFps);
    return () => cancelAnimationFrame(animFrame);
  }, []);

  // WebSocket Connection
  useEffect(() => {
    const client = createTelemetrySocket(
      (data) => {
        store.addReading(data);
        setLatestTelemetry(store.getLatest());
        setChartData(store.getChartData(60)); // Last 60 pts
        setAlarms(store.getAlarms());
        
        if (data.simulated_hour !== undefined && simMode === 'realtime') {
          setSimHour(data.simulated_hour);
        }
      },
      (status) => {
        setConnectionStatus(status);
      }
    );
    setSocketClient(client);

    return () => {
      client.close();
    };
  }, [simMode]);

  const handleHourSliderChange = (e) => {
    const hour = parseFloat(e.target.value);
    setSimHour(hour);
    setSimMode('simulation');
    if (socketClient) {
      socketClient.sendHour(hour);
    }
  };

  const handleCameraView = (mode) => {
    if (bimViewerRef.current) {
      bimViewerRef.current.setCameraView(mode);
    }
  };

  const handleElementSelect = async (hit) => {
    if (!hit) {
      setSelectedElement(null);
      return;
    }

    if (window.bindingSensorId && window.bindingModelId) {
      const coordsText = hit.point ? `\nCoordenadas: X: ${hit.point.x.toFixed(2)}, Y: ${hit.point.y.toFixed(2)}, Z: ${hit.point.z.toFixed(2)}` : '';
      const confirmed = confirm(`¿Deseas vincular el Sensor ${window.bindingSensorId.substring(0,8)}... al elemento "${hit.name || hit.type}"?${coordsText}`);
      if (confirmed) {
        try {
          const coords = hit.point ? { x: hit.point.x, y: hit.point.y, z: hit.point.z } : null;
          await createBinding(window.bindingModelId, window.bindingSensorId, hit.guid || String(hit.expressId), coords);
          alert("¡Vinculación guardada exitosamente en la BD!");
          window.bindingSensorId = null;
          window.bindingModelId = null;
          if (bimViewerRef.current?.reloadDevices) {
            bimViewerRef.current.reloadDevices();
          }
          setActiveTab('admin');
        } catch (e) {
          console.error(e);
          alert("Hubo un error al guardar la vinculación.");
        }
      }
      return;
    }
    
    // Si ya viene con propiedades completas y punto desde BimViewerFrag
    if (hit.properties && Object.keys(hit.properties).length > 0) {
      setSelectedElement(hit);
      return;
    }

    // Si tenemos el ifcLoader y el modelID podemos consultar data real
    if (bimViewerRef.current && bimViewerRef.current.getIfcLoader) {
      const loader = bimViewerRef.current.getIfcLoader();
      if (loader) {
        const props = await getElementProperties(loader, hit.modelID, hit.expressId);
        if (props) {
          setSelectedElement({
            ...props,
            layer: hit.layer,
            point: hit.point
          });
          return;
        }
      }
    }
    
    // Fallback si no pudimos extraer props
    setSelectedElement({
      expressId: hit.expressId,
      guid: hit.guid || `ID-${hit.expressId}`,
      name: hit.name || `Elemento ${hit.expressId}`,
      type: hit.type || hit.class || 'IfcBuildingElement',
      layer: hit.layer,
      point: hit.point,
      properties: hit.properties || {}
    });
  };

  const handleDeviceClick = (device) => {
    if (bimViewerRef.current?.flyToDevice) {
      bimViewerRef.current.flyToDevice(device.id);
    }
    setSelectedElement({
      expressId: 0,
      guid: device.guid,
      name: device.name,
      type: device.type === 'Solar' ? 'IfcEnergyConversionDevice' : (device.type === 'Red' ? 'IfcFlowController' : 'IfcSensor'),
      layer: `Sensor IoT (${device.type})`,
      properties: {
        "ID Dispositivo": device.id,
        "Tipo de Red": device.type,
        "Lectura Actual": device.value,
        "Estado Operativo": device.status,
        "Descripción": device.desc || 'Nodo IoT Monitoreado en Tiempo Real',
        "Transmisión": "WebSocket Telemetría 1.0 Hz"
      }
    });
  };

  const handleAcknowledgeAllAlarms = () => {
    store.acknowledgeAll();
    setAlarms(store.getAlarms());
  };

  const handleFocusAssetIn3D = (asset) => {
    setActiveTab('monitor-3d');
    setSidebarTab('properties');
    setMobileSidebarOpen(true);
    setSelectedElement({
      expressId: asset.express_id || 0,
      guid: asset.element_guid,
      name: asset.name,
      type: asset.category,
      layer: `Activo BIM (${asset.status})`,
      point: { x: asset.position_x, y: asset.position_y, z: asset.position_z },
      originalPoint: { x: asset.original_position_x, y: asset.original_position_y, z: asset.original_position_z },
      assetData: asset,
      properties: {
        "Nombre Activo": asset.name,
        "Estado": asset.status,
        "Espacio Origen": asset.origin_space,
        "Espacio Actual": asset.current_space,
        "Responsable": asset.assigned_to || "No asignado",
        "Observaciones": asset.notes || "Sin notas",
        "GUID IFC": asset.element_guid,
        "Coordenadas 3D": `X: ${asset.position_x?.toFixed(2)}, Y: ${asset.position_y?.toFixed(2)}, Z: ${asset.position_z?.toFixed(2)}`
      }
    });
    setTimeout(() => {
      if (bimViewerRef.current?.flyToAsset) {
        bimViewerRef.current.flyToAsset(asset.element_guid);
      }
    }, 300);
  };

  // Localizar y volar hacia un activo escaneado por QR (desde cámara o enlace móvil)
  const locateAssetByGuid = async (guid) => {
    if (!guid) return;
    try {
      const asset = await getAsset(guid);
      if (asset) {
        handleFocusAssetIn3D(asset);
        setMobileSidebarOpen(true);
        setQrBannerMsg(`Activo localizado por QR: ${asset.name} (${asset.current_space || 'Campus'})`);
        setTimeout(() => setQrBannerMsg(''), 6000);
        return;
      }
    } catch (e) {
      console.warn('Error buscando activo por GUID:', e);
    }

    // Fallback: Si no está en BD pero existe en el modelo federado
    setActiveTab('monitor-3d');
    setSidebarTab('properties');
    setMobileSidebarOpen(true);
    setSelectedElement({
      expressId: 0,
      guid: guid,
      name: `Activo Detectado por QR (${guid.substring(0, 10)})`,
      type: 'IfcBuildingElement',
      layer: 'Activo BIM',
      properties: {
        "Código GUID": guid,
        "Origen de Consulta": "Escaneo de Código QR Físico"
      }
    });
    setTimeout(() => {
      if (bimViewerRef.current?.flyToAsset) {
        bimViewerRef.current.flyToAsset(guid);
      }
    }, 400);
    setQrBannerMsg(`Código QR detectado: ${guid}`);
    setTimeout(() => setQrBannerMsg(''), 6000);
  };

  // Detección automática al abrir la web desde la cámara de un celular (?asset=GUID)
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const assetParam = urlParams.get('asset') || urlParams.get('asset_id');
    if (assetParam) {
      // Esperar brevemente a que el visor 3D monte sus componentes
      const timer = setTimeout(() => {
        locateAssetByGuid(assetParam);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, []);

  // Limpiar selección espacial al cambiar de pestaña
  useEffect(() => {
    if (activeTab !== 'inventario-ifc') {
      setSelectedSpatialNode(null);
    }
  }, [activeTab]);

  const metrics = latestTelemetry?.metrics;
  const formattedHour = `${Math.floor(simHour).toString().padStart(2, '0')}:${Math.floor((simHour % 1) * 60).toString().padStart(2, '0')}`;

  const renderSidebarContent = () => (
    <div className="flex-1 overflow-hidden flex flex-col">
      {/* Barra superior de pestañas del menú lateral */}
      <div className="bg-surface-alt border-b border-border p-2 flex items-center justify-between gap-1 shrink-0">
        <div className="flex items-center gap-1 bg-surface p-1 rounded-lg border border-border/80 flex-1 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setSidebarTab('properties')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all shrink-0 ${
              sidebarTab === 'properties'
                ? 'bg-uc-blue text-white shadow-xs'
                : 'text-text-secondary hover:text-text hover:bg-surface-alt'
            }`}
            title="Propiedades y Movimiento del Elemento Seleccionado"
          >
            <span className="material-symbols-outlined text-[15px]">inventory_2</span>
            <span>Propiedades</span>
            {selectedElement && (
              <span className={`w-2 h-2 rounded-full ${sidebarTab === 'properties' ? 'bg-cyan-300' : 'bg-uc-blue'} animate-pulse`} />
            )}
          </button>

          <button
            onClick={() => setSidebarTab('telemetry')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all shrink-0 ${
              sidebarTab === 'telemetry'
                ? 'bg-uc-blue text-white shadow-xs'
                : 'text-text-secondary hover:text-text hover:bg-surface-alt'
            }`}
            title="Métricas en vivo y gráficos de energía"
          >
            <span className="material-symbols-outlined text-[15px]">bolt</span>
            <span>Telemetría</span>
          </button>

          <button
            onClick={() => setSidebarTab('devices')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all shrink-0 ${
              sidebarTab === 'devices'
                ? 'bg-uc-blue text-white shadow-xs'
                : 'text-text-secondary hover:text-text hover:bg-surface-alt'
            }`}
            title="Sensores IoT y dispositivos"
          >
            <span className="material-symbols-outlined text-[15px]">sensors</span>
            <span>Dispositivos</span>
          </button>

          <button
            onClick={() => setSidebarTab('layers')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all shrink-0 ${
              sidebarTab === 'layers'
                ? 'bg-uc-blue text-white shadow-xs'
                : 'text-text-secondary hover:text-text hover:bg-surface-alt'
            }`}
            title="Capas del modelo BIM y visibilidad"
          >
            <span className="material-symbols-outlined text-[15px]">layers</span>
            <span>Capas</span>
          </button>
        </div>

        {/* Controles de utilidad: Expandir ancho (solo desktop) */}
        <button
          onClick={() => setSidebarExpanded(!sidebarExpanded)}
          className="hidden md:flex p-1.5 rounded-lg border border-border text-text-secondary hover:text-text hover:bg-surface transition-colors shrink-0 ml-1"
          title={sidebarExpanded ? "Reducir ancho (390px)" : "Expandir ancho (480px)"}
        >
          <span className="material-symbols-outlined text-[16px]">
            {sidebarExpanded ? "close_fullscreen" : "open_in_full"}
          </span>
        </button>
      </div>

      {/* Barra contextual cuando hay elemento seleccionado */}
      {selectedElement && sidebarTab === 'properties' && (
        <div className="bg-cyan-50/70 border-b border-cyan-200/70 px-3 py-1.5 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-1.5 truncate max-w-[230px]">
            <span className="material-symbols-outlined text-[15px] text-cyan-700">target</span>
            <span className="font-semibold text-cyan-900 truncate" title={selectedElement.name}>
              {selectedElement.name || selectedElement.guid}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => {
                bimViewerRef.current?.focusSelection?.();
                setMobileSidebarOpen(false);
              }}
              className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors shadow-2xs"
              title="Enfocar la cámara en este elemento"
            >
              <span className="material-symbols-outlined text-[13px]">filter_center_focus</span>
              <span>Enfocar</span>
            </button>
            <button
              onClick={() => setSelectedElement(null)}
              className="p-1 rounded text-cyan-800 hover:bg-cyan-200/60 transition-colors"
              title="Deseleccionar elemento"
            >
              <span className="material-symbols-outlined text-[14px]">close</span>
            </button>
          </div>
        </div>
      )}

      {/* Contenido de la pestaña activa */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {sidebarTab === 'properties' && (
          <div className="flex-1 overflow-hidden flex flex-col">
            <PropertyPanel 
              selectedElement={selectedElement} 
              onSensorBound={() => bimViewerRef.current?.reloadDevices?.()} 
              bimViewerRef={bimViewerRef}
              onAssetSaved={() => bimViewerRef.current?.reloadAssets?.()}
            />
          </div>
        )}

        {sidebarTab === 'telemetry' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin">
            <TelemetryCards metrics={metrics} onAnalyzeSensor={handleOpenSensorAnalytics} />
            <EnergyChart chartData={chartData} currentHour={simHour} />
          </div>
        )}

        {sidebarTab === 'devices' && (
          <div className="flex-1 overflow-y-auto p-3 scrollbar-thin">
            <DeviceList metrics={metrics} onDeviceClick={handleDeviceClick} onAnalyzeDevice={handleOpenSensorAnalytics} />
          </div>
        )}

        {sidebarTab === 'layers' && (
          <div className="flex-1 overflow-y-auto p-3 scrollbar-thin">
            <LayerManager layers={layers} setLayers={setLayers} />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex flex-col h-screen w-screen bg-surface-alt text-text font-sans overflow-hidden">
      <Header 
        connectionStatus={connectionStatus}
        simMode={simMode}
        setSimMode={setSimMode}
        formattedHour={formattedHour}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenQrScanner={() => setShowQrScanner(true)}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
        alarmCount={alarms.length}
        projects={projectsList}
        activeProjectId={activeProjectId}
        onSelectProject={setActiveProjectId}
      />

      <main className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {activeTab === 'monitor-3d' && (
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden p-0 sm:p-2 md:p-3 gap-0 sm:gap-2 md:gap-3 relative">
            {/* LADO IZQUIERDO: VISOR 3D */}
            <div className="flex-1 flex flex-col min-w-0 bg-surface rounded-none sm:rounded-xl border-0 sm:border sm:border-border shadow-sm overflow-hidden relative">
              <ToolBar3D 
                onCameraView={handleCameraView}
                onFocusSelection={() => bimViewerRef.current?.focusSelection?.()}
                hasSelection={!!selectedElement}
                onSelectRoof={() => bimViewerRef.current?.selectRoof?.()}
                onElevate={(delta) => bimViewerRef.current?.elevateCamera?.(delta)}
                onSelectStorey={(elev) => bimViewerRef.current?.goToElevation?.(elev)}
                storeys={ifcStoreys}
                renderMode={renderMode}
                setRenderMode={setRenderMode}
                simMode={simMode}
                simHour={simHour}
                onHourChange={handleHourSliderChange}
                formattedHour={formattedHour}
                fps={fps}
              />
              
              <div className="flex-1 w-full bg-canvas-3d relative">
                <BimViewer
                  ref={bimViewerRef}
                  selectedElementId={selectedElement?.expressId}
                  onElementSelect={handleElementSelect}
                  activeLayers={layers}
                  simHour={simHour}
                  renderMode={renderMode}
                  activeProjectId={activeProjectId}
                />
              </div>

              {/* Botón flotante / Barra contextual para Mobile */}
              {selectedElement ? (
                <div className="md:hidden absolute bottom-3 left-3 right-3 z-30 bg-white/95 backdrop-blur-md border border-cyan-400 rounded-xl p-2.5 shadow-xl flex items-center justify-between animate-fadeIn">
                  <div 
                    className="flex items-center gap-2 min-w-0 flex-1 mr-2 cursor-pointer" 
                    onClick={() => setMobileSidebarOpen(true)}
                  >
                    <span className="material-symbols-outlined text-cyan-700 text-[18px] shrink-0">target</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-text truncate">{selectedElement.name || selectedElement.guid}</div>
                      <div className="text-[10px] text-cyan-800 font-medium">Toca para abrir propiedades</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => bimViewerRef.current?.focusSelection?.()}
                      className="p-1.5 rounded-lg bg-cyan-600 text-white text-[10px] font-semibold flex items-center gap-1 shadow-2xs"
                      title="Enfocar"
                    >
                      <span className="material-symbols-outlined text-[15px]">filter_center_focus</span>
                    </button>
                    <button
                      onClick={() => setMobileSidebarOpen(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-uc-blue text-white text-[11px] font-semibold flex items-center gap-1 shadow-2xs"
                    >
                      <span className="material-symbols-outlined text-[14px]">tune</span>
                      <span>Panel</span>
                    </button>
                    <button
                      onClick={() => setSelectedElement(null)}
                      className="p-1 text-text-muted hover:text-text"
                    >
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setMobileSidebarOpen(true)}
                  className="md:hidden absolute bottom-3 right-3 z-20 bg-uc-blue/95 hover:bg-uc-blue text-white px-3 py-2 rounded-xl shadow-lg border border-white/20 flex items-center gap-1.5 text-xs font-semibold backdrop-blur-sm active:scale-95 transition-transform"
                >
                  <span className="material-symbols-outlined text-[17px]">tune</span>
                  <span>Panel</span>
                </button>
              )}
            </div>

            {/* LADO DERECHO: MENÚ LATERAL DESKTOP */}
            <div className={`hidden md:flex flex-col min-w-[340px] ${sidebarExpanded ? 'w-[480px]' : 'w-[390px]'} transition-all duration-200 bg-surface rounded-xl border border-border shadow-sm overflow-hidden shrink-0`}>
              {renderSidebarContent()}
            </div>
          </div>
        )}

        {activeTab === 'activos' && (
          <AssetManagement onFocusIn3D={handleFocusAssetIn3D} />
        )}

        {(activeTab === 'analitica' || activeTab === 'historicos') && (
          <div className="flex-1 flex flex-col overflow-hidden bg-slate-50/50">
            {/* Barra de Sub-Navegación Unificada de Analítica & Reportes */}
            <div className="bg-white border-b border-border px-4 py-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 shrink-0 shadow-2xs">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-md bg-blue-50 border border-blue-200 flex items-center justify-center text-uc-blue">
                  <span className="material-symbols-outlined text-[16px]">analytics</span>
                </div>
                <div>
                  <span className="text-xs font-bold text-text">Analítica & Reportes</span>
                  <span className="text-[10px] text-text-muted hidden md:inline ml-2">Monitoreo modular, consultas BI y registro de alarmas</span>
                </div>
              </div>

              <div className="flex items-center bg-surface-alt p-1 rounded-xl border border-border self-stretch sm:self-auto justify-between sm:justify-start">
                <button
                  onClick={() => { setAnaliticaSubTab('widgets'); if (activeTab === 'historicos') setActiveTab('analitica'); }}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    (analiticaSubTab === 'widgets' && activeTab !== 'historicos')
                      ? 'bg-white text-uc-blue shadow-xs font-semibold'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">dashboard</span>
                  <span>Tablero en vivo</span>
                </button>

                <button
                  onClick={() => setAnaliticaSubTab('bi-query')}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    (analiticaSubTab === 'bi-query' || (activeTab === 'historicos' && analiticaSubTab !== 'alarms'))
                      ? 'bg-white text-uc-blue shadow-xs font-semibold'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">table_chart</span>
                  <span>Consultas BI</span>
                </button>

                <button
                  onClick={() => setAnaliticaSubTab('alarms')}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    analiticaSubTab === 'alarms'
                      ? 'bg-white text-uc-blue shadow-xs font-semibold'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">warning</span>
                  <span>Alarmas ({alarms.length})</span>
                </button>

                <button
                  onClick={() => setAnaliticaSubTab('datalake')}
                  className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    analiticaSubTab === 'datalake'
                      ? 'bg-white text-uc-blue shadow-xs font-semibold'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">database</span>
                  <span>Data Lake & MLOps</span>
                </button>
              </div>
            </div>

            {/* Contenido dinámico según la vista seleccionada */}
            <div className="flex-1 overflow-y-auto">
              {analiticaSubTab === 'datalake' ? (
                <DataLakehouseView />
              ) : (activeTab === 'historicos' ? analiticaSubTab === 'alarms' : analiticaSubTab === 'alarms') ? (
                <HistoricosBI initialSubTab="alarms" alarms={alarms} onAcknowledgeAll={handleAcknowledgeAllAlarms} />
              ) : (activeTab === 'historicos' || analiticaSubTab === 'bi-query') ? (
                <HistoricosBI initialSubTab="bi-query" alarms={alarms} onAcknowledgeAll={handleAcknowledgeAllAlarms} />
              ) : (
                <Analitica chartData={chartData} metrics={metrics} history={store.getHistory()} initialFocus={analyticsFocus} />
              )}
            </div>
          </div>
        )}
        
        {activeTab === 'inventario-ifc' && (
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
            {/* Mobile Tab Switcher */}
            <div className="md:hidden flex items-center bg-surface-alt border-b border-border p-1.5 shrink-0">
              <button
                onClick={() => setMobileIfcView('tree')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors ${
                  mobileIfcView === 'tree' ? 'bg-uc-blue text-white shadow-xs' : 'text-text-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">account_tree</span>
                <span>Árbol Jerárquico</span>
              </button>
              <button
                onClick={() => setMobileIfcView('inventory')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1 transition-colors ${
                  mobileIfcView === 'inventory' ? 'bg-uc-blue text-white shadow-xs' : 'text-text-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">inventory_2</span>
                <span>Inventario {selectedSpatialNode ? `(${selectedSpatialNode.name})` : ''}</span>
              </button>
            </div>

            <div className={`${mobileIfcView === 'tree' ? 'flex' : 'hidden'} md:flex flex-col w-full md:w-80 shrink-0 h-full border-r border-border overflow-hidden`}>
              <SpatialTree 
                modelId={activeProjectId}
                spatialTree={spatialTree} 
                selectedNode={selectedSpatialNode}
                onNodeClick={(node) => {
                  setSelectedSpatialNode(node);
                  setMobileIfcView('inventory');
                }} 
              />
            </div>

            <div className={`${mobileIfcView === 'inventory' ? 'flex' : 'hidden'} md:flex flex-1 flex-col h-full overflow-hidden`}>
              <SemanticInventory 
                modelId={activeProjectId}
                selectedSpatialNode={selectedSpatialNode}
                onClearSelection={() => setSelectedSpatialNode(null)}
                onFocusIn3D={(item) => handleFocusAssetIn3D(item)}
              />
            </div>
          </div>
        )}

        {/* Mobile Sidebar Bottom Sheet */}
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 md:hidden bg-black/60 backdrop-blur-xs flex flex-col justify-end animate-fadeIn">
            <div className="bg-surface w-full h-[85vh] max-h-[85vh] rounded-t-2xl flex flex-col overflow-hidden shadow-2xl animate-slideUp border-t border-border">
              <div className="p-3 bg-surface-alt border-b border-border flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-uc-blue text-[20px]">tune</span>
                  <span className="font-bold text-xs text-text">Panel del Gemelo Digital</span>
                </div>
                <button 
                  onClick={() => setMobileSidebarOpen(false)}
                  className="w-7 h-7 rounded-lg bg-white border border-border flex items-center justify-center text-text hover:bg-surface-alt"
                  title="Cerrar panel"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
              <div className="flex-1 overflow-hidden flex flex-col">
                {renderSidebarContent()}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'admin' && (
          <AdminPortal 
            activeProjectId={activeProjectId}
            initialMenu={adminInitialMenu}
            onOpenDataLake={() => {
              setActiveTab('analitica');
              setAnaliticaSubTab('datalake');
            }}
            onSelectModelFor3D={(modelId) => {
              setActiveProjectId(modelId);
              setActiveTab('monitor-3d');
            }}
          />
        )}
      </main>

      <CommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        sensors={paletteSensors}
        onOpenQrScanner={() => setShowQrScanner(true)}
        onAnalyzeSensor={handleOpenSensorAnalytics}
        onNavigate={(tab, subTab = null, adminMenu = null) => {
          setActiveTab(tab);
          if (subTab) setAnaliticaSubTab(subTab);
          if (adminMenu) setAdminInitialMenu(adminMenu);
        }}
      />

      {/* Banner flotante de activo localizado por QR */}
      {qrBannerMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-uc-blue text-white px-4 py-2.5 rounded-xl shadow-2xl border border-white/20 backdrop-blur-md flex items-center gap-2.5 text-xs font-semibold animate-fadeIn">
          <span className="material-symbols-outlined text-[18px] text-cyan-300 animate-pulse">qr_code_scanner</span>
          <span>{qrBannerMsg}</span>
          <button 
            type="button" 
            onClick={() => setQrBannerMsg('')} 
            className="ml-2 w-5 h-5 rounded-full hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white"
          >
            <span className="material-symbols-outlined text-[14px]">close</span>
          </button>
        </div>
      )}

      {/* Modal de escaneo QR físico con cámara */}
      {showQrScanner && (
        <QrScannerModal
          onAssetDetected={(guid) => locateAssetByGuid(guid)}
          onClose={() => setShowQrScanner(false)}
        />
      )}
    </div>
  );
}

