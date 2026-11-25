import React, { useState, useEffect, useMemo } from 'react';
import { 
  Upload, Database, Settings, Link as LinkIcon, Plus, Trash2, HardDrive, 
  Loader, Edit3, Wifi, Globe, RefreshCw, Cpu, Code2, Check, Copy, ChevronDown, ChevronUp,
  Sparkles, ShieldCheck, Key, Zap, Layers, UploadCloud, Eye, Download, AlertCircle, 
  CheckCircle2, Info, ArrowRight, FileCode, Clock, Search, Filter, X, Play, Sliders,
  Send, ExternalLink, Activity, HelpCircle, CheckCircle, Radio
} from 'lucide-react';
import DeviceDiscoveryWizard from './DeviceDiscoveryWizard';
import RulesView from './RulesView';
import { normalizeCommands, normalizeCommand } from '../../utils/commandHelper';
import { 
  fetchModels, uploadModel, deleteModel, reconvertModel,
  fetchSensors, createSensor, deleteSensor, updateSensor, patchSensorStatus,
  fetchBindings, createBinding, deleteBinding, deleteAllSensors,
  ingestUniversalTelemetry 
} from '../../services/api';

export default function AdminPortal({ onSelectModelFor3D, activeProjectId, initialMenu = 'models', onOpenDataLake }) {
  const [activeMenu, setActiveMenu] = useState(initialMenu || 'models');

  useEffect(() => {
    if (initialMenu) setActiveMenu(initialMenu);
  }, [initialMenu]);
  
  return (
    <div className="flex h-full w-full bg-surface-alt">
      {/* Sidebar Admin */}
      <div className="w-64 bg-white border-r border-border flex flex-col">
        <div className="p-4 border-b border-border bg-uc-blue text-white">
          <h2 className="font-bold text-lg flex items-center gap-2">
            <Settings size={20} /> Panel Admin
          </h2>
        </div>
        
        <nav className="flex-1 p-2 space-y-1">
          <button 
            onClick={() => setActiveMenu('models')}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer ${activeMenu === 'models' ? 'bg-uc-blue/10 text-uc-blue font-medium' : 'text-text-secondary hover:bg-surface-alt'}`}
          >
            <HardDrive size={18} /> Modelos y Conversión
          </button>
          
          <button 
            onClick={() => setActiveMenu('sensors')}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer ${activeMenu === 'sensors' ? 'bg-uc-blue/10 text-uc-blue font-medium' : 'text-text-secondary hover:bg-surface-alt'}`}
          >
            <Database size={18} /> Configuración IoT & Sensores
          </button>
          
          <button 
            onClick={() => setActiveMenu('rules')}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer ${activeMenu === 'rules' ? 'bg-uc-blue/10 text-uc-blue font-medium' : 'text-text-secondary hover:bg-surface-alt'}`}
          >
            <Zap size={18} className="text-amber-500 fill-amber-400" /> Reglas y Automatizaciones
          </button>

          <button 
            onClick={() => setActiveMenu('bindings')}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-md transition-colors cursor-pointer ${activeMenu === 'bindings' ? 'bg-uc-blue/10 text-uc-blue font-medium' : 'text-text-secondary hover:bg-surface-alt'}`}
          >
            <LinkIcon size={18} /> Vinculación (Live Binding)
          </button>

          {onOpenDataLake && (
            <div className="pt-3 mt-3 border-t border-border">
              <button
                type="button"
                onClick={onOpenDataLake}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs font-medium text-text-secondary hover:text-uc-blue hover:bg-surface-alt transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2"><Layers size={15} /> Data Lake & MLOps</span>
                <ExternalLink size={13} />
              </button>
            </div>
          )}
        </nav>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-6 overflow-y-auto">
        {activeMenu === 'models' && <ModelsView onSelectModelFor3D={onSelectModelFor3D} activeProjectId={activeProjectId} />}
        {activeMenu === 'sensors' && <SensorsView onSelectModelFor3D={onSelectModelFor3D} />}
        {activeMenu === 'rules' && <RulesView />}
        {activeMenu === 'bindings' && <BindingsView onSelectModelFor3D={onSelectModelFor3D} />}
      </div>
    </div>
  );
}

function ModelsView({ onSelectModelFor3D, activeProjectId }) {
  const [models, setModels] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState(0); // 0: idle, 1: transfer, 2: compiling, 3: parsing, 4: done
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [reconvertingId, setReconvertingId] = useState(null);
  const [notification, setNotification] = useState(null);

  useEffect(() => { loadModels(); }, []);

  const loadModels = async () => {
    try {
      const data = await fetchModels();
      setModels(data || []);
    } catch (e) {
      console.error(e);
    }
  };

  const handleFileSelect = (selectedFile) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    if (!name.trim()) {
      const cleanName = selectedFile.name.replace(/\.(ifc|frag)$/i, '').replace(/[_-]/g, ' ');
      setName(cleanName);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const dropped = e.dataTransfer.files[0];
      if (dropped.name.endsWith('.ifc') || dropped.name.endsWith('.frag')) {
        handleFileSelect(dropped);
      } else {
        setNotification({ type: 'error', message: 'Formato no soportado. Debe ser un archivo .ifc o .frag' });
      }
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file || !name) return;
    setUploading(true);
    setUploadStep(1);

    // Progreso simulado para las fases de compilación WebAssembly en el servidor
    const stepTimer1 = setTimeout(() => setUploadStep(2), 1200);
    const stepTimer2 = setTimeout(() => setUploadStep(3), 3500);

    try {
      await uploadModel(name, file);
      setUploadStep(4);
      setNotification({
        type: 'success',
        message: `Modelo "${name}" subido y compilado a .frag exitosamente.`
      });
      setFile(null);
      setName('');
      await loadModels();
      setTimeout(() => setUploadStep(0), 4000);
    } catch (e) {
      console.error(e);
      setNotification({
        type: 'error',
        message: e.message || 'Error durante la subida o compilación del modelo'
      });
      setUploadStep(0);
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setUploading(false);
    }
  };

  const handleReconvert = async (id, modelName) => {
    setReconvertingId(id);
    try {
      const res = await reconvertModel(id);
      setNotification({
        type: 'success',
        message: `Modelo "${modelName}" re-compilado a .frag en ${res.elapsed_seconds}s (${res.frag_size_mb} MB).`
      });
      await loadModels();
    } catch (err) {
      setNotification({
        type: 'error',
        message: err.message || 'Error re-compilando modelo a .frag'
      });
    } finally {
      setReconvertingId(null);
    }
  };

  const handleDelete = async (id, modelName) => {
    if (!confirm(`¿Seguro que deseas eliminar el modelo "${modelName}"? Se borrarán sus archivos IFC y FRAG de disco.`)) return;
    try {
      await deleteModel(id);
      setNotification({ type: 'success', message: `Modelo "${modelName}" eliminado.` });
      await loadModels();
    } catch (e) {
      console.error(e);
      setNotification({ type: 'error', message: 'Error eliminando el modelo' });
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
        <div>
          <h3 className="text-xl font-bold text-uc-blue flex items-center gap-2">
            <HardDrive size={22} />
            <span>Gestión de Modelos BIM & Conversión (.frag)</span>
          </h3>
          <p className="text-xs text-text-secondary mt-0.5">
            Carga de modelos arquitectónicos IFC (ISO 16739), compilación automática a fragmentos binarios Three.js y control de versiones.
          </p>
        </div>
        <button
          onClick={loadModels}
          className="px-3 py-1.5 bg-surface-alt hover:bg-slate-100 text-text-muted hover:text-text border border-border rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
          title="Refrescar lista"
        >
          <RefreshCw size={13} />
          <span>Refrescar</span>
        </button>
      </div>

      {/* Notificación Toast */}
      {notification && (
        <div className={`p-4 rounded-xl border flex items-center justify-between gap-3 animate-fadeIn ${
          notification.type === 'success' 
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900' 
            : 'bg-rose-50 border-rose-200 text-rose-900'
        }`}>
          <div className="flex items-center gap-2 text-xs font-semibold">
            {notification.type === 'success' ? <CheckCircle2 size={16} className="text-emerald-600" /> : <AlertCircle size={16} className="text-rose-600" />}
            <span>{notification.message}</span>
          </div>
          <button onClick={() => setNotification(null)} className="text-xs opacity-60 hover:opacity-100 font-bold px-1">✕</button>
        </div>
      )}

      {/* Zona de Subida y Conversión (Drag & Drop) */}
      <div className="bg-white p-5 rounded-2xl border border-border shadow-xs space-y-4">
        <h4 className="font-bold text-sm text-text flex items-center gap-2">
          <UploadCloud size={18} className="text-uc-blue" />
          <span>Subir o Actualizar Modelo Arquitectónico (.ifc o .frag)</span>
        </h4>

        <form onSubmit={handleUpload} className="space-y-4">
          <div 
            onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all cursor-pointer ${
              isDragOver 
                ? 'border-uc-blue bg-blue-50/50 scale-[1.01]' 
                : file 
                  ? 'border-emerald-300 bg-emerald-50/30' 
                  : 'border-border hover:border-slate-300 hover:bg-surface-alt/50'
            }`}
            onClick={() => document.getElementById('ifc-file-input').click()}
          >
            <input 
              id="ifc-file-input"
              type="file" 
              accept=".ifc,.frag"
              className="hidden"
              onChange={e => handleFileSelect(e.target.files[0])} 
            />

            <div className="flex flex-col items-center justify-center space-y-2">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${
                file ? 'bg-emerald-100 text-emerald-700' : 'bg-surface-alt text-slate-400'
              }`}>
                {file ? <FileCode size={26} /> : <UploadCloud size={26} />}
              </div>

              {file ? (
                <div>
                  <div className="text-xs font-bold text-text flex items-center justify-center gap-1.5">
                    <span>{file.name}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                      {(file.size / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  </div>
                  <p className="text-[11px] text-text-muted mt-1">
                    Haz clic o arrastra otro archivo para cambiarlo
                  </p>
                </div>
              ) : (
                <div>
                  <div className="text-xs font-bold text-text">
                    Arrastra tu archivo <span className="font-mono text-uc-blue">.ifc</span> o <span className="font-mono text-indigo-600">.frag</span> aquí
                  </div>
                  <p className="text-[11px] text-text-muted mt-0.5">
                    o haz clic para examinar desde tu equipo (Revit, ArchiCAD, FreeCAD)
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-end gap-3">
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-text mb-1">
                Nombre del Edificio / Identificador de Versión:
              </label>
              <input 
                type="text" 
                required
                placeholder="Ej. Facultad de Arquitectura - Actualización 2026"
                className="w-full bg-surface-alt border border-border rounded-xl px-3.5 py-2 text-xs font-medium text-text focus:outline-none focus:border-uc-blue focus:bg-white transition-all"
                value={name} 
                onChange={e => setName(e.target.value)} 
              />
            </div>

            <button 
              type="submit" 
              disabled={uploading || !file || !name.trim()}
              className="w-full sm:w-auto px-5 py-2.5 bg-uc-blue hover:bg-uc-blue-dark text-white rounded-xl text-xs font-bold shadow-xs transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {uploading ? <Loader size={15} className="animate-spin" /> : <Upload size={15} />} 
              <span>{uploading ? 'Compilando Geometrías...' : 'Subir y Compilar a .frag'}</span>
            </button>
          </div>
        </form>

        {/* Stepper visual durante la subida/conversión */}
        {uploadStep > 0 && (
          <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-3 animate-fadeIn">
            <div className="flex items-center justify-between text-xs font-bold text-uc-blue">
              <span>Procesando Modelo BIM (Pipeline Automatizado)</span>
              <span>Paso {uploadStep} de 4</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px]">
              <div className={`p-2 rounded-lg border flex items-center gap-2 ${
                uploadStep >= 1 ? 'bg-white border-blue-300 text-blue-900 font-semibold' : 'opacity-50 border-transparent'
              }`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${
                  uploadStep > 1 ? 'bg-emerald-600 text-white' : 'bg-uc-blue text-white'
                }`}>{uploadStep > 1 ? '✓' : '1'}</span>
                <span>Transferencia</span>
              </div>

              <div className={`p-2 rounded-lg border flex items-center gap-2 ${
                uploadStep >= 2 ? 'bg-white border-blue-300 text-blue-900 font-semibold' : 'opacity-50 border-transparent'
              }`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${
                  uploadStep > 2 ? 'bg-emerald-600 text-white' : uploadStep === 2 ? 'bg-uc-blue text-white animate-pulse' : 'bg-slate-300 text-white'
                }`}>{uploadStep > 2 ? '✓' : '2'}</span>
                <span>Compilación .frag</span>
              </div>

              <div className={`p-2 rounded-lg border flex items-center gap-2 ${
                uploadStep >= 3 ? 'bg-white border-blue-300 text-blue-900 font-semibold' : 'opacity-50 border-transparent'
              }`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${
                  uploadStep > 3 ? 'bg-emerald-600 text-white' : uploadStep === 3 ? 'bg-uc-blue text-white animate-pulse' : 'bg-slate-300 text-white'
                }`}>{uploadStep > 3 ? '✓' : '3'}</span>
                <span>Extracción Espacial</span>
              </div>

              <div className={`p-2 rounded-lg border flex items-center gap-2 ${
                uploadStep >= 4 ? 'bg-white border-emerald-300 text-emerald-900 font-bold' : 'opacity-50 border-transparent'
              }`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${
                  uploadStep === 4 ? 'bg-emerald-600 text-white' : 'bg-slate-300 text-white'
                }`}>{uploadStep === 4 ? '✓' : '4'}</span>
                <span>Listo para 3D</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Catálogo de Modelos Registrados */}
      <div className="space-y-3">
        <h4 className="font-bold text-xs text-text uppercase tracking-wider flex items-center gap-2">
          <Layers size={14} className="text-uc-blue" />
          <span>Modelos Registrados en la Base de Datos ({models.length})</span>
        </h4>

        {models.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-border text-text-muted text-xs">
            No hay modelos cargados todavía. Sube el primer archivo IFC en el recuadro superior.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {models.map(m => {
              const isActive = activeProjectId === m.id || (!activeProjectId && models[0]?.id === m.id);
              const isReconverting = reconvertingId === m.id;

              return (
                <div 
                  key={m.id} 
                  className={`bg-white rounded-2xl border p-4 shadow-xs transition-all ${
                    isActive 
                      ? 'border-emerald-400 ring-2 ring-emerald-100' 
                      : 'border-border hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
                    <div className="flex items-start sm:items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-surface-alt text-slate-500'
                      }`}>
                        <HardDrive size={20} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h5 className="font-bold text-sm text-text">{m.name}</h5>
                          {isActive && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1 font-mono">
                              ⭐ Activo en Monitor 3D
                            </span>
                          )}
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-alt text-text-muted border border-border">
                            ID: {String(m.id).substring(0, 8)}...
                          </span>
                        </div>
                        <div className="text-xs text-text-muted mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>Archivo: <b className="text-slate-700">{m.description || 'IFC'}</b></span>
                          <span>•</span>
                          <span>Subido el: {m.upload_date ? new Date(m.upload_date).toLocaleDateString() : '--'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Métricas de Compresión & Estado */}
                    <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto justify-start lg:justify-end">
                      <div className="flex items-center gap-3 bg-surface-alt px-3 py-1.5 rounded-xl border border-border text-xs font-mono">
                        <div>
                          <span className="text-[10px] text-text-muted block">IFC Original</span>
                          <span className="font-bold text-slate-800">{m.ifc_size_mb ? `${m.ifc_size_mb} MB` : '--'}</span>
                        </div>
                        <ArrowRight size={12} className="text-slate-400 mt-2" />
                        <div>
                          <span className="text-[10px] text-text-muted block">Binario .frag</span>
                          <span className="font-bold text-indigo-700">{m.frag_size_mb ? `${m.frag_size_mb} MB` : '--'}</span>
                        </div>
                        {m.compression_pct && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 ml-1">
                            -{m.compression_pct}%
                          </span>
                        )}
                      </div>

                      {/* Botón Cargar en 3D */}
                      {onSelectModelFor3D && (
                        <button
                          onClick={() => onSelectModelFor3D(m.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                            isActive 
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                              : 'bg-uc-blue text-white hover:bg-uc-blue-dark shadow-2xs'
                          }`}
                        >
                          <Eye size={13} />
                          <span>{isActive ? 'Viendo en 3D' : 'Ver en Monitor 3D'}</span>
                        </button>
                      )}

                      {/* Botón Re-compilar */}
                      <button
                        onClick={() => handleReconvert(m.id, m.name)}
                        disabled={isReconverting}
                        title="Re-compilar archivo IFC a fragmentos .frag"
                        className="p-2 bg-surface-alt hover:bg-indigo-50 text-indigo-700 border border-border rounded-xl text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw size={14} className={isReconverting ? "animate-spin" : ""} />
                      </button>

                      {/* Botón Descargar Frag */}
                      {m.frag_file_path && (
                        <a
                          href={`/${m.frag_file_path}`}
                          download
                          title="Descargar binario .frag para respaldo"
                          className="p-2 bg-surface-alt hover:bg-slate-100 text-slate-700 border border-border rounded-xl text-xs font-semibold transition cursor-pointer"
                        >
                          <Download size={14} />
                        </a>
                      )}

                      {/* Botón Eliminar */}
                      <button 
                        onClick={() => handleDelete(m.id, m.name)} 
                        title="Eliminar modelo y archivos"
                        className="p-2 bg-surface-alt hover:bg-rose-50 text-text-muted hover:text-rose-600 border border-border rounded-xl transition cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Nota Informativa sobre Preservación Open-BIM */}
      <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-4 flex items-start gap-3 text-xs">
        <Info size={18} className="text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <h5 className="font-bold text-indigo-950 mb-0.5">Garantía de Continuidad Open-BIM (ISO 16739)</h5>
          <p className="text-indigo-900/90 leading-relaxed">
            Cuando actualizas un archivo IFC exportado desde Autodesk Revit o ArchiCAD, las vinculaciones de sensores existentes se conservan automáticamente gracias a los <b>GlobalIds (GUIDs inmutables de 22 caracteres)</b> de cada aula y elemento. No necesitas volver a vincular tus sensores manualmente si los espacios conservan su identidad en el diseño.
          </p>
        </div>
      </div>
    </div>
  );
}


function SensorsView({ onSelectModelFor3D }) {
  const [sensors, setSensors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterProtocol, setFilterProtocol] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterRole, setFilterRole] = useState('ALL');
  const [showWizard, setShowWizard] = useState(false);
  const [showGuideFor, setShowGuideFor] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [notification, setNotification] = useState(null);

  // Modal de Edición Completa
  const [editingSensor, setEditingSensor] = useState(null);
  const [editTab, setEditTab] = useState('general'); // 'general', 'protocol', 'metrics', 'actuator'
  const [editFormData, setEditFormData] = useState({});
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Modal de Inyección de Telemetría de Prueba (Diagnóstico / Ping)
  const [testingSensor, setTestingSensor] = useState(null);
  const [testMetrics, setTestMetrics] = useState({});
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const [newCtrl, setNewCtrl] = useState({
    name: '',
    method: '',
    type: 'boolean',
    on_value: true,
    off_value: false,
    min: 0,
    max: 100,
    step: 1,
    unit: '%',
    trigger_value: true,
    options_str: 'AUTO, ECO, MANUAL, OFF'
  });

  useEffect(() => { loadSensors(); }, []);

  const showToast = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3500);
  };

  const loadSensors = async () => {
    setLoading(true);
    try {
      const data = await fetchSensors();
      setSensors(data || []);
    } catch(e) {
      console.error(e);
      showToast('Error cargando catálogo de sensores', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id, code) => {
    if (!confirm(`¿Eliminar el dispositivo "${code}" y todas sus vinculaciones BIM de la plataforma?`)) return;
    try {
      await deleteSensor(id);
      showToast(`Sensor ${code} eliminado exitosamente`);
      await loadSensors();
    } catch (e) {
      console.error(e);
      showToast("Error eliminando sensor: " + e.message, 'error');
    }
  };

  const handleDeleteAll = async () => {
    if (!confirm("ADVERTENCIA CRÍTICA: ¿Eliminar TODOS los sensores, vínculos BIM e históricos? Esta acción dejará la base de datos limpia.")) return;
    try {
      await deleteAllSensors();
      showToast('Todos los sensores y vínculos han sido eliminados');
      await loadSensors();
    } catch (e) {
      showToast("Error eliminando sensores: " + e.message, 'error');
    }
  };

  const handleToggleStatus = async (sensor) => {
    try {
      const isOff = sensor.status === 'DESHABILITADO' || sensor.status === 'INACTIVO';
      const nextStatus = isOff ? 'ACTIVO' : 'DESHABILITADO';
      await patchSensorStatus(sensor.id, nextStatus);
      showToast(`Estado de ${sensor.sensor_code} cambiado a ${nextStatus}`);
      await loadSensors();
    } catch (e) {
      console.error(e);
      showToast("Error actualizando estado del sensor: " + e.message, 'error');
    }
  };

  // Apertura Modal de Edición
  const openEditModal = (sensor) => {
    setEditingSensor(sensor);
    setEditTab('general');
    const controls = normalizeCommands(sensor.supported_commands);

    setEditFormData({
      sensor_code: sensor.sensor_code,
      type: sensor.type,
      description: sensor.description || '',
      status: sensor.status || 'ACTIVO',
      unit: sensor.unit || '°C',
      protocol: sensor.protocol || 'MQTT',
      endpoint: sensor.endpoint || 'broker.hivemq.com',
      port: sensor.port || 1883,
      topic_or_path: sensor.topic_or_path || `ucuenca/bim-iot/telemetry/${sensor.sensor_code}`,
      json_path: sensor.json_path || 'metrics',
      poll_interval: sensor.poll_interval || 5,
      use_tls: sensor.use_tls || false,
      username_or_token: sensor.username_or_token || '',
      password: sensor.password || '',
      device_id: sensor.device_id || '',
      selected_keys_str: Array.isArray(sensor.selected_keys) ? sensor.selected_keys.join(', ') : 'temperature, humidity, occupancy',
      is_actuator: Boolean(sensor.is_actuator),
      command_topic: sensor.command_topic || `ucuenca/bim-iot/commands/${sensor.sensor_code}`,
      actuatorControls: controls
    });

    setNewCtrl({
      name: '',
      method: '',
      type: 'boolean',
      on_value: true,
      off_value: false,
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      trigger_value: true,
      options_str: 'AUTO, ECO, MANUAL, OFF'
    });
  };

  const handleAddControl = () => {
    const rawMethod = newCtrl.method.trim();
    if (!rawMethod) {
      alert("Por favor ingresa al menos el método MQTT para el control (ej. setLight1)");
      return;
    }
    const cleanName = newCtrl.name.trim() || rawMethod;
    const item = {
      id: `ctrl_${Date.now()}`,
      name: cleanName,
      method: rawMethod,
      type: newCtrl.type,
      on_value: newCtrl.on_value,
      off_value: newCtrl.off_value,
      min: Number(newCtrl.min) || 0,
      max: Number(newCtrl.max) || 100,
      step: Number(newCtrl.step) || 1,
      unit: newCtrl.unit || '',
      trigger_value: newCtrl.trigger_value,
      options: (newCtrl.options_str || '').split(',').map(s => s.trim()).filter(Boolean)
    };

    setEditFormData(prev => ({
      ...prev,
      actuatorControls: [...(prev.actuatorControls || []), item]
    }));

    setNewCtrl({
      name: '',
      method: '',
      type: 'boolean',
      on_value: true,
      off_value: false,
      min: 0,
      max: 100,
      step: 1,
      unit: '%',
      trigger_value: true,
      options_str: 'AUTO, ECO, MANUAL, OFF'
    });
  };

  const handleRemoveControl = (idxToRemove) => {
    setEditFormData(prev => ({
      ...prev,
      actuatorControls: (prev.actuatorControls || []).filter((_, idx) => idx !== idxToRemove)
    }));
  };

  const openTestModal = (sensor) => {
    setTestingSensor(sensor);
    setTestResult(null);
    const initial = {};
    const keys = Array.isArray(sensor.selected_keys) && sensor.selected_keys.length > 0
      ? sensor.selected_keys
      : ['temperature', 'humidity', 'occupancy'];

    keys.forEach(k => {
      const lower = k.toLowerCase();
      if (lower.includes('temp')) initial[k] = 24.5;
      else if (lower.includes('hum')) initial[k] = 62.0;
      else if (lower.includes('occ')) initial[k] = 4;
      else if (lower.includes('co2')) initial[k] = 650;
      else if (lower.includes('lux')) initial[k] = 350;
      else if (lower.includes('status') || lower.includes('state') || lower.includes('alarm')) initial[k] = false;
      else initial[k] = 10;
    });
    setTestMetrics(initial);
  };

  const handleSendTest = async () => {
    if (!testingSensor) return;
    setIsSendingTest(true);
    setTestResult(null);
    try {
      const metricsPayload = {};
      const statesPayload = {};
      Object.entries(testMetrics).forEach(([k, v]) => {
        if (typeof v === 'boolean') {
          statesPayload[k] = v;
        } else {
          metricsPayload[k] = Number(v) !== undefined && !isNaN(Number(v)) ? Number(v) : v;
        }
      });
      await ingestUniversalTelemetry(testingSensor.sensor_code, metricsPayload, statesPayload);
      setTestResult({ success: true, message: `¡Telemetría inyectada exitosamente para ${testingSensor.sensor_code}!` });
      showToast(`Telemetría inyectada a ${testingSensor.sensor_code}`);
    } catch(err) {
      setTestResult({ success: false, message: `Error enviando prueba: ${err.message}` });
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingSensor) return;
    setIsSavingEdit(true);
    try {
      const parsedKeys = editFormData.selected_keys_str
        ? editFormData.selected_keys_str.split(',').map(k => k.trim()).filter(Boolean)
        : ['temperature', 'humidity'];

      const config = {
        status: editFormData.status || 'ACTIVO',
        protocol: editFormData.protocol,
        endpoint: editFormData.endpoint,
        port: parseInt(editFormData.port) || 1883,
        topic_or_path: editFormData.topic_or_path,
        unit: editFormData.unit,
        json_path: editFormData.json_path,
        poll_interval: parseInt(editFormData.poll_interval) || 5,
        use_tls: editFormData.use_tls || false,
        username_or_token: editFormData.username_or_token || null,
        password: editFormData.password || null,
        device_id: editFormData.device_id || null,
        selected_keys: parsedKeys,
        is_actuator: Boolean(editFormData.is_actuator),
        command_topic: editFormData.command_topic || (editFormData.is_actuator ? `ucuenca/bim-iot/commands/${editFormData.sensor_code}` : null),
        supported_commands: editFormData.actuatorControls || []
      };

      await updateSensor(editingSensor.id, editFormData.sensor_code, editFormData.type, editFormData.description, config);
      showToast(`Dispositivo "${editFormData.sensor_code}" actualizado exitosamente`);
      setEditingSensor(null);
      await loadSensors();
    } catch(e) {
      console.error(e);
      showToast("Error guardando cambios: " + e.message, 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Filtrado de Sensores
  const filteredSensors = useMemo(() => {
    return sensors.filter(s => {
      const matchesSearch = !searchQuery.trim() || 
        (s.sensor_code && s.sensor_code.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.description && s.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.type && s.type.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s.topic_or_path && s.topic_or_path.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesProtocol = filterProtocol === 'ALL' || s.protocol === filterProtocol;
      const matchesStatus = filterStatus === 'ALL' || s.status === filterStatus;
      const matchesRole = filterRole === 'ALL' || 
        (filterRole === 'ACTUATOR' && s.is_actuator) || 
        (filterRole === 'SENSOR' && !s.is_actuator);

      return matchesSearch && matchesProtocol && matchesStatus && matchesRole;
    });
  }, [sensors, searchQuery, filterProtocol, filterStatus, filterRole]);

  // KPIs
  const totalSensors = sensors.length;
  const activeCount = sensors.filter(s => s.status === 'ACTIVO').length;
  const actuatorCount = sensors.filter(s => s.is_actuator).length;
  const uniqueProtocols = Array.from(new Set(sensors.map(s => s.protocol || 'MQTT')));

  const renderProtocolBadge = (protocol, s = null) => {
    return (
      <div className="flex items-center gap-1.5 flex-wrap">
        {protocol === 'THINGSBOARD' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Globe size={11} /> ThingsBoard TLS
          </span>
        )}
        {protocol === 'MQTT' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Wifi size={11} /> MQTT Sub
          </span>
        )}
        {protocol === 'HTTP_WEBHOOK' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <Globe size={11} /> HTTP Push
          </span>
        )}
        {protocol === 'HTTP_POLL' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <RefreshCw size={11} /> HTTP Poll
          </span>
        )}
        {protocol === 'SIMULATED' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <Cpu size={11} /> Simulado
          </span>
        )}
        {(s?.use_tls || protocol === 'THINGSBOARD') && (
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <ShieldCheck size={10} /> TLS
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Toast Notificación */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xl border flex items-center gap-2 transition-all ${
          notification.type === 'error' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
        }`}>
          {notification.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Cabecera Principal */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="text-xl font-bold text-uc-blue flex items-center gap-2">
            <Database size={22} className="text-uc-blue" />
            Gestión de Dispositivos & Nodos IoT
          </h3>
          <p className="text-xs text-text-secondary mt-1 max-w-2xl">
            Inventario unificado de nodos físicos y actuadores. Conecta nuevos dispositivos mediante autodescubrimiento o MQTT directo, prueba su ingesta y monitorea su salud.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={loadSensors}
            title="Recargar catálogo de sensores"
            className="p-2 border border-border bg-white text-text-secondary hover:text-text rounded-xl text-xs font-semibold hover:bg-surface-alt transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => setShowWizard(!showWizard)}
            className="bg-gradient-to-r from-uc-blue to-blue-700 hover:from-blue-800 hover:to-blue-900 text-white px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition shrink-0 cursor-pointer"
          >
            <Sparkles size={16} className="text-amber-300" />
            {showWizard ? 'Cerrar Asistente' : '+ Conectar Nuevo Dispositivo IoT'}
          </button>
        </div>
      </div>

      {/* Tarjetas KPI de Estado IoT */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-uc-blue shrink-0">
            <Database size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Total Dispositivos</span>
            <div className="text-2xl font-bold text-text mt-0.5">{totalSensors}</div>
            <span className="text-[10px] text-text-muted">Nodos registrados en BD</span>
          </div>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
            <Activity size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Nodos Activos</span>
            <div className="text-2xl font-bold text-emerald-700 mt-0.5">{activeCount}</div>
            <span className="text-[10px] text-emerald-600 font-medium">{totalSensors > 0 ? Math.round((activeCount / totalSensors) * 100) : 0}% en línea</span>
          </div>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
            <Zap size={20} className="fill-amber-400" />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Actuadores / Telemando</span>
            <div className="text-2xl font-bold text-amber-700 mt-0.5">{actuatorCount}</div>
            <span className="text-[10px] text-text-muted">Con downlink bidireccional</span>
          </div>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 shrink-0">
            <Wifi size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Protocolos Activos</span>
            <div className="text-2xl font-bold text-purple-700 mt-0.5">{uniqueProtocols.length}</div>
            <span className="text-[10px] text-text-muted truncate block max-w-[120px]">{uniqueProtocols.join(', ')}</span>
          </div>
        </div>
      </div>

      {/* Asistente Guiado de Descubrimiento */}
      {showWizard && (
        <DeviceDiscoveryWizard
          onSensorCreated={() => {
            setShowWizard(false);
            loadSensors();
            showToast('Dispositivo conectado e indexado exitosamente');
          }}
          onCancel={() => setShowWizard(false)}
        />
      )}

      {/* Barra de Búsqueda y Filtros Rápidos */}
      <div className="bg-white border border-border rounded-xl p-3 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Buscador */}
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            placeholder="Buscar por código, descripción, variable o tópico..."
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

        {/* Filtros */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs text-text-secondary">
            <Filter size={13} className="text-text-muted" />
            <span className="font-semibold hidden sm:inline">Filtros:</span>
          </div>

          <select
            value={filterProtocol}
            onChange={e => setFilterProtocol(e.target.value)}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text font-medium cursor-pointer"
          >
            <option value="ALL">Protocolo: Todos</option>
            <option value="MQTT">MQTT Sub</option>
            <option value="HTTP_WEBHOOK">HTTP Push</option>
            <option value="THINGSBOARD">ThingsBoard TLS</option>
            <option value="HTTP_POLL">HTTP Poll</option>
            <option value="SIMULATED">Simulado</option>
          </select>

          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text font-medium cursor-pointer"
          >
            <option value="ALL">Estado: Todos</option>
            <option value="ACTIVO">Activos</option>
            <option value="DESHABILITADO">Deshabilitados</option>
            <option value="MANTENIMIENTO">Mantenimiento</option>
          </select>

          <select
            value={filterRole}
            onChange={e => setFilterRole(e.target.value)}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text font-medium cursor-pointer"
          >
            <option value="ALL">Rol: Todos</option>
            <option value="SENSOR">Solo Sensores</option>
            <option value="ACTUATOR">Solo Actuadores</option>
          </select>

          {(searchQuery || filterProtocol !== 'ALL' || filterStatus !== 'ALL' || filterRole !== 'ALL') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setFilterProtocol('ALL');
                setFilterStatus('ALL');
                setFilterRole('ALL');
              }}
              className="text-xs text-uc-blue hover:underline font-medium px-2 py-1"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Tabla Principal de Dispositivos */}
      <div className="bg-white border border-border rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-border bg-surface-alt flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div>
            <h4 className="font-semibold text-sm text-text flex items-center gap-2">
              <span>Dispositivos Filtrados ({filteredSensors.length} de {sensors.length})</span>
            </h4>
            <span className="text-xs text-text-secondary">Nodos telemétricos mapeados al Gemelo Digital y al Lakehouse</span>
          </div>
          {sensors.length > 0 && (
            <button
              onClick={handleDeleteAll}
              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              title="Eliminar todos los sensores e históricos de la plataforma"
            >
              <Trash2 size={13} />
              <span>Limpiar Todos</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface border-b border-border text-[11px] uppercase text-text-secondary font-semibold">
              <tr>
                <th className="px-4 py-3">Código ID</th>
                <th className="px-4 py-3">Nombre / Ubicación</th>
                <th className="px-4 py-3">Variables Monitoreadas</th>
                <th className="px-4 py-3">Protocolo</th>
                <th className="px-4 py-3">Tópico / Ingesta</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredSensors.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-text-muted space-y-3">
                    <Database size={32} className="mx-auto text-slate-300" />
                    <p className="text-sm font-medium">No se encontraron dispositivos con los filtros seleccionados.</p>
                    {sensors.length === 0 ? (
                      <button
                        onClick={() => setShowWizard(true)}
                        className="bg-uc-blue text-white px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Plus size={14} /> Conectar Primer Dispositivo IoT
                      </button>
                    ) : (
                      <button
                        onClick={() => { setSearchQuery(''); setFilterProtocol('ALL'); setFilterStatus('ALL'); setFilterRole('ALL'); }}
                        className="text-xs text-uc-blue hover:underline font-semibold"
                      >
                        Restablecer Filtros
                      </button>
                    )}
                  </td>
                </tr>
              ) : filteredSensors.map(s => {
                const keys = Array.isArray(s.selected_keys) && s.selected_keys.length > 0 
                  ? s.selected_keys 
                  : (s.json_path ? [s.json_path] : ['telemetría']);

                return (
                  <React.Fragment key={s.id}>
                    <tr className="hover:bg-surface-alt/60 transition group">
                      {/* Código ID */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-uc-blue text-xs">{s.sensor_code}</span>
                          {s.is_actuator ? (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-0.5">
                              <Zap size={9} className="fill-amber-500 text-amber-600" /> Actuador
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                              Sensor
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Descripción y Tipo */}
                      <td className="px-4 py-3">
                        <div className="text-xs font-semibold text-text">{s.description || s.sensor_code}</div>
                        <span className="text-[10px] text-text-muted">{s.type || 'Nodo Multipropósito'}</span>
                        {s.is_actuator && Array.isArray(s.supported_commands) && s.supported_commands.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1 items-center">
                            <span className="text-[9px] text-text-muted font-bold">Comandos:</span>
                            {s.supported_commands.map(cmd => (
                              <span key={cmd} className="px-1 py-0.2 bg-amber-50 border border-amber-200 text-amber-800 rounded font-mono text-[9px]">
                                {cmd}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      {/* Variables Monitoreadas */}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {keys.map(k => {
                            const icon = k.includes('temp') ? '🌡️' : k.includes('hum') ? '💧' : k.includes('ocup') || k.includes('occup') ? '👥' : k.includes('co2') ? '💨' : k.includes('lux') ? '💡' : k.includes('power') ? '⚡' : '📊';
                            return (
                              <span key={k} className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-[10px] font-mono text-slate-700 flex items-center gap-1">
                                <span>{icon}</span>
                                <span>{k}</span>
                              </span>
                            );
                          })}
                        </div>
                      </td>

                      {/* Protocolo */}
                      <td className="px-4 py-3">{renderProtocolBadge(s.protocol, s)}</td>

                      {/* Ingesta / Tópico */}
                      <td className="px-4 py-3 font-mono text-xs text-text-secondary">
                        <div className="max-w-[220px] truncate" title={s.topic_or_path || `ucuenca/bim-iot/telemetry/${s.sensor_code}`}>
                          {s.protocol === 'MQTT' ? (s.topic_or_path || `ucuenca/bim-iot/telemetry/${s.sensor_code}`) : 
                           s.protocol === 'HTTP_WEBHOOK' ? `/api/telemetry/ingest/${s.sensor_code}` :
                           s.protocol === 'HTTP_POLL' ? (s.endpoint || 'Polling activo') :
                           s.protocol === 'THINGSBOARD' ? `${s.endpoint || 'ThingsBoard'}` : 'Interno'}
                        </div>
                      </td>

                      {/* Estado */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {s.status === 'DESHABILITADO' || s.status === 'INACTIVO' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span> Deshabilitado
                            </span>
                          ) : s.status === 'MANTENIMIENTO' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold border border-amber-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span> Mantenimiento
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Activo
                            </span>
                          )}

                          <button
                            onClick={() => handleToggleStatus(s)}
                            className={`text-[10px] px-2 py-0.5 rounded font-medium border transition-colors cursor-pointer ${
                              s.status === 'DESHABILITADO' || s.status === 'INACTIVO'
                                ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                                : 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300'
                            }`}
                            title={s.status === 'DESHABILITADO' || s.status === 'INACTIVO' ? 'Habilitar sensor' : 'Deshabilitar sensor'}
                          >
                            {s.status === 'DESHABILITADO' || s.status === 'INACTIVO' ? 'Habilitar' : 'Pausar'}
                          </button>
                        </div>
                      </td>

                      {/* Acciones */}
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end items-center gap-1">
                          {/* Botón Probar Telemetría / Test Ping */}
                          <button 
                            onClick={() => openTestModal(s)} 
                            title="Inyectar Telemetría de Prueba (Diagnóstico / Ping)"
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                          >
                            <Play size={14} className="fill-emerald-600" />
                          </button>

                          {/* Botón Snippets Ingesta */}
                          <button 
                            onClick={() => setShowGuideFor(showGuideFor === s.id ? null : s.id)}
                            title="Ver comando de prueba en terminal (curl / mosquitto)"
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              showGuideFor === s.id 
                                ? 'bg-uc-blue/10 text-uc-blue border border-uc-blue/20' 
                                : 'text-text-secondary hover:text-uc-blue hover:bg-surface-alt'
                            }`}
                          >
                            <Code2 size={14} />
                          </button>

                          {/* Botón Editar */}
                          <button 
                            onClick={() => openEditModal(s)} 
                            title="Editar configuración completa del dispositivo"
                            className="p-1.5 rounded-lg text-text-secondary hover:text-uc-blue hover:bg-surface-alt transition cursor-pointer"
                          >
                            <Edit3 size={14} />
                          </button>

                          {/* Botón Eliminar */}
                          <button 
                            onClick={() => handleDelete(s.id, s.sensor_code)} 
                            title="Eliminar dispositivo y desvincular"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Fila Desplegable con Snippets de Ingesta */}
                    {showGuideFor === s.id && (
                      <tr className="bg-surface-alt/70">
                        <td colSpan={7} className="px-4 py-3">
                          <div className="bg-white border border-border rounded-xl p-3.5 text-xs space-y-2.5 shadow-xs">
                            <div className="flex justify-between items-center">
                              <span className="font-semibold text-text flex items-center gap-1.5">
                                <Code2 size={15} className="text-uc-blue" />
                                Comandos de Terminal para Enviar Telemetría a <strong>{s.sensor_code}</strong>:
                              </span>
                              <button 
                                onClick={() => {
                                  const samplePayload = {
                                    temperature: 24.5,
                                    humidity: 62.0,
                                    occupancy: 3
                                  };
                                  const cmd = s.protocol === 'HTTP_WEBHOOK'
                                    ? `curl -X POST http://localhost:8000/api/telemetry/ingest/${s.sensor_code} -H "Content-Type: application/json" -d '${JSON.stringify(samplePayload)}'`
                                    : `mosquitto_pub -h ${s.endpoint || 'broker.hivemq.com'} -t "${s.topic_or_path || `ucuenca/bim-iot/telemetry/${s.sensor_code}`}" -m '${JSON.stringify(samplePayload)}'`;
                                  copyToClipboard(cmd);
                                }}
                                className="text-xs flex items-center gap-1 text-uc-blue hover:underline font-medium cursor-pointer"
                              >
                                {copiedCode ? <Check size={12} className="text-green-600" /> : <Copy size={12} />}
                                {copiedCode ? '¡Copiado!' : 'Copiar comando de prueba'}
                              </button>
                            </div>
                            <pre className="bg-slate-900 text-slate-100 p-3 rounded-xl font-mono text-[11px] overflow-x-auto leading-relaxed">
                              {s.protocol === 'HTTP_WEBHOOK' 
                                ? `curl -X POST http://localhost:8000/api/telemetry/ingest/${s.sensor_code} \\
  -H "Content-Type: application/json" \\
  -d '{"temperature": 24.5, "humidity": 62.0, "occupancy": 3}'`
                                : `mosquitto_pub -h ${s.endpoint || 'broker.hivemq.com'} -p ${s.port || 1883} \\
  -t "${s.topic_or_path || `ucuenca/bim-iot/telemetry/${s.sensor_code}`}" \\
  -m '{"temperature": 24.5, "humidity": 62.0, "occupancy": 3}'`}
                            </pre>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>



      {/* MODAL 1: INYECTAR TELEMETRÍA DE PRUEBA (DIAGNÓSTICO / PING) */}
      {testingSensor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-border overflow-hidden animate-fadeIn my-6">
            <div className="px-6 py-4 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center text-white">
                  <Play size={18} className="fill-white" />
                </div>
                <div>
                  <h4 className="font-bold text-sm">Inyectar Telemetría de Prueba (Ping)</h4>
                  <p className="text-[11px] text-emerald-100">Dispositivo: {testingSensor.sensor_code}</p>
                </div>
              </div>
              <button 
                onClick={() => setTestingSensor(null)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <Info size={14} className="text-emerald-700 shrink-0" />
                  <span>Herramienta de Diagnóstico de Ingesta</span>
                </p>
                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  Envía un paquete puntual al Gemelo Digital y al Lakehouse para comprobar que las métricas se registran y activan las reglas de automatización en tiempo real sin requerir el dispositivo físico encendido.
                </p>
                <p className="text-[10px] text-emerald-700 font-mono pt-1">
                  💡 Para simulación física continua con leyes térmicas, ejecuta en terminal: <code className="bg-emerald-100 px-1 py-0.5 rounded font-bold">python simulador_nodo_iot.py</code>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-secondary mb-2 uppercase tracking-wider">
                  Valores de Telemetría a Inyectar:
                </label>
                <div className="space-y-2.5 bg-surface-alt/60 p-3.5 rounded-xl border border-border">
                  {Object.entries(testMetrics).map(([key, val]) => (
                    <div key={key} className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-mono text-text font-medium truncate max-w-[160px]">{key}:</span>
                      {typeof val === 'boolean' ? (
                        <label className="flex items-center gap-2 cursor-pointer font-mono font-semibold">
                          <input
                            type="checkbox"
                            checked={val}
                            onChange={e => setTestMetrics({ ...testMetrics, [key]: e.target.checked })}
                            className="rounded text-emerald-600 w-4 h-4 cursor-pointer"
                          />
                          <span className={val ? 'text-emerald-700' : 'text-slate-500'}>
                            {val ? 'TRUE (ON)' : 'FALSE (OFF)'}
                          </span>
                        </label>
                      ) : (
                        <input
                          type="number"
                          step="any"
                          value={val}
                          onChange={e => setTestMetrics({ ...testMetrics, [key]: e.target.value })}
                          className="w-32 border border-border rounded-lg px-2.5 py-1 text-xs font-mono bg-white text-right focus:outline-emerald-600"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {testResult && (
                <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                  testResult.success ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}>
                  {testResult.success ? <CheckCircle size={15} /> : <AlertCircle size={15} />}
                  <span>{testResult.message}</span>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setTestingSensor(null)}
                  className="px-4 py-2 border border-border rounded-xl text-xs font-semibold text-text hover:bg-surface-alt transition cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={handleSendTest}
                  disabled={isSendingTest}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  {isSendingTest ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>{isSendingTest ? 'Inyectando...' : 'Enviar Telemetría al Gemelo'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: EDITAR CONFIGURACIÓN COMPLETA DEL SENSOR */}
      {editingSensor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full border border-border overflow-hidden animate-fadeIn my-6">
            <div className="px-6 py-4 bg-gradient-to-r from-uc-blue to-blue-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-white">
                  <Edit3 size={18} />
                </div>
                <div>
                  <h4 className="font-bold text-sm">Configuración de Dispositivo IoT</h4>
                  <p className="text-[11px] text-blue-100">Editando parámetros de {editingSensor.sensor_code}</p>
                </div>
              </div>
              <button 
                onClick={() => setEditingSensor(null)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Pestañas del Modal */}
            <div className="flex border-b border-border bg-surface-alt px-6 pt-2">
              <button
                type="button"
                onClick={() => setEditTab('general')}
                className={`px-4 py-2 text-xs font-semibold border-b-2 transition cursor-pointer ${
                  editTab === 'general' ? 'border-uc-blue text-uc-blue' : 'border-transparent text-text-secondary hover:text-text'
                }`}
              >
                Ficha General
              </button>
              <button
                type="button"
                onClick={() => setEditTab('protocol')}
                className={`px-4 py-2 text-xs font-semibold border-b-2 transition cursor-pointer ${
                  editTab === 'protocol' ? 'border-uc-blue text-uc-blue' : 'border-transparent text-text-secondary hover:text-text'
                }`}
              >
                Conectividad & Red
              </button>
              <button
                type="button"
                onClick={() => setEditTab('metrics')}
                className={`px-4 py-2 text-xs font-semibold border-b-2 transition cursor-pointer ${
                  editTab === 'metrics' ? 'border-uc-blue text-uc-blue' : 'border-transparent text-text-secondary hover:text-text'
                }`}
              >
                Variables & Payload
              </button>
              <button
                type="button"
                onClick={() => setEditTab('actuator')}
                className={`px-4 py-2 text-xs font-semibold border-b-2 transition cursor-pointer ${
                  editTab === 'actuator' ? 'border-uc-blue text-uc-blue' : 'border-transparent text-text-secondary hover:text-text'
                }`}
              >
                Actuación & Downlink
              </button>
            </div>

            <div className="p-6 max-h-[70vh] overflow-y-auto space-y-4">
              {/* Pestaña: General */}
              {editTab === 'general' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1">Código ID del Sensor / Dispositivo</label>
                      <input
                        className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono font-bold bg-white text-uc-blue focus:outline-uc-blue"
                        value={editFormData.sensor_code || ''}
                        onChange={e => setEditFormData({ ...editFormData, sensor_code: e.target.value })}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1">Tipo de Sensor</label>
                      <input
                        className="w-full border border-border rounded-lg px-3 py-2 text-xs bg-white text-text focus:outline-uc-blue"
                        placeholder="Ej: Clima y Confort, Calidad de Aire, Ocupación..."
                        value={editFormData.type || ''}
                        onChange={e => setEditFormData({ ...editFormData, type: e.target.value })}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">Nombre Descriptivo / Ubicación</label>
                    <input
                      className="w-full border border-border rounded-lg px-3 py-2 text-xs bg-white text-text focus:outline-uc-blue"
                      placeholder="Ej: Aula 101 - Bloque A, Planta Baja"
                      value={editFormData.description || ''}
                      onChange={e => setEditFormData({ ...editFormData, description: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1">Estado Operativo</label>
                      <select
                        className="w-full border border-border rounded-lg px-3 py-2 text-xs bg-white text-text font-medium cursor-pointer"
                        value={editFormData.status || 'ACTIVO'}
                        onChange={e => setEditFormData({ ...editFormData, status: e.target.value })}
                      >
                        <option value="ACTIVO">ACTIVO (En operación)</option>
                        <option value="DESHABILITADO">DESHABILITADO (Pausado)</option>
                        <option value="MANTENIMIENTO">MANTENIMIENTO</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1">Unidad Principal</label>
                      <input
                        className="w-full border border-border rounded-lg px-3 py-2 text-xs bg-white text-text focus:outline-uc-blue"
                        placeholder="Ej: °C, %, ppm, lux..."
                        value={editFormData.unit || ''}
                        onChange={e => setEditFormData({ ...editFormData, unit: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Pestaña: Protocolo */}
              {editTab === 'protocol' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1">Protocolo de Red</label>
                      <select
                        className="w-full border border-border rounded-lg px-3 py-2 text-xs bg-white font-medium text-uc-blue cursor-pointer"
                        value={editFormData.protocol || 'MQTT'}
                        onChange={e => setEditFormData({ ...editFormData, protocol: e.target.value })}
                      >
                        <option value="MQTT">MQTT Sub (Broker Pub/Sub)</option>
                        <option value="HTTP_WEBHOOK">HTTP Push (Webhook REST)</option>
                        <option value="THINGSBOARD">ThingsBoard TLS API</option>
                        <option value="HTTP_POLL">HTTP Polling Periódico</option>
                        <option value="SIMULATED">Simulado (Curvas Sintéticas)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1">Puerto de Red</label>
                      <input
                        type="number"
                        className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono bg-white text-text focus:outline-uc-blue"
                        value={editFormData.port || 1883}
                        onChange={e => setEditFormData({ ...editFormData, port: e.target.value })}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">Host / Endpoint / Broker</label>
                    <input
                      className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono bg-white text-text focus:outline-uc-blue"
                      placeholder="broker.hivemq.com o localhost"
                      value={editFormData.endpoint || ''}
                      onChange={e => setEditFormData({ ...editFormData, endpoint: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">Tópico MQTT / Ruta de Ingesta</label>
                    <input
                      className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono bg-white text-text focus:outline-uc-blue"
                      placeholder={`ucuenca/bim-iot/telemetry/${editFormData.sensor_code}`}
                      value={editFormData.topic_or_path || ''}
                      onChange={e => setEditFormData({ ...editFormData, topic_or_path: e.target.value })}
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="editUseTls"
                      checked={Boolean(editFormData.use_tls)}
                      onChange={e => setEditFormData({ ...editFormData, use_tls: e.target.checked })}
                      className="rounded text-uc-blue w-4 h-4 cursor-pointer"
                    />
                    <label htmlFor="editUseTls" className="text-xs font-semibold text-text cursor-pointer flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-emerald-600" />
                      <span>Habilitar encriptación segura TLS / SSL</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Pestaña: Variables */}
              {editTab === 'metrics' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">
                      Variables Seleccionadas (Separadas por coma)
                    </label>
                    <input
                      className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono bg-white text-text focus:outline-uc-blue"
                      placeholder="temperature, humidity, occupancy, co2..."
                      value={editFormData.selected_keys_str || ''}
                      onChange={e => setEditFormData({ ...editFormData, selected_keys_str: e.target.value })}
                    />
                    <span className="text-[10px] text-text-muted mt-1 block">
                      Define los campos JSON que el sistema extraerá del payload entrante para almacenar en las tablas Medallion.
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">JSON Path Raíz</label>
                    <input
                      className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono bg-white text-text focus:outline-uc-blue"
                      placeholder="metrics o dejar en blanco para raíz {}"
                      value={editFormData.json_path || ''}
                      onChange={e => setEditFormData({ ...editFormData, json_path: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* Pestaña: Actuación */}
              {editTab === 'actuator' && (
                <div className="space-y-4">
                  <div className="bg-amber-50/70 p-3.5 rounded-xl border border-amber-200 space-y-2">
                    <label className="flex items-center gap-2 font-bold text-xs text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(editFormData.is_actuator)}
                        onChange={e => setEditFormData({ ...editFormData, is_actuator: e.target.checked })}
                        className="rounded text-amber-600 w-4 h-4 cursor-pointer"
                      />
                      <Zap size={14} className="text-amber-500 fill-amber-400" />
                      <span>Habilitar Funcionalidad de Actuador (Telemando y Downlink)</span>
                    </label>
                    <p className="text-[11px] text-amber-800 leading-relaxed pl-6">
                      Al activarlo, el Gemelo Digital habilitará controles interactivos para los operadores y permitirá que el motor de automatización envíe órdenes MQTT a este dispositivo.
                    </p>
                  </div>

                  {editFormData.is_actuator && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-text-secondary mb-1">Tópico MQTT de Comandos (Downlink)</label>
                        <input
                          className="w-full border border-border rounded-lg px-3 py-2 text-xs font-mono bg-white text-text focus:outline-uc-blue"
                          placeholder={`ucuenca/bim-iot/commands/${editFormData.sensor_code}`}
                          value={editFormData.command_topic || ''}
                          onChange={e => setEditFormData({ ...editFormData, command_topic: e.target.value })}
                        />
                        <span className="text-[10px] text-text-muted mt-1 block font-mono">
                          Canal donde escucha la señal: <code>ucuenca/bim-iot/commands/{editFormData.sensor_code || 'ID'}</code>
                        </span>
                      </div>

                      {/* Lista de Controles Configurados */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-bold text-text flex items-center gap-1.5">
                            <Sliders size={14} className="text-uc-blue" />
                            <span>Controles y Botones del Actuador ({(editFormData.actuatorControls || []).length})</span>
                          </label>
                          <span className="text-[10px] text-text-muted">
                            Define cada botón, su variable/método MQTT y los valores a enviar
                          </span>
                        </div>

                        {(!editFormData.actuatorControls || editFormData.actuatorControls.length === 0) ? (
                          <div className="p-4 bg-surface-alt rounded-xl border border-dashed border-border text-center text-xs text-text-muted">
                            No hay controles configurados aún. Agrega uno en el formulario inferior (ej: Interruptor de Luz, Válvula de Aire, Silenciador de Alarma).
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                            {editFormData.actuatorControls.map((ctrl, idx) => (
                              <div key={idx} className="flex items-center justify-between p-2.5 bg-white border border-border rounded-xl shadow-2xs hover:border-slate-300 transition">
                                <div className="flex items-center gap-2.5">
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                                    ctrl.type === 'boolean' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                                    ctrl.type === 'range' ? 'bg-cyan-100 text-cyan-800 border border-cyan-200' :
                                    ctrl.type === 'trigger' ? 'bg-rose-100 text-rose-800 border border-rose-200' :
                                    'bg-purple-100 text-purple-800 border border-purple-200'
                                  }`}>
                                    {ctrl.type === 'boolean' ? 'Interruptor' : ctrl.type === 'range' ? 'Rango' : ctrl.type === 'trigger' ? 'Pulsador' : 'Selector'}
                                  </span>
                                  <div>
                                    <div className="text-xs font-bold text-text flex items-center gap-1.5">
                                      <span>{ctrl.name}</span>
                                      <code className="text-[10px] bg-surface-alt px-1.5 py-0.2 rounded font-mono text-uc-blue">
                                        method: "{ctrl.method}"
                                      </code>
                                    </div>
                                    <div className="text-[10px] text-text-muted font-mono mt-0.5">
                                      {ctrl.type === 'boolean' && `ON: ${JSON.stringify(ctrl.on_value)} | OFF: ${JSON.stringify(ctrl.off_value)}`}
                                      {ctrl.type === 'range' && `Mín: ${ctrl.min}${ctrl.unit || ''} | Máx: ${ctrl.max}${ctrl.unit || ''} (paso: ${ctrl.step})`}
                                      {ctrl.type === 'trigger' && `Valor enviado: ${JSON.stringify(ctrl.trigger_value)}`}
                                      {ctrl.type === 'enum' && `Opciones: ${(ctrl.options || []).join(', ')}`}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveControl(idx)}
                                  className="text-text-muted hover:text-rose-600 p-1 rounded-lg hover:bg-rose-50 transition cursor-pointer"
                                  title="Eliminar control"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Formulario para agregar un nuevo control */}
                      <div className="bg-surface-alt/70 p-3.5 rounded-xl border border-border space-y-3">
                        <span className="text-xs font-bold text-text block">
                          + Agregar Nuevo Control / Botón al Dispositivo
                        </span>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-text-secondary mb-1">Nombre Visible</label>
                            <input
                              className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text focus:outline-uc-blue"
                              placeholder="Ej: Luz Ppal, Ventana..."
                              value={newCtrl.name}
                              onChange={e => setNewCtrl({ ...newCtrl, name: e.target.value })}
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-text-secondary mb-1">Método MQTT (method)</label>
                            <input
                              className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs font-mono bg-white text-uc-blue focus:outline-uc-blue"
                              placeholder="Ej: setLight1, setServo..."
                              value={newCtrl.method}
                              onChange={e => setNewCtrl({ ...newCtrl, method: e.target.value })}
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-text-secondary mb-1">Tipo de Control</label>
                            <select
                              className="w-full border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text font-medium cursor-pointer"
                              value={newCtrl.type}
                              onChange={e => setNewCtrl({ ...newCtrl, type: e.target.value })}
                            >
                              <option value="boolean">Interruptor (ON / OFF)</option>
                              <option value="range">Regulador / Slider (Rango)</option>
                              <option value="trigger">Pulsador (Disparo único)</option>
                              <option value="enum">Selector Múltiple (Opciones)</option>
                            </select>
                          </div>
                        </div>

                        {/* Parámetros específicos según el tipo */}
                        {newCtrl.type === 'boolean' && (
                          <div className="grid grid-cols-2 gap-2.5 bg-white p-2.5 rounded-lg border border-border">
                            <div>
                              <label className="block text-[10px] font-semibold text-text-secondary mb-1">Valor al Encender (ON)</label>
                              <select
                                className="w-full border border-border rounded px-2 py-1 text-xs bg-surface-alt font-mono"
                                value={String(newCtrl.on_value)}
                                onChange={e => {
                                  const val = e.target.value === 'true' ? true : (e.target.value === '1' ? 1 : e.target.value);
                                  setNewCtrl({ ...newCtrl, on_value: val });
                                }}
                              >
                                <option value="true">true (Booleano)</option>
                                <option value="1">1 (Numérico)</option>
                                <option value="ON">"ON" (Texto)</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-text-secondary mb-1">Valor al Apagar (OFF)</label>
                              <select
                                className="w-full border border-border rounded px-2 py-1 text-xs bg-surface-alt font-mono"
                                value={String(newCtrl.off_value)}
                                onChange={e => {
                                  const val = e.target.value === 'false' ? false : (e.target.value === '0' ? 0 : e.target.value);
                                  setNewCtrl({ ...newCtrl, off_value: val });
                                }}
                              >
                                <option value="false">false (Booleano)</option>
                                <option value="0">0 (Numérico)</option>
                                <option value="OFF">"OFF" (Texto)</option>
                              </select>
                            </div>
                          </div>
                        )}

                        {newCtrl.type === 'range' && (
                          <div className="grid grid-cols-4 gap-2 bg-white p-2.5 rounded-lg border border-border">
                            <div>
                              <label className="block text-[10px] font-semibold text-text-secondary mb-1">Mínimo</label>
                              <input
                                type="number"
                                className="w-full border border-border rounded px-2 py-1 text-xs font-mono"
                                value={newCtrl.min}
                                onChange={e => setNewCtrl({ ...newCtrl, min: e.target.value })}
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-text-secondary mb-1">Máximo</label>
                              <input
                                type="number"
                                className="w-full border border-border rounded px-2 py-1 text-xs font-mono"
                                value={newCtrl.max}
                                onChange={e => setNewCtrl({ ...newCtrl, max: e.target.value })}
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-text-secondary mb-1">Paso</label>
                              <input
                                type="number"
                                className="w-full border border-border rounded px-2 py-1 text-xs font-mono"
                                value={newCtrl.step}
                                onChange={e => setNewCtrl({ ...newCtrl, step: e.target.value })}
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-text-secondary mb-1">Unidad</label>
                              <input
                                className="w-full border border-border rounded px-2 py-1 text-xs font-mono"
                                placeholder="%, rpm, deg..."
                                value={newCtrl.unit}
                                onChange={e => setNewCtrl({ ...newCtrl, unit: e.target.value })}
                              />
                            </div>
                          </div>
                        )}

                        {newCtrl.type === 'trigger' && (
                          <div className="bg-white p-2.5 rounded-lg border border-border">
                            <label className="block text-[10px] font-semibold text-text-secondary mb-1">Valor de Disparo (Payload enviado)</label>
                            <input
                              className="w-full border border-border rounded px-2 py-1 text-xs font-mono"
                              placeholder='true, "RESET", 1...'
                              value={String(newCtrl.trigger_value)}
                              onChange={e => {
                                let v = e.target.value;
                                if (v === 'true') v = true;
                                else if (v === 'false') v = false;
                                else if (!isNaN(Number(v)) && v !== '') v = Number(v);
                                setNewCtrl({ ...newCtrl, trigger_value: v });
                              }}
                            />
                          </div>
                        )}

                        {newCtrl.type === 'enum' && (
                          <div className="bg-white p-2.5 rounded-lg border border-border">
                            <label className="block text-[10px] font-semibold text-text-secondary mb-1">Opciones Permitidas (Separadas por coma)</label>
                            <input
                              className="w-full border border-border rounded px-2 py-1 text-xs font-mono"
                              placeholder="AUTO, MANUAL, ECO, OFF"
                              value={newCtrl.options_str}
                              onChange={e => setNewCtrl({ ...newCtrl, options_str: e.target.value })}
                            />
                          </div>
                        )}

                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={handleAddControl}
                            className="px-3 py-1.5 bg-uc-blue hover:bg-uc-blue/90 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                          >
                            <Plus size={13} />
                            <span>Agregar Control a la Lista</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditingSensor(null)}
                  className="px-4 py-2 border border-border rounded-xl text-xs font-semibold text-text hover:bg-surface-alt transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={isSavingEdit}
                  className="bg-uc-blue hover:bg-uc-blue/90 text-white px-5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  {isSavingEdit ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{isSavingEdit ? 'Guardando...' : 'Guardar Cambios'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function BindingsView({ onSelectModelFor3D }) {
  const [bindings, setBindings] = useState([]);
  const [sensors, setSensors] = useState([]);
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedSensor, setSelectedSensor] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [isBindingMode, setIsBindingMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterModel, setFilterModel] = useState('ALL');
  const [copiedId, setCopiedId] = useState(null);
  const [notification, setNotification] = useState(null);

  // Modal para vinculación directa por GlobalId
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualModelId, setManualModelId] = useState('');
  const [manualSensorId, setManualSensorId] = useState('');
  const [manualGlobalId, setManualGlobalId] = useState('');
  const [isSavingManual, setIsSavingManual] = useState(false);

  useEffect(() => {
    loadAll();

    if (window.bindingSensorId) {
      setIsBindingMode(true);
      setSelectedSensor(window.bindingSensorId);
      setSelectedModel(window.bindingModelId || '');
    }
  }, []);

  const showToast = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3500);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [bData, sData, mData] = await Promise.all([
        fetchBindings().catch(() => []),
        fetchSensors().catch(() => []),
        fetchModels().catch(() => [])
      ]);
      setBindings(bData || []);
      setSensors(sData || []);
      setModels(mData || []);
      if (mData.length > 0 && !selectedModel) {
        setSelectedModel(mData[0].id);
        setManualModelId(mData[0].id);
      }
      if (sData.length > 0 && !selectedSensor) {
        setSelectedSensor(sData[0].id);
        setManualSensorId(sData[0].id);
      }
    } catch(e) {
      console.error(e);
      showToast('Error cargando vínculos espaciales', 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleBindingMode = () => {
    if (isBindingMode) {
      window.bindingSensorId = null;
      window.bindingModelId = null;
      setIsBindingMode(false);
      showToast('Modo vinculación interactiva desactivado');
    } else {
      if (!selectedSensor || !selectedModel) {
        alert("Selecciona un modelo IFC y un sensor IoT primero.");
        return;
      }
      window.bindingSensorId = selectedSensor;
      window.bindingModelId = selectedModel;
      setIsBindingMode(true);
      showToast('Modo vinculación activado. Navega al Monitor 3D para hacer clic sobre el elemento.');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("¿Eliminar este vínculo espacial entre el sensor y el elemento 3D?")) return;
    try {
      await deleteBinding(id);
      showToast("Vínculo eliminado exitosamente");
      const updated = await fetchBindings();
      setBindings(updated);
    } catch(e) {
      console.error(e);
      showToast("Error eliminando vínculo: " + e.message, 'error');
    }
  };

  const handleSaveManual = async (e) => {
    e.preventDefault();
    if (!manualModelId || !manualSensorId || !manualGlobalId.trim()) {
      alert("Por favor completa todos los campos requeridos.");
      return;
    }
    setIsSavingManual(true);
    try {
      await createBinding(manualModelId, manualSensorId, manualGlobalId.trim());
      showToast("¡Vínculo por GlobalId registrado exitosamente!");
      setShowManualModal(false);
      setManualGlobalId('');
      const updated = await fetchBindings();
      setBindings(updated);
    } catch(e) {
      console.error(e);
      showToast("Error creando vínculo manual: " + e.message, 'error');
    } finally {
      setIsSavingManual(false);
    }
  };

  const copyGlobalId = (idText) => {
    navigator.clipboard.writeText(idText);
    setCopiedId(idText);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Filtrado de Vínculos
  const filteredBindings = useMemo(() => {
    return bindings.filter(b => {
      const s = sensors.find(item => item.id === b.sensor_id);
      const m = models.find(item => item.id === b.model_id);

      const matchesSearch = !searchQuery.trim() ||
        (b.ifc_global_id && b.ifc_global_id.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s && s.sensor_code && s.sensor_code.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (s && s.description && s.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (m && m.name && m.name.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesModel = filterModel === 'ALL' || b.model_id === filterModel;
      return matchesSearch && matchesModel;
    });
  }, [bindings, sensors, models, searchQuery, filterModel]);

  // KPIs
  const totalBindings = bindings.length;
  const boundSensorsCount = new Set(bindings.map(b => b.sensor_id)).size;
  const modelsWithBindingsCount = new Set(bindings.map(b => b.model_id)).size;

  return (
    <div className="space-y-6">
      {/* Toast Notificación */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xl border flex items-center gap-2 transition-all ${
          notification.type === 'error' ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
        }`}>
          {notification.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Cabecera Principal */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="text-xl font-bold text-uc-blue flex items-center gap-2">
            <LinkIcon size={22} className="text-uc-blue" />
            Vinculación Espacial 3D (Live Spatial Binding)
          </h3>
          <p className="text-xs text-text-secondary mt-1 max-w-2xl">
            Asocia tus nodos físicos a espacios arquitectónicos (IfcSpace) o componentes del modelo BIM. La telemetría en vivo se renderiza dinámicamente sobre la geometría.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={loadAll}
            title="Recargar vínculos"
            className="p-2 border border-border bg-white text-text-secondary hover:text-text rounded-xl text-xs font-semibold hover:bg-surface-alt transition flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => setShowManualModal(true)}
            className="bg-white hover:bg-surface-alt text-uc-blue border border-uc-blue/30 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Plus size={15} />
            <span>Vincular por GlobalId Manual</span>
          </button>
        </div>
      </div>

      {/* Tarjetas KPI de Estado de Vinculación */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-uc-blue shrink-0">
            <LinkIcon size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Vínculos Espaciales</span>
            <div className="text-2xl font-bold text-text mt-0.5">{totalBindings}</div>
            <span className="text-[10px] text-text-muted">Asociaciones activas en BD</span>
          </div>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
            <Radio size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Sensores con Gemelo 3D</span>
            <div className="text-2xl font-bold text-emerald-700 mt-0.5">{boundSensorsCount} <span className="text-sm font-normal text-slate-500">de {sensors.length}</span></div>
            <span className="text-[10px] text-emerald-600 font-medium">{sensors.length > 0 ? Math.round((boundSensorsCount / sensors.length) * 100) : 0}% geolocalizados</span>
          </div>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 shadow-xs flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 shrink-0">
            <HardDrive size={20} />
          </div>
          <div>
            <span className="text-[11px] font-semibold text-text-secondary uppercase tracking-wider block">Modelos con Vínculos</span>
            <div className="text-2xl font-bold text-purple-700 mt-0.5">{modelsWithBindingsCount} <span className="text-sm font-normal text-slate-500">de {models.length}</span></div>
            <span className="text-[10px] text-text-muted">Proyectos arquitectónicos</span>
          </div>
        </div>
      </div>

      {/* Asistente de Vinculación Interactiva 3D */}
      <div className={`p-5 rounded-2xl border transition-all ${
        isBindingMode 
          ? 'bg-rose-50/70 border-rose-300 shadow-md ring-2 ring-rose-400/20' 
          : 'bg-white border-border shadow-xs'
      }`}>
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isBindingMode ? 'bg-rose-600 text-white animate-pulse' : 'bg-blue-50 text-uc-blue'
            }`}>
              <LinkIcon size={20} />
            </div>
            <div>
              <h4 className="font-bold text-sm text-text flex items-center gap-2">
                <span>{isBindingMode ? "¡Modo Vinculación 3D Activo!" : "Asistente de Vinculación Interactiva"}</span>
                {isBindingMode && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                    Esperando clic en 3D
                  </span>
                )}
              </h4>
              <p className="text-xs text-text-secondary mt-0.5">
                {isBindingMode 
                  ? "Ve a la pestaña 'Monitor 3D'. Haz clic sobre el aula, muro o compuerta para fijar el sensor en esa posición tridimensional."
                  : "Selecciona el modelo y el sensor, activa el modo vinculación y haz clic directo sobre el objeto en el visor 3D."}
              </p>
            </div>
          </div>

          {!isBindingMode ? (
            <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full md:w-auto">
              <select
                className="w-full sm:w-48 border border-border rounded-xl px-3 py-2 text-xs bg-white text-text font-medium focus:outline-uc-blue cursor-pointer"
                value={selectedModel}
                onChange={e => setSelectedModel(e.target.value)}
              >
                <option value="">-- Modelo IFC --</option>
                {models.map(m => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>

              <select
                className="w-full sm:w-56 border border-border rounded-xl px-3 py-2 text-xs bg-white text-text font-medium focus:outline-uc-blue cursor-pointer"
                value={selectedSensor}
                onChange={e => setSelectedSensor(e.target.value)}
              >
                <option value="">-- Sensor IoT --</option>
                {sensors.map(s => (
                  <option key={s.id} value={s.id}>{s.sensor_code} ({s.description || s.type})</option>
                ))}
              </select>

              <button
                onClick={toggleBindingMode}
                className="w-full sm:w-auto bg-uc-blue hover:bg-uc-blue/90 text-white px-4 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition cursor-pointer shrink-0"
              >
                <Sparkles size={14} className="text-amber-300" />
                <span>Activar Vinculación</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 w-full md:w-auto justify-end">
              {onSelectModelFor3D && selectedModel && (
                <button
                  onClick={() => onSelectModelFor3D(selectedModel)}
                  className="bg-uc-blue hover:bg-uc-blue/90 text-white px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <Eye size={14} />
                  <span>Ir al Monitor 3D Ahora</span>
                </button>
              )}
              <button
                onClick={toggleBindingMode}
                className="bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
              >
                Cancelar Modo
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="bg-white border border-border rounded-xl p-3 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="text"
            placeholder="Buscar por código de sensor, descripción o IFC GlobalId..."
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

        <div className="flex items-center gap-2">
          <span className="text-xs text-text-secondary font-semibold hidden sm:inline">Modelo:</span>
          <select
            value={filterModel}
            onChange={e => setFilterModel(e.target.value)}
            className="border border-border rounded-lg px-2.5 py-1.5 text-xs bg-white text-text font-medium cursor-pointer"
          >
            <option value="ALL">Todos los Modelos</option>
            {models.map(m => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabla de Vínculos Activos */}
      <div className="bg-white border border-border rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-border bg-surface-alt flex justify-between items-center">
          <div>
            <h4 className="font-semibold text-sm text-text">Vínculos Registrados ({filteredBindings.length} de {bindings.length})</h4>
            <span className="text-xs text-text-secondary">Conexiones semánticas entre telemetría viva y geometría BIM</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface border-b border-border text-[11px] uppercase text-text-secondary font-semibold">
              <tr>
                <th className="px-4 py-3">Sensor IoT</th>
                <th className="px-4 py-3">Elemento BIM (GlobalId)</th>
                <th className="px-4 py-3">Modelo IFC</th>
                <th className="px-4 py-3">Coordenadas 3D (X, Y, Z)</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredBindings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-text-muted space-y-3">
                    <LinkIcon size={32} className="mx-auto text-slate-300" />
                    <p className="text-sm font-medium">No hay vínculos que coincidan con la búsqueda.</p>
                    <button
                      onClick={() => setShowManualModal(true)}
                      className="bg-uc-blue text-white px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <Plus size={14} /> Crear Primer Vínculo
                    </button>
                  </td>
                </tr>
              ) : filteredBindings.map(b => {
                const s = sensors.find(item => item.id === b.sensor_id);
                const m = models.find(item => item.id === b.model_id);
                const coords = b.coordinates;

                return (
                  <tr key={b.id} className="hover:bg-surface-alt/60 transition group">
                    {/* Sensor */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 text-uc-blue flex items-center justify-center font-bold text-xs shrink-0">
                          {s?.sensor_code?.substring(0, 2) || 'S'}
                        </div>
                        <div>
                          <div className="font-mono font-bold text-uc-blue text-xs">{s ? s.sensor_code : b.sensor_id.substring(0, 8) + '...'}</div>
                          <span className="text-[10px] text-text-muted">{s?.description || s?.type || 'Sensor'}</span>
                        </div>
                      </div>
                    </td>

                    {/* GlobalId */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-mono text-xs text-slate-800">
                        <span className="font-semibold bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {b.ifc_global_id}
                        </span>
                        <button
                          onClick={() => copyGlobalId(b.ifc_global_id)}
                          title="Copiar GlobalId IFC al portapapeles"
                          className="p-1 rounded text-text-muted hover:text-uc-blue hover:bg-surface-alt transition cursor-pointer"
                        >
                          {copiedId === b.ifc_global_id ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                        </button>
                      </div>
                    </td>

                    {/* Modelo */}
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-text">{m?.name || 'Modelo Asignado'}</div>
                      <span className="text-[10px] text-text-muted">{m?.frag_file_path ? 'Binario .frag' : 'IFC'}</span>
                    </td>

                    {/* Coordenadas */}
                    <td className="px-4 py-3 font-mono text-xs text-text-secondary">
                      {coords && coords.x !== undefined ? (
                        <span className="text-[11px] bg-slate-50 px-2 py-0.5 rounded border border-slate-200 text-slate-700">
                          X: {coords.x.toFixed(2)} | Y: {coords.y.toFixed(2)} | Z: {coords.z.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-[11px] text-text-muted italic">Centroide Geométrico IFC</span>
                      )}
                    </td>

                    {/* Acciones */}
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end items-center gap-1">
                        {onSelectModelFor3D && b.model_id && (
                          <button
                            onClick={() => onSelectModelFor3D(b.model_id)}
                            title="Ver este elemento en el Monitor 3D"
                            className="p-1.5 rounded-lg text-uc-blue hover:bg-blue-50 transition cursor-pointer"
                          >
                            <Eye size={15} />
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(b.id)}
                          title="Eliminar vinculación"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Nota Informativa sobre Preservación Open-BIM */}
      <div className="bg-indigo-50/60 border border-indigo-200 rounded-2xl p-4 flex items-start gap-3 text-xs">
        <Info size={18} className="text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <h5 className="font-bold text-indigo-950 mb-0.5">Persistencia de Vinculaciones Open-BIM (ISO 16739)</h5>
          <p className="text-indigo-900/90 leading-relaxed">
            Las vinculaciones se anclan al <b>GlobalId (GUID)</b> estándar del objeto o aula. Aunque el modelo IFC sea actualizado con una nueva versión desde Revit o ArchiCAD, las asociaciones de telemetría y gemelo digital se conservan intactas sin requerir re-configuración manual.
          </p>
        </div>
      </div>

      {/* MODAL: VINCULACIÓN MANUAL POR GLOBALID */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-border overflow-hidden animate-fadeIn">
            <div className="px-6 py-4 bg-gradient-to-r from-uc-blue to-blue-800 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <LinkIcon size={18} />
                <h4 className="font-bold text-sm">Vincular por GlobalId IFC</h4>
              </div>
              <button 
                onClick={() => setShowManualModal(false)}
                className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveManual} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">Modelo IFC Destino</label>
                <select
                  required
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white text-text font-medium focus:outline-uc-blue cursor-pointer"
                  value={manualModelId}
                  onChange={e => setManualModelId(e.target.value)}
                >
                  <option value="">-- Seleccionar Modelo --</option>
                  {models.map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">Sensor IoT a Asociar</label>
                <select
                  required
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-white text-text font-medium focus:outline-uc-blue cursor-pointer"
                  value={manualSensorId}
                  onChange={e => setManualSensorId(e.target.value)}
                >
                  <option value="">-- Seleccionar Sensor --</option>
                  {sensors.map(s => (
                    <option key={s.id} value={s.id}>{s.sensor_code} ({s.description || s.type})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">IFC GlobalId (GUID de 22 caracteres)</label>
                <input
                  required
                  type="text"
                  placeholder="Ej: 24Q_vC92f6Fv_qH1rV_8wP"
                  value={manualGlobalId}
                  onChange={e => setManualGlobalId(e.target.value)}
                  className="w-full border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold bg-white text-uc-blue focus:outline-uc-blue"
                />
                <span className="text-[10px] text-text-muted mt-1 block">
                  Puedes copiarlo desde Autodesk Revit, ArchiCAD o las propiedades del visor 3D.
                </span>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="px-4 py-2 border border-border rounded-xl text-xs font-semibold text-text hover:bg-surface-alt transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingManual}
                  className="bg-uc-blue hover:bg-uc-blue/90 text-white px-5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  {isSavingManual ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{isSavingManual ? 'Guardando...' : 'Crear Vínculo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
