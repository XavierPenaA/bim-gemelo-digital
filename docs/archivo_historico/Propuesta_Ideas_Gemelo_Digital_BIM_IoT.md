# Diseno Arquitectonico del Gemelo Digital: Multi-IFC, Telemetria MQTT, Inventarios, Control de Acceso y Tecnologias Recomendadas

> **Tipo de Documento:** Especificacion de Diseno, Validacion Conceptual y Seleccion de Tecnologias  
> **Ejes Principales:** Federacion de IFCs (Arquitectura e Inventario), Base de Datos de Telemetria (MQTT en Vivo), Seguridad (Login y RBAC), Trazabilidad Historica  
> **Formato:** Tecnico, Riguroso y sin elementos informales  

---

## 1. Validacion de la Arquitectura Conceptual

La vision planteada es **exactamente la arquitectura de referencia optima** respaldada por la literatura cientifica y las mejores practicas de ingenieria para gemelos digitales en edificaciones:

```text
                                       ESQUEMA GENERAL DEL SISTEMA
                                       
  [SENSORES EN CAMPO]                  [BROKER MQTT]                  [ALMACENAMIENTO]
  - Paneles Solares (Modbus TCP)  ──>  Eclipse Mosquitto  ──┬──>  TimescaleDB / InfluxDB
  - Sensores Confort (ESP32)      ──>  (Publicacion en     │      (Series de Tiempo en Vivo)
  - Medidores Consumo (RS485)     ──>   tiempo real)       │
                                                           └──>  PostgreSQL (Relacional)
                                                                 (Usuarios, Roles, Mapeos)
                                                                 
  [MODELOS BIM FEDERADOS]                                     [SEGURIDAD Y CONTROL]
  - arquitectura.ifc                                       ──>  Login JWT + RBAC
  - inventario_activos.ifc                                      (Admin, Tecnico, Docente,
  - paneles_solares.ifc                                         Estudiante, Operador)
                                                                 
  [HISTORIAL TEMPORAL]                                        [VISUALIZADOR WEB 3D]
  - Historial 1: Telemetria continua                       ──>  Three.js + web-ifc
  - Historial 2: Versiones de IFC e Inventario                  (Renderizado GPU + WebSockets)
```

1. **Base de Datos para Sensores (Tiempo Real via MQTT):** Los sensores de campo (ambientales, paneles solares, medidores electricos) transmiten lecturas mediante MQTT hacia un broker central. Los datos se persisten en una base de datos optimizada para series de tiempo y se emiten simultaneamente a traves de WebSockets hacia el navegador del usuario para actualizar el modelo 3D en menos de 50 milisegundos.
2. **Federacion Modular de Archivos IFC:** El edificio se descompone en modelos independientes:
   * **IFC de Arquitectura:** Muros, pisos, ventanas, puertas, escaleras y recintos espaciales (`IfcSpace`).
   * **IFC de Inventario de Activos:** Mobiliario, proyectores, computadoras de laboratorio, impresoras, extintores, luminarias y equipamiento con codigos patrimoniales o de inventario.
   * **IFC de Sistema Solar y MEP:** Paneles fotovoltaicos, soportes, inversores, bandejas portacables y tableros de distribucion.
3. **Modulo de Seguridad y Control de Acceso (Login y RBAC):** Gestion formal de usuarios con roles diferenciados para restringir funciones sensibles (p. ej. solo administradores pueden subir nuevos IFC o cambiar consignas de equipos).
4. **Modulo de Historial Dual:**
   * **Historial de Telemetria:** Curvas pasadas de generacion solar, consumo y confort termico.
   * **Historial de IFC e Inventarios:** Registro de que activos se incorporaron, movieron o retiraron del edificio, y como evoluciono la infraestructura a lo largo del tiempo.

---

## 2. Estructura de los Modelos IFC Federados

### 2.1 Por que separar Arquitectura de Inventarios y Sistemas Solares
Cargar un archivo unico que contenga la obra civil, las instalaciones de cubierta y cada silla o computadora del edificio satura el rendimiento del navegador. La federacion aporta tres ventajas criticas:
* **Frecuencias de Cambio Diferentes:** La arquitectura casi no cambia en decadas. El sistema solar puede ampliarse cada 2 o 3 anos. El inventario de computadoras y mobiliario cambia semestralmente. Al tener archivos separados, actualizar el inventario no exige reexportar ni revalidar todo el edificio.
* **Control de Permisos de Carga:** El usuario puede encender o apagar capas segun su tarea (p. ej. el gestor de bienes solo activa `inventario_activos.ifc` y `arquitectura.ifc`, mientras que el ingeniero electrico activa `paneles_solares.ifc` y `distribucion_mep.ifc`).
* **Coordenadas Compartidas:** Cada modelo se exporta referenciado al mismo punto origen de coordenadas (`0,0,0` o punto base de proyecto), encajando automaticamente en el visor 3D.

### 2.2 Entidades IFC Clave por Disciplina
* **En `arquitectura.ifc`:** `IfcBuildingStorey` (niveles), `IfcSpace` (aulas, laboratorios, oficinas), `IfcWall`, `IfcWindow`, `IfcDoor`.
* **En `inventario_activos.ifc`:** `IfcFurnishingElement` (mesas, escritorios), `IfcElectricAppliance` (computadoras, pantallas), `IfcFireSuppressionTerminal` (extintores), asignandoles la propiedad `Pset_AssetAccounting.BarCode` o `AssetNumber`.
* **En `paneles_solares.ifc`:** `IfcSolarDevice` (paneles fotovoltaicos), `IfcEnergyConversionDevice` (inversores), con parametros de string y potencia nominal.

---

## 3. Seguridad, Autenticacion y Control de Acceso Basado en Roles (RBAC)

Para que el gemelo digital sea seguro y usable en una organizacion, se define una matriz de control de acceso basada en roles (*Role-Based Access Control*):

| Rol de Usuario | Permisos de Visualizacion | Permisos de Telemetria | Permisos sobre Modelos IFC | Control de Actuadores |
| :--- | :--- | :--- | :--- | :--- |
| **Administrador del Sistema** | Total (todos los edificios y capas) | Total (tiempo real e historicos) | Carga, versionado y borrado de IFCs | Total (reconfiguracion general) |
| **Tecnico de Mantenimiento / Electrico** | Total (enfoque en solar, MEP y tableros) | Tiempo real, historicos y alertas tecnicas | Solo lectura e inspeccion | Ajuste de setpoints y reset de alarmas |
| **Encargado de Inventarios / Activos** | Arquitectura e Inventarios 3D | No aplica | Actualizacion de metadatos de activos | No aplica |
| **Docente / Investigador** | Espacios academicos y planta solar | Descarga de series historicas para analisis | Solo lectura | No aplica |
| **Estudiante / Visitante Publico** | Modo lectura publica (espacios comunes) | Indicadores agregados (balance solar, CO2) | Solo lectura (geometria base) | Bloqueado |

* **Mecanismo de Autenticacion:** Tokens JWT (JSON Web Tokens) transmitidos en las cabeceras HTTP de la API REST y en el saludo inicial de la conexion WebSocket.
* **Seguridad en MQTT:** El broker exige autenticacion con usuario y contrasena o certificados TLS, vinculados a listas de control de acceso (ACLs) para que ningun usuario no autorizado pueda publicar comandos.

---

## 4. Gestion del Historial Dual (Telemetria + Inventarios/IFC)

El gemelo digital implementa dos tipos de trazabilidad temporal:

### 4.1 Historial de Telemetria (Series Temporales)
* Almacena cada medicion con su marca de tiempo (*timestamp* en milisegundos), identificador de sensor y valor numerico.
* Permite consultas de agregacion: consumo medio por hora, generacion solar pico por mes, correlacion entre temperatura exterior y consumo de climatizacion.

### 4.2 Historial de Modelos IFC e Inventarios (Trazabilidad de Activos)
* Registra los cambios de los objetos en el tiempo mediante una tabla relacional:

```sql
CREATE TABLE historial_inventario_activo (
    id SERIAL PRIMARY KEY,
    codigo_patrimonial VARCHAR(50) NOT NULL,    -- 'ACT-COMP-2024-089'
    ifc_global_id VARCHAR(22) NOT NULL,         -- GUID del elemento en el IFC
    espacio_ubicacion_id VARCHAR(50) NOT NULL,  -- 'AULA-204'
    tipo_activo VARCHAR(50) NOT NULL,           -- 'Computadora de Laboratorio'
    estado_operativo VARCHAR(30) NOT NULL,      -- 'OPERATIVO', 'EN_MANTENIMIENTO', 'DADO_DE_BAJA'
    fecha_incorporacion DATE NOT NULL,          -- Fecha de alta
    fecha_modificacion TIMESTAMP NOT NULL,      -- Ultimo movimiento
    responsable VARCHAR(100) NOT NULL
);
```

* **Viaje en el Tiempo (Time-Travel):** Al seleccionar una fecha pasada en la interfaz, el visor 3D consulta que activos estaban dados de alta en esa fecha y los ubica en sus recintos correspondientes, coloreando en rojo los equipos que sufrieron fallas o en amarillo los que estaban en reparacion.

---

## 5. Evaluacion de Tecnologias Recomendadas: Ventajas y Desventajas por Capa

A continuacion se presenta la comparativa exhaustiva de tecnologias para cada componente de este sistema:

### 5.1 Capa de Base de Datos para Sensores (Series de Tiempo)

#### Opcion A: TimescaleDB (Extension de PostgreSQL) — [Recomendada]
* **Principio:** Base de datos relacional PostgreSQL optimizada internamente con particionamiento automatico por tiempo (*Hypertables*).
* **Ventajas:**
  * **Unificacion de Datos:** Permite almacenar en el mismo motor de base de datos la telemetria continua de los sensores, las tablas de usuarios (login/roles), el inventario de activos y los metadatos de los IFCs.
  * **Soporte SQL Estandar Completo:** Permite realizar consultas `JOIN` directas entre los datos de telemetria de un sensor y la tabla de inventario del equipo sin recurrir a software intermediario.
  * **Rendimiento Excepcional:** Capaz de ingerir cientos de miles de muestras por segundo y comprimir datos historicos en mas de un 90%.
* **Desventajas:**
  * Requiere un poco mas de memoria RAM de inicio que motores ultra-minimalistas.

#### Opcion B: InfluxDB (Motor dedicado de Series Temporales)
* **Principio:** Motor especializado exclusivamente en telemetria indexada por marcas temporales y etiquetas (*tags*).
* **Ventajas:**
  * Instalacion sumamente sencilla y dashboards integrados basicos.
  * Politicas automaticas de retencion y purga de datos antiguos (*retention policies*).
* **Desventajas:**
  * **Aislamiento de Datos:** No permite gestionar usuarios relacionales, inventarios complejos ni llaves foraneas. Obliga a mantener una segunda base de datos (PostgreSQL o MySQL) en paralelo, duplicando el mantenimiento.
  * Lenguajes de consulta propietarios (InfluxQL / Flux) con curva de aprendizaje adicional.

#### Opcion C: MongoDB (Base de Datos NoSQL Documental)
* **Principio:** Almacenamiento de documentos JSON flexibles.
* **Ventajas:**
  * Excelente flexibilidad si los sensores cambian frecuentemente de estructura de datos.
* **Desventajas:**
  * Muy ineficiente en almacenamiento y compresion frente a bases de datos especializadas en series de tiempo.
  * Consultas analiticas de agregacion temporal lentas en volumenes masivos de datos.

---

### 5.2 Capa de Broker de Mensajeria MQTT

#### Opcion A: Eclipse Mosquitto — [Recomendada]
* **Principio:** Broker MQTT de codigo abierto en C, ultraligero y de estricta adhesion a los estandares OASIS/ISO.
* **Ventajas:**
  * **Consumo Minimo de Recursos:** Consume menos de 30 MB de RAM; puede ejecutarse en cualquier servidor basico o Raspberry Pi.
  * **Seguridad Robusta:** Soporte nativo para cifrado TLS/SSL, autenticacion de clientes y control de acceso mediante archivos ACL (*Access Control Lists*).
  * **Estabilidad Comprobada:** Es el estandar de facto en la industria de la automatizacion y en los papers de investigacion.
* **Desventajas:**
  * No incluye interfaz web de administracion integrada (requiere herramientas externas como Mosquitto Dynamic Security o Node-RED para gestion visual).

#### Opcion B: EMQX (Erlang MQTT Broker)
* **Principio:** Broker distribuido de nivel empresarial para despliegues masivos.
* **Ventajas:**
  * Panel de control web visual moderno integrado para monitorear conexiones en tiempo real.
  * Motor de reglas interno capaz de guardar directamente en bases de datos sin necesidad de backend intermedio.
* **Desventajas:**
  * Mayor consumo de memoria RAM y mayor complejidad de instalacion.

---

### 5.3 Capa de Autenticacion, Login y Control de Acceso (Auth y RBAC)

#### Opcion A: Autenticacion JWT Nativa en FastAPI + PostgreSQL — [Recomendada]
* **Principio:** Microservicio de autenticacion desarrollado en Python utilizando contrasenas hasheadas (bcrypt) y generacion de tokens de acceso criptograficos (JWT).
* **Ventajas:**
  * **Cero Dependencias Externas:** Se integra en el mismo backend del gemelo digital, facilitando el despliegue en un solo contenedor Docker.
  * **Control Total:** Personalizacion directa de los roles, permisos por espacio o aula y politicas de expiracion de sesion.
  * **Validacion Inmediata en WebSockets:** El token JWT se valida en el apreton de manos del WebSocket, garantizando que solo usuarios autorizados reciban telemetria en vivo.
* **Desventajas:**
  * Requiere escribir los endpoints de registro, recuperacion de contrasena y administracion de perfiles.

#### Opcion B: Keycloak (Identity and Access Management)
* **Principio:** Servidor empresarial abierto de administracion de identidades (SSO, OpenID Connect, OAuth 2.0).
* **Ventajas:**
  * Plataforma visual completa con inicio de sesion unico (Single Sign-On), autenticacion de dos factores (2FA) e integracion con directorios institucionales (LDAP / Active Directory).
* **Desventajas:**
  * Consume considerables recursos de servidor (Java / Quarkus, >1 GB RAM) y anade complejidad a la arquitectura.

---

### 5.4 Capa de Visualizacion y Federacion de Modelos IFC

#### Opcion A: That Open Company (web-ifc + Three.js) — [Recomendada]
* **Principio:** Ecosistema modular de codigo abierto en JavaScript/TypeScript que utiliza WebAssembly (`web-ifc`) para parsear y renderizar modelos IFC federados directamente en el navegador.
* **Ventajas:**
  * **Soporte Nativo de Archivos IFC:** Permite cargar y federar directamente archivos `.ifc` originales (`arquitectura.ifc`, `inventario.ifc`, `solar.ifc`) sin necesidad de conversiones previas ni servidores de preprocesamiento.
  * **100% Codigo Abierto y Gratuito:** Sin costos recurrentes, tokens de consumo ni licencias por usuario.
  * **Manejo Eficiente de Multiples Modelos:** Permite superponer varias disciplinas en una misma escena de Three.js compartiendo la memoria de la GPU y controlando visibilidad por capas.
  * **Soberania Total:** Todo el renderizado y los datos corren en el navegador del cliente; ningun archivo institucional se envia a servidores de terceros.
  * **Acceso Completo a las Propiedades:** Permite buscar y seleccionar elementos por su `GlobalId`, cambiar colores mediante shaders (mapas de calor) y anadir marcadores interactivos sobre cada panel o equipo de inventario.
  * **Optimizacion Opcional a Fragmentos (.frag):** Si un modelo es extraordinariamente pesado (>150 MB), ofrece la posibilidad opcional de preprocesarlo a formato binario `.frag` para reducir tiempos de parseo a milisegundos, aunque no es un requisito para operar.
* **Desventajas:**
  * Cuando se cargan archivos `.ifc` nativos muy voluminosos directamente, el tiempo de parseo inicial en el cliente depende de la CPU del usuario (tarda unos segundos al abrir por primera vez mientras WebAssembly procesa la geometria).

#### Opcion B: Speckle (AEC Data Platform)
* **Principio:** Plataforma abierta que desacopla los modelos de diseno en objetos JSON versionados con servidor propio.
* **Ventajas:**
  * Control de versiones excelente estilo Git (commits y ramas por disciplina).
  * Conectores directos para exportar desde Revit, Rhino o Blender.
* **Desventajas:**
  * Requiere desplegar y mantener un servidor Speckle Server dedicado con PostgreSQL y Redis.

#### Opcion C: Autodesk Platform Services (APS / Forge)
* **Principio:** Plataforma comercial en la nube de Autodesk con visor web propietario (`Autodesk.Viewing`).
* **Ventajas:**
  * Soporte nativo para archivos de Revit y visualizador con herramientas avanzadas integradas (cortes, explosion de piezas).
* **Desventajas:**
  * Modelo de cobro recurrente por consumo de tokens y conversion de archivos.
  * Dependencia absoluta de la nube de Autodesk (*vendor lock-in*).

---

### 5.5 Capa de Backend y Middleware de Integracion

#### Opcion A: FastAPI (Python 3) — [Recomendada]
* **Principio:** Framework moderno de alto rendimiento para desarrollo de APIs asincronas (`asyncio`).
* **Ventajas:**
  * **Compatibilidad Nativa con Inteligencia Artificial:** Dado que los modelos de prediccion solar y mantenimiento predictivo se desarrollan en Python (Scikit-Learn, Pandas, PyTorch), FastAPI permite ejecutarlos directamente en el backend sin puentes complejos.
  * **Soporte de WebSockets de Alta Velocidad:** Permite mantener cientos de conexiones simultaneas con los navegadores para transmitir telemetria con latencia menor a 30 ms.
  * **Generacion Automatica de Documentacion Interactiva:** Produce documentacion OpenAPI (Swagger UI) automaticamente.
* **Desventajas:**
  * Menor ecosistema de componentes visuales prehechos en comparacion con Node.js.

#### Opcion B: Node.js (NestJS / Express)
* **Principio:** Entorno de ejecucion asincrono basado en el motor V8 de JavaScript.
* **Ventajas:**
  * Excelente manejo de flujos de I/O en tiempo real y mismo lenguaje (TypeScript) en backend y frontend.
* **Desventajas:**
  * Complejidad para ejecutar modelos matematicos avanzados o librerias cientificas de machine learning.

---

## 6. Stack Tecnologico Recomendado ("Llave en Mano")

Con base en la evaluacion tecnica y el requerimiento de maxima soberania, bajo costo y alto rendimiento, el stack recomendado se compone de:

```text
                               STACK TECNOLOGICO RECOMENDADO
                               
  CAPA                        TECNOLOGIA SELECCIONADA           ROL ESPECIFICO
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  Sensores e Inversores       Modbus TCP (SunSpec) + ESP32      Adquisicion de variables fisicas
  Pasarela de Borde (Edge)    Node-RED / Microservicio Python   Lectura ciclica y publicacion JSON
  Broker de Telemetria        Eclipse Mosquitto (MQTT con TLS)  Enrutamiento Publish/Subscribe liviano
  Base de Datos Central       TimescaleDB (PostgreSQL)          Series temporales + Usuarios + Inventario
  Servicios Backend           FastAPI (Python Asincrono)        API REST, Seguridad JWT y WebSockets
  Motor 3D y Federacion       That Open Company + Three.js      Carga directa de multiples IFCs nativos
  Frontend de Usuario         Next.js / React + Tailwind CSS    Interfaz web, control de capas y login
  Cuadros de Mando            Chart.js / ECharts                Graficas de balance neto en tiempo real
```

### Justificacion del Stack Seleccionado:
1. **Costo de Licencias:** **$0 (100% software libre y abierto)**.
2. **Soberania de Informacion:** La totalidad de la infraestructura se despliega en un servidor institucional (en contenedores Docker).
3. **Escalabilidad:** TimescaleDB soporta anadir decenas de sensores en el futuro sin modificar la arquitectura.
4. **Mantenibilidad:** Separar la arquitectura en modelos IFC independientes (`arquitectura.ifc`, `inventario_activos.ifc`, `paneles_solares.ifc`) garantiza que el inventario pueda actualizarse periodicamente sin alterar la obra civil ni la instalacion electrica.
