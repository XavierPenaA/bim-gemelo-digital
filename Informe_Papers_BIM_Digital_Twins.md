# Estado del Arte en Building Information Modeling (BIM) y Gemelos Digitales (Digital Twins)

> **Documento:** Informe de Revisión Sistemática y Análisis Tecnológico  
> **Corpus Analizado:** Colección de artículos científicos indexados (2019–2025)  
> **Temática:** Aplicaciones, Plataformas, Protocolos de Comunicación y Despliegue Web de Modelos IFC  

---

## 1. Resumen Ejecutivo

El presente informe sintetiza el estado del arte y las directrices metodológicas extraídas de la literatura científica reciente en el área de **Building Information Modeling (BIM)** y **Gemelos Digitales (Digital Twins - DT)** aplicada a la industria AECO (Arquitectura, Ingeniería, Construcción y Operaciones).

El análisis responde de manera técnica, rigurosa y objetiva a los interrogantes planteados sobre el corpus documental:
1. **Áreas de aplicación actuales:** Identificación de casos de uso y dominios donde se está implementando o investigando el desarrollo de gemelos digitales (eficiencia energética, operación y mantenimiento, infraestructuras de transporte, ciudades inteligentes, patrimonio histórico y procesos constructivos).
2. **Plataformas tecnológicas empleadas:** Comparativa de los entornos comerciales y soluciones de código abierto reportadas en los artículos para la ingestión de datos, gestión espacial y visualización.
3. **Mecanismos y protocolos de comunicación:** Métodos de enlace entre el entorno físico y el entorno digital, protocolos de telemetría IoT, integración con sistemas de gestión de edificios (BMS) y esquemas de sincronización ciber-física.
4. **Técnicas de despliegue y visualización web de modelos IFC:** Procesamiento de archivos IFC (ISO 16739), motores de renderizado gráfico, conversión a formatos ligeros y mecanismos de vinculación unívoca (*binding*) entre sensores físicos y elementos geométricos 3D.
5. **Ventajas y desventajas de las tecnologías identificadas:** Evaluación crítica de los beneficios, limitaciones técnicas y desafíos de interoperabilidad de cada componente tecnológico analizado en los artículos.

> [!IMPORTANTE]
> En la literatura científica, un **Gemelo Digital** se diferencia formalmente de un modelo BIM tradicional por la presencia de un flujo de datos dinámico y en tiempo real. Mientras que BIM proporciona la descripción estática, paramétrica y semántica del activo, el gemelo digital acopla dicha información con telemetría de campo, modelos de comportamiento y algoritmos analíticos para la toma de decisiones operativas.

---

## 2. Áreas de Aplicación de los Gemelos Digitales en la Literatura

El análisis temático del corpus revela que la investigación y aplicación práctica de los gemelos digitales se concentra en siete dominios fundamentales:

```mermaid
mindmap
  root((BIM y Gemelos Digitales))
    Eficiencia Energetica y Sostenibilidad
      Reduccion de emisiones y huella de carbono
      Building Energy Modeling BEM
      Acoplamiento con EnergyPlus e IDA-ICE
      Monitoreo y optimizacion de consumo electrico
    Operacion Mantenimiento y Facility Management
      Mantenimiento Predictivo de equipos
      Gestion de activos con sistemas CMMS
      Conexion de modelos BIM con BMS
      Digital Handover de obra a fase operativa
    Infraestructura Civil y Transporte
      Modelado de puentes BrIM
      Implementacion del estandar IFC 4.3
      Structural Health Monitoring SHM
      Redes ferroviarias y tuneles
    Escala Urbana y Ciudades Inteligentes
      Integracion geoespacial BIM con GIS
      Estandares CityGML y OGC 3D Tiles
      Analisis de metabolismo urbano
      Gestion territorial y de distritos
    Conservacion del Patrimonio Cultural HBIM
      Digitalizacion mediante Laser Scanning TLS
      Modelado parametrico de estructuras historicas
      Analisis estructural por Elementos Finitos FEM
    Tecnologias Habilitadoras Transversales
      Redes de sensores e Internet de las Cosas
      Algoritmos de Inteligencia Artificial y Machine Learning
      Ontologias semanticas BRICK y BOT
      Realidad Extendida AR VR
      Blockchain para trazabilidad de suministros
    Procesos Constructivos Modernos
      Construccion industrializada y modular off-site
      Monitoreo de seguridad ocupacional en obra
      Evaluacion de desempeno y confort post-ocupacion
```

### 2.1 Eficiencia Energética y Descarbonización
Constituye uno de los clústeres con mayor producción científica. Los estudios abordan el uso de gemelos digitales para monitorear el consumo de energía en tiempo real, comparar el comportamiento medido frente a las simulaciones termofísicas (BEM) y optimizar el funcionamiento de sistemas de climatización e iluminación. Los artículos destacan que el uso de gemelos digitales permite reducciones comprobadas de entre un 15% y un 28% en el gasto energético operativo cuando se combinan con algoritmos de control adaptativo.

### 2.2 Operación, Mantenimiento y Facility Management (O&M / FM)
La literatura resalta de forma unánime que la fase de operación y mantenimiento representa entre el 70% y el 80% del costo total del ciclo de vida de un edificio y se extiende en el tiempo entre 15 y 30 veces más que la fase de construcción. Las aplicaciones de gemelos digitales se enfocan en:
* Automatización de órdenes de trabajo vinculando el modelo 3D con sistemas CMMS (*Computerized Maintenance Management Systems*).
* Mantenimiento predictivo de componentes críticos de climatización (HVAC), bombas y redes de tuberías.
* Resolución del problema de traspaso de información (*Digital Handover*), sustituyendo manuales impresos por bases de datos vinculadas a los objetos BIM.

### 2.3 Infraestructuras Civiles y Monitoreo Estructural (BrIM / SHM)
Expansión del concepto BIM hacia infraestructuras lineales y pesadas, impulsada por la aprobación de la norma **ISO 16739-1:2024 (IFC 4.3)**:
* Gemelos digitales de puentes (*Bridge Digital Twins - BDT*) combinando modelos tridimensionales con sensores de deformación, acelerómetros y celdas de carga para evaluar integridad estructural en tiempo real (*Structural Health Monitoring*).
* Modelado y monitoreo de túneles, vías férreas y pavimentos viales.

### 2.4 Integración BIM-GIS a Escala Urbana
Estudios enfocados en salvar la brecha entre el detalle arquitectónico interior (BIM) y el contexto territorial exterior (GIS):
* Gemelos digitales a nivel de distrito y ciudad (*City Digital Twins*).
* Modelado del metabolismo urbano (flujos de agua, energía, materiales y residuos).
* Uso conjunto de estándares IFC y CityGML mediante formatos de visualización geoespacial como OGC 3D Tiles.

### 2.5 Patrimonio Cultural y Heritage BIM (HBIM)
Aplicación de técnicas de captura de la realidad (*Laser Scanning* terrestre, fotogrametría y nubes de puntos) para documentar digitalmente edificaciones históricas, evaluar deterioros mediante simulaciones por elementos finitos (FEM) y planificar intervenciones de rehabilitación y conservación.

---

## 3. Ventajas y Desventajas de las Tecnologías Utilizadas en los Papers

A continuación, se detalla una evaluación crítica y comparativa de las doce tecnologías principales identificadas a lo largo de los artículos analizados:

### 3.1 Building Information Modeling (BIM) y Estándar IFC (ISO 16739)
* **Rol en los Papers:** Actúa como el contenedor espacial, geométrico y paramétrico central del gemelo digital.
* **Ventajas:**
  * Estandarización internacional abierta e independiente de fabricantes (buildingSMART / ISO 16739).
  * Estructuración jerárquica estandarizada (`IfcProject` ➔ `IfcSite` ➔ `IfcBuilding` ➔ `IfcBuildingStorey` ➔ `IfcSpace`).
  * Cada elemento constructivo dispone de un identificador global unívoco e inmutable (`GlobalId` de 22 caracteres base64), indispensable para anclar datos dinámicos.
* **Desventajas:**
  * Formato basado en texto (STEP / ISO 10303-21) con tamaño de archivo excesivo y de procesamiento computacionalmente pesado.
  * Esquema diseñado para datos estáticos; carece de mecanismos nativos eficientes para registrar series temporales de sensores.
  * Pérdida frecuente de información semántica durante las exportaciones desde herramientas comerciales de autoría (Revit, ArchiCAD).

### 3.2 Redes de Sensores e Internet de las Cosas (IoT: MQTT, CoAP, LoRaWAN)
* **Rol en los Papers:** Adquisición física continua de variables del entorno (temperatura, humedad relativa, concentración de CO₂, consumo de energía eléctrica, presencia humana).
* **Ventajas:**
  * Alta disponibilidad de hardware de bajo costo y microcontroladores programables (ESP32, Raspberry Pi).
  * Protocolos ligeros y eficientes como MQTT, basados en Publish/Subscribe, con cabeceras mínimas y bajo consumo de ancho de banda.
  * LoRaWAN permite cobertura inalámbrica a varios kilómetros de distancia con bajo consumo de energía en nodos alimentados por baterías.
* **Desventajas:**
  * Dispositivos de bajo costo presentan susceptibilidad a derivas de calibración con el tiempo (especialmente sensores químicos de gas).
  * Heterogeneidad en los esquemas de datos: ausencia de un estándar universal para la carga útil (*payload*) JSON.
  * Riesgos de ciberseguridad en redes sin segmentación o con dispositivos sin soporte criptográfico avanzado.

### 3.3 Sistemas de Automatización de Edificios (BMS) y Protocolos Industriales (BACnet, Modbus)
* **Rol en los Papers:** Integración con la infraestructura de control preexistente en las edificaciones (equipos HVAC, subestaciones eléctricas, bombas de agua).
* **Ventajas:**
  * Alta fiabilidad y tolerancia a fallos en entornos operativos continuos.
  * Capacidad de control determinista en tiempo real directamente en los controladores de campo.
  * Protocolos de amplia adopción industrial (BACnet/IP bajo ISO 16484-5 y Modbus RTU/TCP).
* **Desventajas:**
  * Ecosistemas tradicionalmente cerrados con costos elevados por licencias de software o pasarelas de exportación.
  * Conectividad diseñada para redes aisladas locales, requiriendo puentes de traducción hacia arquitecturas IP/web modernas.
  * Carencia de vinculación visual o contextual con modelos tridimensionales.

### 3.4 Plataformas de Gemelos Digitales Comerciales en la Nube
* **Entornos Reportados:** Autodesk Platform Services (APS / Tandem), Microsoft Azure Digital Twins (ADT), AWS IoT TwinMaker, Bentley iTwin.
* **Ventajas:**
  * Despliegue rápido con servicios preconfigurados de escalabilidad y alta disponibilidad.
  * Motores de visualización propietarios capaces de realizar streaming por fragmentos de modelos masivos.
  * Modelado formal de relaciones mediante lenguajes semánticos como DTDL (Azure Digital Twins).
* **Desventajas:**
  * Costos recurrentes elevados (OPEX) por suscripción, consumo de cómputo en la nube o procesamiento de mensajes.
  * Dependencia estricta de proveedores tecnológicos (*vendor lock-in*).
  * Pérdida de soberanía sobre la ubicación física y gobernanza de los datos de la edificación.

### 3.5 Plataformas y Componentes de Código Abierto (Open Source)
* **Entornos Reportados:** ThingsBoard Community Edition, That Open Company (web-ifc / IFC.js), Speckle, Eclipse Mosquitto, Node-RED, InfluxDB.
* **Ventajas:**
  * Cero costo de licenciamiento de software.
  * Soberanía absoluta: despliegue local (*on-premise*) en la infraestructura del usuario o institución.
  * Código fuente completamente accesible, auditable y adaptable para fines de investigación o personalización técnica.
* **Desventajas:**
  * Mayor demanda de competencias técnicas internas en ingeniería de software, contenedores (Docker) y administración de servidores.
  * Inexistencia de acuerdos de nivel de servicio (SLA) comerciales directos.

### 3.6 Motores de Renderizado Gráfico Web 3D (WebGL, Three.js, WebAssembly)
* **Rol en los Papers:** Visualización tridimensional e interactividad en navegadores web sin necesidad de software instalado.
* **Ventajas:**
  * Compatibilidad multiplataforma universal sobre estándares web abiertos.
  * El uso de WebAssembly (`web-ifc`) permite compilar motores en C++ que triangulan la geometría en el cliente a más de 150.000 polígonos por segundo.
  * Soporte para shaders dinámicos que posibilitan generar mapas de calor (*heatmaps*) y resaltar estados de alarma visual en los recintos.
* **Desventajas:**
  * Elevado consumo de memoria RAM en el navegador cliente cuando se cargan archivos IFC superiores a 200 MB sin simplificar.
  * Requiere técnicas de optimización gráfica avanzada (descarte de oclusiones, instanciado y niveles de detalle).

### 3.7 Ontologías y Modelos Semánticos (BRICK Schema, W3C BOT, SOSA/SSN)
* **Rol en los Papers:** Formalización del conocimiento y relaciones lógicas entre espacios físicos, equipos mecánicos y sensores.
* **Ventajas:**
  * Permite ejecutar consultas analíticas complejas mediante SPARQL que trascienden las capacidades de bases de datos relacionales tradicionales.
  * Estandarización de conceptos independiente del fabricante de los dispositivos.
  * Resuelve la limitación de IFC para representar flujos dinámicos de control y redes de sensórica.
* **Desventajas:**
  * Curva de aprendizaje técnica pronunciada en tecnologías de la Web Semántica (RDF, OWL, SPARQL).
  * Carencia de herramientas maduras y totalmente automáticas para la conversión de esquemas IFC a grafos BRICK.

### 3.8 Simulación Energética de Edificios (BEM: EnergyPlus, OpenStudio, IDA-ICE)
* **Rol en los Papers:** Modelado termofísico para evaluar el comportamiento pasivo, cargas térmicas y demandas energéticas.
* **Ventajas:**
  * Cálculo estandarizado y riguroso de balances termodinámicos y radiación solar.
  * Capacidad para simular escenarios hipotéticos de rehabilitación energética antes de ejecutar obras físicas.
* **Desventajas:**
  * Brecha entre el consumo simulado y el medido en operación real (*Energy Performance Gap*), atribuible a imprecisiones de ocupación.
  * Tiempos de cálculo lentos que impiden su ejecución directa en lazos de control de respuesta inmediata.

### 3.9 Inteligencia Artificial y Machine Learning
* **Rol en los Papers:** Mantenimiento predictivo, pronóstico de carga eléctrica y detección de anomalías de funcionamiento.
* **Ventajas:**
  * Capacidad para inferir relaciones multivariables complejas a partir de series de datos históricos.
  * Reducción de costos de mantenimiento al anticipar averías antes de que ocurran interrupciones del servicio.
* **Desventajas:**
  * Dependencia estricta de la calidad y volumen de datos históricos de entrenamiento.
  * Dificultad para explicar el razonamiento interno de modelos basados en redes neuronales profundas (*black box*).

### 3.10 Captura de la Realidad y Nubes de Puntos (TLS, LiDAR, Fotogrametría)
* **Rol en los Papers:** Levantamiento tridimensional de alta resolución de condiciones as-built y patrimonio histórico.
* **Ventajas:**
  * Precisión dimensional milimétrica de geometrías existentes.
  * Detección gráfica de deformaciones, fisuras o desviaciones constructivas.
* **Desventajas:**
  * Costo elevado del equipamiento de escaneo láser terrestre.
  * La transformación de nubes de puntos densas en modelos paramétricos estructurados (*Scan-to-BIM*) sigue requiriendo una considerable intervención manual.

### 3.11 Sistemas de Información Geográfica (GIS) y Formatos Geoespaciales
* **Rol en los Papers:** Contextualización del edificio o infraestructura dentro del entorno territorial y urbano.
* **Ventajas:**
  * Manejo estandarizado de sistemas de referencia de coordenadas globales y análisis geoespacial.
  * Formatos como OGC 3D Tiles permiten el streaming jerárquico progresivo de grandes volúmenes de geometría tridimensional.
* **Desventajas:**
  * Complejidad técnica para convertir y acoplar geometrías arquitectónicas detalladas (BIM) en capas geoespaciales sin pérdida de consistencia.

### 3.12 Blockchain y Contratos Inteligentes
* **Rol en los Papers:** Registro inmutable de transacciones, cadenas de suministro de materiales y bitácoras de mantenimiento.
* **Ventajas:**
  * Transparencia, inmutabilidad y auditoría descentralizada de registros.
* **Desventajas:**
  * Alta complejidad de implementación con escaso beneficio directo sobre la operación termomecánica diaria del edificio.
  * Tecnología en fase experimental dentro de la industria AECO.

---

### 3.13 Matriz Comparativa de Tecnologías Analizadas

| Tecnología | Madurez en la Literatura | Costo de Adopción | Complejidad Técnica | Impacto en la Operación |
| :--- | :--- | :--- | :--- | :--- |
| **Modelado BIM / IFC** | Alto (Consolidado) | Medio | Media | Fundamental (Núcleo geométrico/semántico) |
| **Sensores IoT con MQTT** | Alto (Consolidado) | Bajo | Baja - Media | Muy Alto (Alimenta la telemetría en vivo) |
| **Integración con BMS (BACnet)** | Alto (Estándar industrial) | Medio | Media | Alto (Permite acceso a sistemas HVAC y tableros) |
| **Plataformas Cloud Propietarias** | Alto (Comercial) | Alto (OPEX recurrente) | Baja | Medio - Alto (Riesgo de bloqueo de proveedor) |
| **Plataformas Abiertas (ThingsBoard)** | Alto (Comunidad global) | Muy Bajo (Cero licencias) | Media | Muy Alto (Control total de telemetría y reglas) |
| **Visor Web (web-ifc / Three.js)** | Alto (Madurez WASM) | Muy Bajo (Código abierto) | Media | Muy Alto (Visualización universal sin intermediarios) |
| **Ontologías Semánticas (BRICK)** | Medio (En expansión) | Bajo | Alta | Alto (Facilita consultas cruzadas de control) |
| **Simulación Energética (EnergyPlus)**| Alto (Validado) | Bajo | Alta | Medio (Aislado de la operación en tiempo real) |
| **Machine Learning Predictivo** | Medio - Alto | Bajo (Librerías libres) | Alta | Alto (Exige historial prolongado de datos) |
| **Captura Láser (Scan-to-BIM)** | Alto (Consolidado) | Alto (Equipamiento) | Alta | Medio (Específico para levantamientos iniciales) |
| **GIS y OGC 3D Tiles** | Alto (Estándar OGC) | Medio | Media - Alta | Alto (Indispensable para escalas de campus y ciudad) |
| **Blockchain en Construcción** | Bajo (Fase conceptual) | Medio - Alto | Muy Alta | Bajo (Aportación marginal al gemelo operativo) |

---

## 4. Plataformas de Gemelos Digitales: Comercial vs. Código Abierto

En los artículos analizados se evidencia una división clara entre dos corrientes de implementación de gemelos digitales:

```mermaid
graph TD
    subgraph Plataformas Comerciales Propietarias
        APS["Autodesk Platform Services (APS y Tandem)"]
        ADT["Microsoft Azure Digital Twins (ADT)"]
        AWS["AWS IoT TwinMaker"]
        ITWIN["Bentley iTwin Platform"]
    end
    subgraph Ecosistema Abierto y Modular (Open Source)
        TB["ThingsBoard Community Edition"]
        SPK["Speckle (AEC Data Platform)"]
        TOC["That Open Company (web-ifc y Three.js)"]
        NR["Node-RED + Eclipse Mosquitto"]
        INFLUX["InfluxDB (Series Temporales)"]
    end
    
    DataIngest["Ingesta IoT y BMS"] --> TB
    DataIngest --> NR
    DataIngest --> ADT
    
    BIMModel["Modelos IFC / Revit"] --> TOC
    BIMModel --> SPK
    BIMModel --> APS
    BIMModel --> ITWIN
    
    TB --> INFLUX
    NR --> INFLUX
    TOC --> UI_Out["Visor Web 3D Unificado"]
```

### 4.1 Enfoque Comercial Propietario
* **Autodesk Tandem / Autodesk Platform Services (APS):** Especializado en la conversión de archivos de autoría Revit al formato binario optimizado **SVF2** para visualización fluida en `Autodesk.Viewing`. Su adopción en la literatura está vinculada a proyectos corporativos con flujos de trabajo cerrados en productos Autodesk.
* **Microsoft Azure Digital Twins (ADT):** Plataforma orientada a la creación de grafos de conocimiento operacional mediante el lenguaje declarativo **DTDL (Digital Twins Definition Language / JSON-LD)**. No proporciona visualizador 3D propio, delegando la capa gráfica en motores de juego (Unity, Unreal Engine) o librerías web (Babylon.js).
* **AWS IoT TwinMaker:** Integra conectores hacia servicios analíticos (AWS SiteWise) y dashboards técnicos basados en **Grafana**, utilizando archivos convertidos a glTF para el renderizado tridimensional.
* **Bentley iTwin:** Plataforma orientada a grandes infraestructuras lineales y civiles, basada en el framework abierto `iTwin.js` y bases de datos relacionales indexadas espacialmente (iModel).

### 4.2 Enfoque de Código Abierto (Open Source)
* **ThingsBoard Community Edition:** Plataforma integral para la administración de dispositivos IoT, provisión de credenciales, ingesta por MQTT/HTTP/CoAP, almacenamiento y ejecución de flujos lógicos con un motor de reglas (*Rule Engine*). Permite incrustar visores 3D como widgets HTML5/JavaScript.
* **That Open Company (web-ifc / Three.js):** El conjunto de herramientas abierto más empleado en la literatura reciente para la lectura, parseo e inspección de modelos IFC en la web mediante WebAssembly, sin enviar información a servidores externos.
* **Speckle:** Plataforma de datos orientada a la descomposición de modelos de edificación en objetos atómicos JSON, proporcionando control de versiones colaborativo y APIs GraphQL.
* **Stack Clásico de Telemetría (Mosquitto + Node-RED + InfluxDB + Grafana):** Arquitectura ampliamente referenciada en pruebas de concepto académicas debido a su estabilidad, ligereza computacional y sencillez de configuración.

---

## 5. Comunicaciones, Protocolos y Sincronización Ciber-Física

La conexión entre el activo físico y el gemelo digital exige una infraestructura de comunicaciones estructurada que soporte diversos requerimientos de ancho de banda y latencia:

```mermaid
graph LR
    subgraph "Nivel de Campo (Edificacion)"
        S_Env["Sensores Ambientales (Temperatura, CO2)"]
        S_Pwr["Medidores de Potencia y Energia"]
        BMS_Dev["Controladores de Climatizacion (HVAC)"]
    end

    subgraph "Pasarelas de Borde (Edge Gateways)"
        ESP32["Microcontroladores ESP32 (Wi-Fi / LoRa)"]
        GW_Edge["Pasarela de Borde (Node-RED)"]
    end

    subgraph "Capa de Servidor e Ingesta"
        Broker_MQTT["Broker MQTT (Eclipse Mosquitto)"]
        Bridge_BACnet["Pasarela BACnet / Modbus a MQTT"]
    end

    subgraph "Capa de Aplicacion del Gemelo Digital"
        TSDB["Base de Datos de Series Temporales (InfluxDB)"]
        API_Server["Servidor Backend (FastAPI / WebSockets)"]
        Web_Viewer["Visor Web 3D (Three.js / web-ifc)"]
    end

    S_Env -->|I2C / GPIO| ESP32
    ESP32 -->|MQTT sobre Wi-Fi| Broker_MQTT
    S_Pwr -->|RS485 / Modbus RTU| GW_Edge
    BMS_Dev -->|BACnet IP| Bridge_BACnet
    Bridge_BACnet -->|Publicacion MQTT| Broker_MQTT

    Broker_MQTT -->|Persistencia Continua| TSDB
    Broker_MQTT -->|Transmision Instantanea| API_Server
    API_Server -->|WebSockets (<50ms)| Web_Viewer
```

### 5.1 Protocolos de Red Dominantes en la Literatura
1. **MQTT (Message Queuing Telemetry Transport):** Protocolo estándar para la transmisión de telemetría IoT debido a su baja sobrecarga, modelo Publish/Subscribe y jerarquía flexible de tópicos (`edificio/piso/recinto/sensor/magnitud`).
2. **BACnet/IP (ISO 16484-5):** Protocolo utilizado para dialogar con los sistemas existentes de climatización y control del edificio, traduciendo variables operativas a mensajes MQTT mediante pasarelas intermedias.
3. **Modbus RTU / TCP:** Estándar industrial sobre bus serial RS-485 para la lectura de analizadores de redes eléctricas e integración de subestaciones.
4. **WebSockets:** Canal dúplex permanente entre el servidor y el navegador web del usuario, fundamental para transmitir lecturas de sensores con latencia inferior a 50 ms y modificar la apariencia del modelo 3D en tiempo real.

### 5.2 Sincronización Ciber-Física Bidireccional
La literatura formaliza cinco niveles de madurez para los gemelos digitales:
* **Nivel 1 (Modelo Digital):** Flujo de datos manual y estático entre el objeto físico y el virtual.
* **Nivel 2 (Sombra Digital):** Flujo automático unidireccional desde el objeto físico hacia el virtual (monitoreo en tiempo real).
* **Nivel 3 (Gemelo Digital Básico):** Flujo bidireccional completamente automatizado: los cambios en el modelo digital alteran parámetros del objeto físico mediante actuadores.
* **Nivel 4 (Gemelo Digital Predictivo):** Integración de modelos predictivos y algoritmos de machine learning para anticipar eventos operativos.
* **Nivel 5 (Gemelo Digital Autónomo):** Capacidad de auto-optimización y control adaptativo de lazo cerrado sin supervisión humana directa.

---

## 6. Despliegue y Visualización Web de Modelos IFC

Uno de los principales problemas técnicos abordados en la literatura consiste en resolver el conflicto entre el formato **IFC (ISO 16739)** y los **motores gráficos web**:

```mermaid
graph TD
    subgraph "Pipeline 1: Renderizado en Cliente con WebAssembly"
        IFC_1[".ifc Original en Servidor"] --> Download_Client["Descarga directa al Navegador"]
        Download_Client --> WASM_Engine["web-ifc (C++ / WebAssembly)"]
        WASM_Engine --> Triangles_RAM["Triangulacion en Memoria RAM"]
        Triangles_RAM --> ThreeJS_1["Renderizado WebGL (Three.js)"]
    end

    subgraph "Pipeline 2: Preprocesamiento en Servidor (glTF / GLB)"
        IFC_2[".ifc Original"] --> Server_Parser["IfcOpenShell (Python / C++)"]
        Server_Parser --> GLB_File["Generacion de Mallas glTF / GLB"]
        Server_Parser --> DB_Props["Almacenamiento de Propiedades en BD"]
        GLB_File --> Loader_2["GLTFLoader optimizado en Three.js"]
        DB_Props --> API_Metadata["API REST de Consulta de Atributos"]
        Loader_2 --> ThreeJS_2["Renderizado de Alta Eficiencia GPU"]
    end

    subgraph "Pipeline 3: Streaming Espacial Jerarquico (OGC 3D Tiles)"
        IFC_3[".ifc + Contexto Geoespacial"] --> Tiles_Tool["Conversor a 3D Tiles"]
        Tiles_Tool --> OGC_Tiles["OGC 3D Tiles (b3dm / i3dm)"]
        OGC_Tiles --> Cesium_Engine["Motor CesiumJS / Three-3Dtiles"]
        Cesium_Engine --> Stream_Camera["Streaming progresivo por distancia y camara"]
    end
```

### 6.1 El Desafío de Representación Geométrica
* **Formato IFC (STEP / ISO 10303-21):** Almacena la geometría mediante fórmulas paramétricas, extrusiones (`IfcExtrudedAreaSolid`), operaciones booleanas constructivas (CSG) y árboles de composición semántica. **Las tarjetas gráficas (GPU) no procesan fórmulas paramétricas directamente.**
* **Entornos Gráficos Web (WebGL / WebGPU):** Exigen **mallas poligonales trianguladas indexadas** almacenadas en buffers de memoria con coordenadas de vértices, normales y texturas.

### 6.2 Estrategias de Despliegue Identificadas
1. **Pipeline WebAssembly en Cliente (`web-ifc` / That Open Company):**
   * El navegador descarga el archivo `.ifc` sin procesar y ejecuta el parseo local mediante C++ compilado a WebAssembly en un hilo secundario (*Web Worker*).
   * **Aplicabilidad:** Excelente para inspeccionar el árbol semántico completo de la edificación sin requerir infraestructura de conversión en servidor.
2. **Pipeline de Pre-conversión en Servidor (IfcOpenShell a glTF/GLB):**
   * El archivo IFC se convierte en el servidor a formato binario `.glb` (comprimido con Draco o meshopt) y los metadatos se almacenan en una base de datos relacional (PostgreSQL).
   * **Aplicabilidad:** Recomendado para gemelos digitales en producción, reduciendo el tamaño del archivo en más de un 80% y permitiendo carga instantánea en teléfonos y computadoras modestas.
3. **Pipeline de Streaming con OGC 3D Tiles:**
   * Segmentación espacial jerárquica (HLOD) de las edificaciones y su contexto topográfico. El cliente solo descarga la geometría relevante para el campo visual actual de la cámara.
   * **Aplicabilidad:** Indispensable para gemelos digitales a escala de campus universitario o ciudad inteligente.

### 6.3 Mecanismo de Vinculación (*Binding*) Sensor ➔ Elemento 3D
Para que un sensor físico modifique dinámicamente un objeto o recinto en el visor web, los artículos implementan el siguiente mecanismo:

```mermaid
sequenceDiagram
    autonumber
    participant Sensor as "Sensor Fisico en Campo"
    participant Broker as "Broker MQTT"
    participant Backend as "Servicio Backend / BD"
    participant Frontend as "Visor Web 3D (Three.js)"

    Note over Frontend: Carga la escena 3D.<br/>Cada elemento contiene su GlobalId IFC unico.
    Sensor->>Broker: Publica telemetria: topico/temperatura {"valor": 26.8}
    Broker->>Backend: Ingesta del dato y registro historico
    Backend->>Frontend: Envio por WebSockets: {"global_id": "2O2$U$point$guid", "valor": 26.8, "alerta": true}
    Note over Frontend: 1. Busca el objeto por GlobalId en memoria<br/>2. Modifica el material visual (mapa de calor)<br/>3. Actualiza el panel informativo sobre el recinto
```

1. **Uso del `GlobalId` IFC:** Cada objeto en el estándar IFC hereda de `IfcRoot` y posee un `GlobalId` alfanumérico único de 22 caracteres (p. ej. `2O2$U$point$guid`). Este identificador se conserva al exportar la geometría hacia Three.js.
2. **Tabla de Mapeo Relacional:**
   Una base de datos registra la correspondencia entre los canales de telemetría y los elementos del modelo:
   * `ID_Sensor` (físico) ➔ `Tópico MQTT` ➔ `IFC GlobalId` (modelo 3D) ➔ `Nombre de Espacio / Activo`.
3. **Representación Gráfica Reactiva:**
   Al recibir actualizaciones vía WebSockets, el frontend localiza la malla asociada y altera el color del material (interpolando entre verde, amarillo y rojo) para representar mapas térmicos o estados de falla en tiempo real.

---

## 7. Ontologías y Enlazado Semántico de Datos (Linked Building Data)

Diversos artículos señalan que el esquema IFC resulta insuficiente para modelar la lógica operativa y las observaciones dinámicas de sensores. Como respuesta, la comunidad científica adopta el uso de ontologías semánticas basadas en estándares W3C (RDF/OWL):

```mermaid
graph TD
    subgraph "Topologia Espacial (W3C LBD)"
        BOT["BOT (Building Topology Ontology)<br>bot:Site ➔ bot:Building ➔ bot:Storey ➔ bot:Space"]
    end
    
    subgraph "Sistemas Mecanicos y Puntos de Medicion"
        BRICK["BRICK Schema<br>brick:HVAC_Zone, brick:Air_Handling_Unit, brick:Temperature_Sensor"]
    end
    
    subgraph "Observaciones y Actuacion IoT"
        SOSA["SOSA / SSN (W3C)<br>sosa:Sensor, sosa:Observation, sosa:ObservableProperty"]
    end

    BOT -->|bot:containsZone| BRICK
    BRICK -->|hasPoint| SOSA
    BOT -.->|Vinculacion por URI y GlobalId| IFC["Modelo Geometrico IFC (ISO 16739)"]
```

* **BRICK Schema:** Diseñado específicamente para edificios inteligentes. Modela relaciones lógicas funcionales como `sensor_01 isPointOf unidad_climatizacion` y `unidad_climatizacion feedsAirTo Aula_101`.
* **BOT (Building Topology Ontology):** Esquema conceptual minimalista del W3C que define sitios, edificios, niveles y recintos espaciales, sin la sobrecarga computacional de `ifcOWL`.
* **SOSA/SSN (Sensor, Observation, Sample, and Actuation):** Marco ontológico universal del W3C para modelar formalmente la interacción entre dispositivos físicos, las propiedades observadas y los valores capturados en el tiempo.

---

## 8. Arquitectura de Referencia Modular para Gemelos Digitales

A partir de la síntesis de las mejores prácticas identificadas en la literatura científica, se consolida una arquitectura de referencia estructurada en cinco capas, orientada a la máxima interoperabilidad y soberanía de datos:

```mermaid
graph TD
    subgraph "Capa 1: Hardware y Nivel de Campo (Edge)"
        C1_A["Nodos Ambientales: Microcontroladores con sensores de confort"]
        C1_B["Nodos Electricos: Analizadores de redes en tableros de distribucion"]
        C1_C["Nodos Mecanicos: Sensores de flujo, vibracion y nivel de tanques"]
        C1_D["Sistemas Existentes: Controladores HVAC integrados por BMS"]
    end

    subgraph "Capa 2: Red y Comunicaciones"
        C2_A["Red Inalambrica Local (Wi-Fi con VLAN dedicada a IoT)"]
        C2_B["Red de Larga Distancia (LoRaWAN para exteriores y areas remotas)"]
        C2_C["Broker Central de Telemetria: Servidor MQTT con autenticacion TLS"]
    end

    subgraph "Capa 3: Almacenamiento y Gestion de Datos"
        C3_A["Base de Datos de Series Temporales (InfluxDB) para telemetria continua"]
        C3_B["Base de Datos Relacional y Espacial (PostgreSQL + PostGIS) para metadatos"]
        C3_C["Servidor de Almacenamiento de Objetos para modelos IFC y mallas glTF"]
        C3_D["Triplestore Semantico (RDF / SPARQL) para ontologias BRICK y BOT"]
    end

    subgraph "Capa 4: Analitica e Inteligencia del Gemelo Digital"
        C4_A["Motor de Reglas y Eventos para disparo de alarmas y enrutamiento"]
        C4_B["Servicios de Machine Learning para prediccion de demanda energetica"]
        C4_C["Modulo de Gestion de Mantenimiento y generacion de ordenes de trabajo"]
    end

    subgraph "Capa 5: Aplicacion y Visualizacion Web"
        C5_A["Visor 3D Web interactivo basado en Three.js y WebAssembly"]
        C5_B["Portal Web de Usuario con actualizacion en tiempo real via WebSockets"]
        C5_C["Paneles de Control y Graficas de Telemetria (Grafana / ECharts)"]
    end

    C1_A --> C2_A
    C1_B --> C2_A
    C1_C --> C2_B
    C1_D --> C2_A
    
    C2_A --> C2_C
    C2_B --> C2_C
    
    C2_C --> C3_A
    C2_C --> C4_A
    
    C3_A --> C4_B
    C3_B --> C4_C
    
    C4_A --> C5_B
    C4_B --> C5_C
    C3_C --> C5_A
    C3_A --> C5_A
```

---

## 9. Distribución Metodológica de los Artículos Analizados

```mermaid
pie title Distribucion Metodologica del Corpus (n=65)
    "Revisiones Sistematicas de Literatura (SLR)" : 28
    "Analisis Bibliometricos y Cienciometricos" : 18
    "Propuestas de Frameworks y Arquitecturas" : 9
    "Estudios de Caso y Pruebas de Concepto" : 6
    "Metodologias Mixtas (Revision + Framework)" : 4
```

```mermaid
quadrantChart
    title Nivel de Madurez Tecnologica vs. Impacto en la Operacion
    x-axis Baja Madurez Tecnica --> Alta Madurez Tecnica
    y-axis Bajo Impacto Operativo --> Alto Impacto Operativo
    quadrant-1 Adoptar Inmediatamente
    quadrant-2 Prioridad de Investigacion
    quadrant-3 Monitoreo Pasivo
    quadrant-4 Optimizacion Incremental
    Modelado BIM Parametrico: [0.85, 0.75]
    IoT Telemetria MQTT: [0.80, 0.85]
    Despliegue Web-IFC con WebAssembly: [0.65, 0.80]
    Bases de Datos de Series Temporales: [0.85, 0.70]
    Prediccion ML de Demanda Energetica: [0.45, 0.85]
    Ontologias BRICK y BOT: [0.40, 0.75]
    Control Ciber-Fisico Bidireccional: [0.25, 0.90]
    Scan-to-BIM Automatizado: [0.35, 0.65]
    Metaverso y Realidad Extendida: [0.30, 0.40]
    Blockchain para Trazabilidad: [0.20, 0.35]
```

---

## 10. Conclusiones y Respuestas a las Preguntas Guía

### 1. ¿Qué se está haciendo en la literatura actual?
* **Consolidación Teórica y Conceptual:** La alta proporción de revisiones sistemáticas (~71%) refleja que el campo está definiendo sus estándares, taxonomías y protocolos de evaluación empírica.
* **Transición de BIM hacia Gemelos Digitales:** BIM se concibe como la infraestructura de datos base (estática y paramétrica), sobre la cual el gemelo digital superpone telemetría temporal continua, modelos de comportamiento físico y algoritmos de optimización.
* **Casos de Uso Predominantes:** Eficiencia energética y reducción de carbono en edificios comerciales y educativos; mantenimiento predictivo de climatización; y extensión hacia infraestructuras lineales (puentes y ferrocarriles) bajo la norma IFC 4.3.

### 2. ¿Qué plataformas se están utilizando?
* En el **sector comercial**, destacan **Autodesk Tandem / APS** para proyectos integrados en el ecosistema Revit, y **Microsoft Azure Digital Twins** para modelado lógico de grafos empresariales.
* En la **investigación aplicada y proyectos con exigencia de soberanía de datos**, predomina la integración de componentes abiertos: **ThingsBoard** para la capa de telemetría IoT y reglas operativas, acoplado con **That Open Company (web-ifc)** o **Speckle** para la gestión y visualización geométrica BIM.

### 3. ¿Cómo se comunican los componentes y el IoT?
* **MQTT** es el protocolo de transporte preferente debido a su bajo consumo de recursos y estructura jerárquica de publicación y suscripción.
* Los sistemas de climatización e instalaciones preexistentes se integran mediante pasarelas de traducción de protocolos industriales como **BACnet/IP** y **Modbus RTU** hacia MQTT.
* La actualización de la interfaz de usuario en el navegador se realiza mediante **WebSockets** o **Server-Sent Events (SSE)**, logrando latencias de respuesta menores a 50 milisegundos.

### 4. ¿Cómo desplegar un modelo IFC en la web?
* Debido a que el estándar IFC es un formato paramétrico y estructurado en texto (STEP), no puede ser procesado directamente por tarjetas gráficas en navegadores.
* Se identifican dos flujos principales:
  * **Renderizado WebAssembly en Cliente (`web-ifc` / Three.js):** Permite cargar el archivo `.ifc` directamente en el navegador, preservando todas las propiedades semánticas y relaciones espaciales sin servidores de conversión externos.
  * **Pre-conversión en Servidor (IfcOpenShell a glTF/GLB):** Convierte el IFC a una malla binaria optimizada `.glb` y guarda los metadatos en bases de datos relacionales, permitiendo una carga ultrarrápida en cualquier dispositivo.
* La **vinculación dinámica (*binding*)** se resuelve unívocamente asociando el **`GlobalId` IFC** de cada espacio o componente físico con el identificador del sensor en una tabla de base de datos, lo que permite modificar dinámicamente materiales (mapas de calor térmicos) y renderizar gráficas interactivas al seleccionar el elemento en el visor 3D.
