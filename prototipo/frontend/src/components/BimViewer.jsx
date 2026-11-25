import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { IFCLoader } from 'web-ifc-three/IFCLoader.js';

const BimViewer = forwardRef(function BimViewer(
  {
    selectedElementId,
    onElementSelect,
    activeLayers = { architecture: true, electrical: true },
    simHour = 12,
    renderMode = 'normal'
  },
  ref
) {
  const containerRef = useRef(null);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState('Inicializando motor WebAssembly...');

  const modelsRef = useRef({ architecture: null, electrical: null });
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const ifcLoaderRef = useRef(null);
  const initialCamPos = useRef(new THREE.Vector3(25, 20, 25));
  const initialTarget = useRef(new THREE.Vector3(0, 5, 0));

  // Expose camera presets and IFCLoader to parent
  useImperativeHandle(ref, () => ({
    getIfcLoader: () => ifcLoaderRef.current,
    setCameraView: (viewMode) => {
      const controls = controlsRef.current;
      const camera = cameraRef.current;
      if (!controls || !camera) return;

      const target = controls.target;
      if (viewMode === 'top') {
        camera.position.set(target.x, target.y + 40, target.z + 0.001);
      } else if (viewMode === 'south') {
        camera.position.set(target.x, target.y + 10, target.z + 40);
      } else if (viewMode === 'iso') {
        camera.position.set(target.x + 28, target.y + 22, target.z + 28);
      } else if (viewMode === 'reset') {
        camera.position.copy(initialCamPos.current);
        controls.target.copy(initialTarget.current);
      }
      camera.lookAt(controls.target);
      controls.update();
    }
  }));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // 1. Escena 3D
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050b15');
    sceneRef.current = scene;

    // 2. Cámara de perspectiva
    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / container.clientHeight,
      0.1,
      1000
    );
    camera.position.set(25, 20, 25);
    cameraRef.current = camera;

    // 3. Renderizador WebGL de alto rendimiento
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: true
    });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 4. Controles de órbita
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.target.set(0, 5, 0);
    controlsRef.current = controls;

    // 5. Iluminación ambiental y solar
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.75);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xfffaed, 1.4);
    sunLight.position.set(30, 45, 25);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.name = "SunLight";
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.35);
    fillLight.position.set(-25, -10, -25);
    scene.add(fillLight);

    // Rejilla de referencia en el piso
    const grid = new THREE.GridHelper(60, 60, 0x1e3a63, 0x0c1a2e);
    grid.position.y = -0.05;
    scene.add(grid);

    // 6. Configuración de IFCLoader con WebAssembly local
    const ifcLoader = new IFCLoader();
    ifcLoader.ifcManager.setWasmPath('/wasm/');
    ifcLoaderRef.current = ifcLoader;

    // 7. Carga de los modelos IFC directamente (sin conversión previa)
    async function loadModels() {
      try {
        setStatusMessage('Descargando arquitectura IFC...');
        setIsLoading(true);

        const archModel = await ifcLoader.loadAsync(
          '/models/sample_duplex.ifc',
          (xhr) => {
            if (xhr.total > 0) {
              const pct = Math.round((xhr.loaded / xhr.total) * 60);
              setLoadingProgress(pct);
            }
          }
        );
        archModel.name = 'architecture';
        scene.add(archModel);
        modelsRef.current.architecture = archModel;

        setStatusMessage('Federando instalaciones MEP y electricidad...');
        const elecModel = await ifcLoader.loadAsync(
          '/models/sample_electrical.ifc',
          (xhr) => {
            if (xhr.total > 0) {
              const pct = 60 + Math.round((xhr.loaded / xhr.total) * 40);
              setLoadingProgress(pct);
            }
          }
        );
        elecModel.name = 'electrical';
        scene.add(elecModel);
        modelsRef.current.electrical = elecModel;

        // Centrar y encuadrar
        const box = new THREE.Box3().setFromObject(archModel);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);

        controls.target.copy(center);
        initialTarget.current.copy(center);
        const camPos = new THREE.Vector3(
          center.x + maxDim * 1.25,
          center.y + maxDim * 0.95,
          center.z + maxDim * 1.25
        );
        camera.position.copy(camPos);
        initialCamPos.current.copy(camPos);
        camera.lookAt(center);
        controls.update();

        setIsLoading(false);
      } catch (err) {
        console.error('Error cargando modelos IFC:', err);
        setStatusMessage('Error al cargar archivo IFC. Revisa la consola.');
      }
    }

    loadModels();

    // 7.5 Crear Marcadores IoT Virtuales
    const createMarker = (id, name, color, position, guid, type) => {
      const geometry = new THREE.SphereGeometry(0.3, 16, 16);
      const material = new THREE.MeshStandardMaterial({ 
        color, 
        emissive: color, 
        emissiveIntensity: 0.5 
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(position.x, position.y, position.z);
      mesh.isIoTMarker = true;
      mesh.deviceData = { id, name, type, guid };
      scene.add(mesh);
    };

    // Agregar sensores simulados en posiciones estratégicas del duplex
    createMarker('INV-ROOF-01', 'Inversor Central 25kW', 0xD2070F, {x: -2, y: 7.5, z: 2}, '2O2Fr$t4X7Zf8NOew3FL9r', 'Solar');
    createMarker('MTR-MAIN-01', 'Medidor Frontera', 0x2563EB, {x: -5, y: 1.5, z: -5}, '1A4Kx$y2Z3Mf9PQrs7BC8t', 'Red');
    createMarker('IRR-SENS-01', 'Piranómetro', 0x059669, {x: 2, y: 7.5, z: -2}, '0jf0rYHfX3RAB3bSIRjmxl', 'Clima');

    // 8. Raycaster para selección interactiva por clic
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const handlePointerDown = (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      
      // Filter out non-IFC models and IoT markers
      const intersectableObjects = scene.children.filter(c => c.isIFCModel || c.isIoTMarker);
      const intersects = raycaster.intersectObjects(intersectableObjects, true);

      if (intersects.length > 0) {
        const hit = intersects[0];
        
        // Manejar clic en marcador IoT
        if (hit.object && hit.object.isIoTMarker) {
          const data = hit.object.deviceData;
          if (onElementSelect) {
            onElementSelect({
              expressId: 0,
              guid: data.guid,
              name: data.name,
              type: data.type === 'Solar' ? 'IfcEnergyConversionDevice' : 'IfcSensor',
              layer: 'Dispositivo IoT',
              properties: { Status: 'ACTIVO', ID: data.id }
            });
          }
          return;
        }

        // Manejar clic en IFC
        if (hit.object && onElementSelect) {
          try {
            const index = hit.faceIndex;
            const geom = hit.object.geometry;
            const ifcId = ifcLoader.ifcManager.getExpressId(geom, index);
            const modelID = hit.object.modelID; // Extraer el ID del modelo IFC
            
            onElementSelect({
              expressId: ifcId,
              modelID: modelID,
              point: hit.point,
              layer: hit.object.name || 'IFC Model',
            });
          } catch (e) {
            console.warn("Intersection error:", e);
            onElementSelect(null);
          }
        }
      } else {
        if (onElementSelect) onElementSelect(null);
      }
    };

    const domElement = renderer.domElement;
    domElement.addEventListener('pointerdown', handlePointerDown);

    // 9. Ciclo de render
    let animationFrameId;
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // 10. Resize
    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      domElement.removeEventListener('pointerdown', handlePointerDown);
      cancelAnimationFrame(animationFrameId);
      renderer.dispose();
      if (domElement.parentElement) {
        domElement.parentElement.removeChild(domElement);
      }
    };
  }, []);

  // Capas reactivas
  useEffect(() => {
    if (modelsRef.current.architecture) {
      modelsRef.current.architecture.visible = !!activeLayers.architecture;
    }
    if (modelsRef.current.electrical) {
      modelsRef.current.electrical.visible = !!activeLayers.electrical;
    }
  }, [activeLayers]);

  // Posición del sol
  useEffect(() => {
    if (!sceneRef.current) return;
    const sunLight = sceneRef.current.getObjectByName("SunLight");
    if (sunLight) {
      // Calcular azimut y elevación aproximados
      const solarElevation = Math.max(0.1, Math.sin(((simHour - 6) / 12) * Math.PI));
      const solarAzimuth = (120 + ((simHour - 6) / 12) * 120) * (Math.PI / 180);
      
      const radius = 50;
      sunLight.position.x = Math.cos(solarAzimuth) * radius;
      sunLight.position.y = solarElevation * radius;
      sunLight.position.z = Math.sin(solarAzimuth) * radius;
    }
  }, [simHour]);

  // Modo de renderizado (Normal, X-Ray, Wireframe)
  useEffect(() => {
    if (!sceneRef.current) return;
    const models = sceneRef.current.children.filter(c => c.isIFCModel);
    
    models.forEach(model => {
      if (!model.material) return;
      const materials = Array.isArray(model.material) ? model.material : [model.material];
      
      materials.forEach(mat => {
        if (renderMode === 'wireframe') {
          mat.wireframe = true;
          mat.transparent = true;
          mat.opacity = 0.3;
        } else if (renderMode === 'xray') {
          mat.wireframe = false;
          mat.transparent = true;
          mat.opacity = 0.3;
        } else {
          mat.wireframe = false;
          mat.transparent = false;
          mat.opacity = 1.0;
        }
        mat.needsUpdate = true;
      });
    });
  }, [renderMode, sceneRef.current]);

  return (
    <div className="relative w-full h-full min-h-[500px] bg-[#050b15] overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {isLoading && (
        <div className="absolute inset-0 bg-[#050b15]/90 backdrop-blur-sm flex flex-col items-center justify-center z-30">
          <div className="w-72 space-y-3 text-center">
            <div className="flex items-center justify-center gap-2 mb-2">
              <span className="w-3 h-3 rounded-full bg-[#c0262d] animate-ping" />
              <span className="font-mono text-xs uppercase tracking-wider text-slate-200 font-semibold">
                Federando Modelos IFC
              </span>
            </div>
            <div className="flex justify-between text-xs text-slate-400 font-mono">
              <span className="truncate pr-2">{statusMessage}</span>
              <span className="text-[#38bdf8] font-bold">{loadingProgress}%</span>
            </div>
            <div className="h-1.5 w-full bg-[#12233f] rounded-full overflow-hidden border border-[#1e3a63]">
              <div
                className="h-full bg-gradient-to-r from-[#b3192b] to-[#38bdf8] transition-all duration-300"
                style={{ width: `${Math.max(loadingProgress, 6)}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-400 font-mono">
              WebAssembly (C++) • Direct IFC Parser
            </p>
          </div>
        </div>
      )}
    </div>
  );
});

export default BimViewer;
