# Guía de Validación Empírica en Ingeniería del Software y Definición de Benchmarking

> **Referencia Principal:** *Métodos de Investigación en Ingeniería del Software*, Mario Piattini, Félix García, Marcela Genero, Francisco Ruiz (Editorial Ra-Ma / Red Temática de Investigación en Ingeniería del Software).

---

## 1. ¿A qué nos referimos con Benchmarking?

En informática e ingeniería del software, **Benchmarking (o Evaluación Comparativa de Rendimiento)** es un método de evaluación empírica y cuantitativa que consiste en:

> **Definición:** Medir, registrar y comparar el desempeño de un sistema, algoritmo o arquitectura frente a un estándar de referencia (*baseline*) o frente a tecnologías alternativas, bajo un **conjunto idéntico, controlado y repetible de condiciones y cargas de trabajo**.

### ¿Cómo se aplica el Benchmarking a nuestro proyecto de Gemelo Digital?
En nuestro caso, el benchmarking responde con números exactos a una pregunta científica fundamental:  
*¿Nuestra solución de fragmentación geométrica (`.frag`) y WebSockets es realmente más rápida y eficiente que los visores IFC web convencionales al cargar un edificio real de 107 MB?*

Las métricas objetivas que se comparan en el benchmarking son:

| Métrica de Benchmarking | ¿Qué mide? | Unidad | ¿Por qué es crucial para el paper? |
| :--- | :--- | :--- | :--- |
| **Tiempo hasta la Interactividad (TTI)** | Tiempo desde que el usuario abre la web hasta que puede rotar el edificio | Segundos (s) | Demuestra que el usuario no tiene que esperar medio minuto para ver el modelo. |
| **Consumo de Memoria Heap (RAM)** | Memoria de navegador consumida por la geometría y las relaciones | Megabytes (MB) | Demuestra que el sistema no colapsará la computadora del técnico o del docente. |
| **Tasa de Refresco Gráfico (FPS)** | Fluidez de animación al rotar o hacer zoom en el modelo 3D | Frames/sec (FPS) | El ojo humano percibe tirones por debajo de 30 FPS; 60 FPS es fluidez total. |
| **Llamadas de Dibujado (Draw Calls)** | Instrucciones que el procesador (CPU) envía a la tarjeta gráfica (GPU) | Cantidad | Cuantas menos llamadas (gracias al *Instanced Mesh*), más eficiente es el motor. |
| **Latencia Telemétrica (Lag de Sensor)** | Tiempo desde que el sensor emite una lectura hasta que se refleja en la pantalla | Milisegundos (ms) | Si la lectura tarda más de 500 ms, ya no se considera "tiempo real" estricto. |

---

## 2. Los Métodos de Validación según Mario Piattini et al.

El libro de Mario Piattini y colaboradores clasifica los métodos de investigación empírica en ingeniería del software en las siguientes familias:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                 MÉTODOS DE INVESTIGACIÓN EMPÍRICA (Piattini et al.)         │
├─────────────────────┬──────────────────────────┬────────────────────────────┤
│ Método              │ Grado de Control         │ Escenario Típico           │
├─────────────────────┼──────────────────────────┼────────────────────────────┤
│ Experimento         │ Muy Alto (Laboratorio)   │ Asignación aleatoria,      │
│ Controlado          │ Variables aisladas       │ hipótesis estadísticas H₀  │
├─────────────────────┼──────────────────────────┼────────────────────────────┤
│ Cuasi-              │ Medio-Alto               │ Grupos de trabajo reales   │
│ experimento         │ Sin aleatorización pura  │ antes y después            │
├─────────────────────┼──────────────────────────┼────────────────────────────┤
│ Estudio de Caso     │ Bajo (Contexto Real)     │ Fenómeno contemporáneo en  │
│ (Case Study)        │ Observación profunda     │ su entorno natural in situ │
├─────────────────────┼──────────────────────────┼────────────────────────────┤
│ Encuesta / Sondeo   │ Retrospectivo            │ Muestra amplia,            │
│ (Survey)            │ Opiniones y percepción   │ escalas Likert, TAM y SUS  │
├─────────────────────┼──────────────────────────┼────────────────────────────┤
│ Investigación-      │ Colaborativo / Inmersivo │ Investigador actúa como    │
│ Acción (Action R.)  │ Resolución de problema   │ agente de cambio           │
├─────────────────────┼──────────────────────────┼────────────────────────────┤
│ Benchmarking        │ Técnico Cuantitativo     │ Pruebas de estrés, carga,  │
│ (Empírico Técnico)  │ Condiciones controladas  │ tiempos de respuesta y FPS │
└─────────────────────┴──────────────────────────┴────────────────────────────┘
```

---

### A. Experimentos Controlados (*Controlled Experiments*)
* **Concepto:** Es la prueba científica de mayor rigor formal (basada en el marco de Wohlin et al.). Se aíslan factores externos, se seleccionan sujetos (ej. 30 programadores o arquitectos), se asignan al azar a dos grupos (Grupo Tratamiento y Grupo Control) y se mide el efecto de una variable independiente sobre variables dependientes para rechazar una Hipótesis Nula ($H_0$).
* **Viabilidad en nuestro proyecto:** **Baja/Media**. Requiere una muestra amplia de evaluadores bajo condiciones idénticas de laboratorio, lo cual suele ser costoso en tiempo y personal para un proyecto de grado o tesis en esta fase.

---

### B. Estudio de Caso (*Case Study*)
* **Concepto:** Según Piattini et al. (adoptando los marcos de Robert Yin y Runeson & Höst), un estudio de caso es la investigación en profundidad de un **fenómeno contemporáneo dentro de su contexto real**, donde no se pueden aislar las variables del entorno.
* **Tipos:**
  1. *Exploratorio:* Para formular preguntas o hipótesis iniciales.
  2. *Descriptivo:* Para caracterizar cómo funciona una tecnología en una organización.
  3. *Explicativo:* Para determinar causas y efectos observados.
  4. *De Mejora (*Improvement Case Study*):* Se introduce un artefacto tecnológico (nuestro Gemelo Digital) en un entorno real (la Facultad de Arquitectura) y se evalúa si mejora el proceso frente a cómo se hacía antes.
* **Viabilidad en nuestro proyecto:** **Altísima (Recomendado 100%)**. La Facultad de Arquitectura de la Universidad de Cuenca es el caso de estudio ideal y natural.

---

### C. Encuestas y Cuestionarios (*Surveys: TAM & SUS*)
* **Concepto:** Recolección estandarizada de respuestas de usuarios representativos para evaluar la aceptación, facilidad de uso y utilidad del software.
* **Instrumentos reconocidos:**
  * **SUS (System Usability Scale):** 10 preguntas fijas con escala 1 a 5 para obtener un puntaje universal de usabilidad de 0 a 100.
  * **TAM (Technology Acceptance Model):** Mide dos variables predictoras de éxito:
    * *Utilidad Percibida (PU):* ¿El gemelo digital me ayuda a encontrar averías o bienes más rápido?
    * *Facilidad de Uso Percibida (PEOU):* ¿Es fácil navegar en 3D y escanear códigos QR?
* **Viabilidad en nuestro proyecto:** **Alta (Excelente complemento)**. Se puede aplicar a un grupo de 10 a 15 personas (técnicos de mantenimiento, docentes, personal de bienes).

---

## 3. Plan de Validación Propuesto para el Alcance de Nuestro Proyecto

Para que el paper y la tesis queden blindados metodológicamente con el alcance actual, se propone una **Validación Triangulada en 3 Fases**:

```
                              ESTRATEGIA TRIANGULADA
                                        │
         ┌──────────────────────────────┼──────────────────────────────┐
         ▼                              ▼                              ▼
  [1. BENCHMARKING]             [2. ESTUDIO DE CASO]            [3. USABILIDAD]
  Métricas de hardware          Prueba práctica en la           Cuestionario SUS /
  y rendimiento del visor:      Facultad de Arquitectura:       TAM a técnicos y
  FPS, RAM, TTI, latencia.      Búsqueda con QR vs tradicional. usuarios de la facultad.
```

### Fase 1: Benchmarking Técnico (Inmediato en Software)
* **Objetivo:** Demostrar que el visor no se cuelga y responde en tiempo real con el archivo real de 107 MB.
* **Cómo se ejecuta:**
  1. Ejecutar pruebas automatizadas en el navegador midiendo el tiempo de carga del archivo `.frag`.
  2. Registrar la tasa de cuadros por segundo (FPS) durante una sesión de órbita 3D de 60 segundos.
  3. Simular el envío de 1,000 lecturas MQTT en ráfaga y registrar el retraso de llegada a los WebSockets.

### Fase 2: Estudio de Caso de Mejora en la Facultad de Arquitectura
* **Objetivo:** Demostrar que el gemelo digital ahorra tiempo real en la gestión del campus.
* **Diseño del test:**
  * **Tarea:** Localizar 3 bienes patrimoniales en diferentes pisos y comprobar el estado térmico de un aula.
  * **Método Tradicional:** Búsqueda en listas de Excel impresas y planos 2D en papel.
  * **Método con Gemelo Digital:** Búsqueda por el árbol espacial del visor o escaneo del código QR en la puerta del aula.
  * **Métricas registradas:** Tiempo transcurrido (en minutos) y tasa de acierto/error en la identificación del bien.

### Fase 3: Evaluación de Usabilidad (Cuestionario SUS)
* Los usuarios que participaron en la prueba completan el formulario estandarizado de 10 preguntas SUS. Si la media obtenida supera **68 puntos**, el software cuenta con validación empírica formal de usabilidad según la literatura de Piattini et al.
