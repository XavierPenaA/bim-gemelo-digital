# Propuesta de Validación Formal del Prototipo de Gemelo Digital BIM + IoT

**Proyecto:** Plataforma de Gemelo Digital basada en Open-BIM e IoT para la Facultad de Arquitectura  
**Investigador:** Xavier Peña  
**Marco Metodológico de Referencia:** *Métodos de Investigación en Ingeniería del Software* (Mario Piattini et al.) / Directrices de Runeson & Höst y Wohlin et al.

---

## 1. Visión General de la Propuesta de Validación

Para validar con rigor científico y técnico el prototipo del Gemelo Digital dentro del alcance real del proyecto, no basta con una sola prueba aislada. Siguiendo el enfoque de **Piattini et al.**, se propone una **estrategia de validación integral y triangulada** compuesta por tres ejes complementarios:

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│                   ESTRATEGIA TRIANGULADA DE VALIDACIÓN FORMAL                    │
├────────────────────────┬────────────────────────────┬────────────────────────────┤
│ EJE 1: BENCHMARKING    │ EJE 2: VALIDACIÓN          │ EJE 3: ESTUDIO DE CASO Y   │
│        TÉCNICO         │        FUNCIONAL FORMAL    │        USABILIDAD EMPÍRICA │
├────────────────────────┼────────────────────────────┼────────────────────────────┤
│ • Rendimiento motor 3D │ • Casos de prueba (Gherkin)│ • Tareas reales en campus  │
│ • FPS, RAM y TTI       │ • Matriz de trazabilidad   │ • Grupo tradicional vs GD  │
│ • Latencia MQTT / WS   │ • Validación de API y QR   │ • Cuestionario SUS / TAM   │
│ • IFC nativo vs .frag  │ • Ingestión y alarmas IoT  │ • Satisfacción de usuario  │
└────────────────────────┴────────────────────────────┴────────────────────────────┘
```

Esta estructura responde a las tres preguntas críticas que cualquier tribunal, revisor de paper o director de investigación exigirá:
1. **¿El sistema es rápido y no colapsa?** $\rightarrow$ Eje 1 (Benchmarking Técnico).
2. **¿El software hace correctamente todo lo que promete sin fallar?** $\rightarrow$ Eje 2 (Validación Funcional Formal).
3. **¿Aporta valor real y es fácil de usar para personas reales?** $\rightarrow$ Eje 3 (Estudio de Caso y Usabilidad).

---

## 2. Eje 1: Benchmarking Técnico (Rendimiento Computacional)

### 2.1 Pregunta de Investigación Técnica
> *¿La arquitectura desacoplada basada en fragmentos binarios (`.frag`) y WebSockets reduce significativamente la latencia y el consumo de recursos frente a visores IFC convencionales al renderizar el modelo institucional de 107 MB de la Facultad de Arquitectura?*

### 2.2 Diseño del Experimento de Benchmarking
* **Entorno de Prueba:** Equipo estándar (CPU Intel Core i7, 16 GB RAM, GPU integrada/dedicada, Google Chrome v128, WebGL 2.0).
* **Tratamientos Comparados:**
  * **Tratamiento A (Baseline tradicional):** Carga y parseo en crudo del archivo `Facultad de Arquitectura Actualización 2018.ifc` (102.2 MB) mediante motor Web-IFC estándar en el cliente.
  * **Tratamiento B (Nuestra propuesta):** Carga del modelo pre-compilado en geometría fragmentada (`.frag`, ~18.4 MB) mediante That Open Engine.
* **Métricas Registradas (Muestreo repetido $N=10$ iteraciones):**
  1. **Time-to-Interactive (TTI):** Segundos desde la petición HTTP hasta la habilitación del control orbital 3D.
  2. **Uso de Memoria Heap JS (RAM):** Megabytes asignados en navegador medidos con `performance.memory`.
  3. **Tasa de Refresco Gráfico (FPS):** Media y percentil 5% durante una trayectoria orbital automatizada de 30 segundos.
  4. **Llamadas de Dibujado (Draw Calls en GPU):** Cantidad de instrucciones de dibujado enviadas a la GPU por cuadro.
  5. **Latencia de Refresco Telemétrico:** Tiempo en milisegundos desde que el broker MQTT publica un paquete hasta la actualización visual en el canvas WebGL.

---

## 3. Eje 2: Validación Funcional Formal (Pruebas de la Aplicación)

Para demostrar que cada módulo de la aplicación opera conforme a especificación y que los flujos no presentan fallas de integración, se diseñan pruebas funcionales estructuradas mediante **casos de prueba formales** y criterios de aceptación en formato *Given-When-Then* (Gherkin):

### 3.1 Módulos a Evaluar y Matriz de Pruebas

| ID Prueba | Módulo Funcional | Escenario / Funcionalidad Evaluada | Criterio de Éxito / Comportamiento Esperado |
| :--- | :--- | :--- | :--- |
| **CP-01** | **Autenticación y RBAC** | Acceso de usuarios diferenciando roles (Admin vs Viewer) con JWT | Admin puede subir modelos y crear sensores; Viewer solo inspecciona y lee telemetría. |
| **CP-02** | **Carga y Conversión BIM** | Carga de archivo `.ifc` en backend y conversión a formato `.frag` | Generación exitosa del archivo binario `.frag`, extracción jerárquica de `IfcSpace` y pisos en base de datos. |
| **CP-03** | **Enlace Espacial (Live Binding)** | Asociación de un sensor lógico con el `GlobalId` de un objeto constructivo | Registro en tabla `model_sensor_links` y vinculación visual en el árbol espacial del visor. |
| **CP-04** | **Ingestión MQTT / WebSocket** | Recepción de telemetría de temperatura/humedad en tiempo real | Al publicar un mensaje en el topic MQTT, la tarjeta de telemetría y el objeto 3D actualizan su valor en $<100$ ms. |
| **CP-05** | **Gestión de Alarmas Críticas** | Sensor reporta un valor que supera el umbral límite configurado | Se genera una fila en la tabla de alarmas, el objeto en el modelo 3D cambia a color de alerta (rojo `#D2070F`) y se activa notificación. |
| **CP-06** | **Generación de Códigos QR** | Generación de lotes de etiquetas QR por espacio arquitectónico | El sistema genera un PDF/ZIP con códigos QR válidos que codifican la URI con el `GlobalId` exacto del bien. |
| **CP-07** | **Escáner QR y Foco 3D** | Escaneo móvil de una etiqueta física con la cámara del dispositivo | La aplicación web abre el modelo, anima suavemente la cámara 3D hacia el objeto vinculado y abre el panel lateral de propiedades. |
| **CP-08** | **Filtrado por Pisos y Capas** | Ocultar/Aislar niveles arquitectónicos en `SpatialTree` / `LayerManager` | Se ocultan todas las geometrías de los pisos no seleccionados manteniendo activos los marcadores de sensores del nivel visible. |

### 3.2 Protocolo de Ejecución de Pruebas Funcionales
1. **Pruebas de API Automatizadas:** Colección de tests en `pytest` (backend FastAPI) para endpoints de autenticación, CRUD de modelos, CRUD de sensores y asociaciones `model_sensor_links`.
2. **Pruebas de Integración End-to-End (E2E):** Pruebas guiadas sobre la interfaz web verificando que la interacción del usuario en React impacta correctamente la base de datos y el motor WebGL.

---

## 4. Eje 3: Estudio de Caso de Mejora y Usabilidad Empírica (Piattini et al.)

### 4.1 Definición del Caso de Estudio (Runeson & Höst / Robert Yin)
* **Objetivo:** Evaluar la eficiencia operativa y la aceptabilidad del Gemelo Digital en tareas reales de gestión de instalaciones frente al método tradicional.
* **Unidad de Análisis (Caso Único Holístico):** Edificio de la Facultad de Arquitectura de la Universidad de Cuenca.
* **Sujetos Participantes:** 8 a 12 participantes (personal de mantenimiento de campus, docentes de talleres y administradores de bienes patrimoniales).

### 4.2 Experimento Operativo Comparativo (Tarea A/B)
Cada participante ejecuta dos misiones típicas de auditoría:
* **Misión 1: Localización de Activos.** Localizar físicamente 3 bienes patrimoniales asignados (un proyector de aula magistral, un tablero eléctrico secundario y una estación de trabajo de laboratorio).
* **Misión 2: Consulta Telemétrica / Reporte de Incidencia.** Verificar si la temperatura del aula supera el rango de confort y registrar una solicitud de revisión.

```
                  DISEÑO EXPERIMENTAL COMPARATIVO
                                 │
         ┌───────────────────────┴───────────────────────┐
         ▼                                               ▼
  [GRUPO CONTROL: MÉTODO TRADICIONAL]             [GRUPO EXPERIMENTAL: GEMELO DIGITAL]
  - Hojas de cálculo Excel impresas               - Aplicación web con Visor 3D y árbol
  - Planos arquitectónicos 2D en PDF              - Escaneo móvil de Códigos QR in situ
  - Inspección visual manual                      - Telemetría en vivo y foco automático
         │                                               │
         └───────────────────────┬───────────────────────┘
                                 ▼
                     MÉTRICAS COMPARADAS:
                     • Tiempo total de ejecución (minutos)
                     • Tasa de error en localización (%)
                     • Carga de trabajo percibida
```

### 4.3 Evaluación de Usabilidad y Aceptación Tecnológica (SUS y TAM)
Al concluir las tareas, cada participante diligencia dos instrumentos psicométricos estandarizados:

1. **System Usability Scale (SUS):** 10 reactivos validados internacionalmente con escala Likert de 1 a 5.
   $$\text{SUS Score} \in [0, 100]$$
   *Criterio de éxito formal:* Un promedio superior a **68 puntos** certifica usabilidad por encima del estándar industrial.
2. **Technology Acceptance Model (TAM):** Mide dos dimensiones clave para la adopción:
   * **Utilidad Percibida (PU):** Grado en que el usuario considera que la herramienta mejora su productividad laboral.
   * **Facilidad de Uso Percibida (PEOU):** Grado en que el usuario considera que interactuar con el visor 3D y los códigos QR no demanda esfuerzo cognitivo excesivo.

---

## 5. Cronograma y Entregables de la Validación

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│                           PLAN DE EJECUCIÓN (4 SEMANAS)                          │
├──────────┬─────────────────────────────────────────────────┬─────────────────────┤
│ Semana   │ Actividades Principales                         │ Entregable          │
├──────────┼─────────────────────────────────────────────────┼─────────────────────┤
│ Semana 1 │ • Automatizar script de benchmarking de FPS/RAM │ Reporte técnico con │
│          │ • Ejecutar mediciones repetidas con el IFC 107MB│ gráficas y tablas   │
├──────────┼─────────────────────────────────────────────────┼─────────────────────┤
│ Semana 2 │ • Diseñar suite de tests unitarios/E2E          │ Matriz de pruebas   │
│          │ • Validar los 8 casos de prueba funcionales     │ funcionales (100%)  │
├──────────┼─────────────────────────────────────────────────┼─────────────────────┤
│ Semana 3 │ • Desplegar etiquetas QR piloto en 2 aulas      │ Sesiones de prueba  │
│          │ • Ejecutar tareas A/B con personal de campus    │ in situ filmadas    │
├──────────┼─────────────────────────────────────────────────┼─────────────────────┤
│ Semana 4 │ • Tabular datos SUS y TAM en software estadístico│ Sección de Resultados│
│          │ • Redactar capítulo/sección de validación       │ en el paper y tesis │
└──────────┴─────────────────────────────────────────────────┴─────────────────────┘
```

---

## 6. Conclusión y Justificación para la Propuesta

Proponer esta validación triangulada es la decisión metodológica más acertada porque:
1. **Cubre el rigor computacional:** El **Benchmarking** demuestra que la arquitectura técnica es óptima, resolviendo el cuello de botella de los 107 MB.
2. **Cubre la calidad del software:** Las **Pruebas Funcionales** demuestran que el prototipo no es una maqueta cosmética, sino un sistema integrado que procesa QR, MQTT, WebSockets y roles.
3. **Cubre el impacto científico y humano:** El **Estudio de Caso + SUS** demuestra que la herramienta resuelve un problema real en la Facultad de Arquitectura con alta satisfacción de los usuarios.
