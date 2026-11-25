# Dockerfile para el Backend FastAPI (Gemelo Digital BIM + IoT + Data Lakehouse)
FROM python:3.12-slim

ENV DEBIAN_FRONTEND=noninteractive
ENV PYTHONUNBUFFERED=1
ENV CONVERTER_SCRIPT_PATH=/converter/convert_to_frag.mjs

WORKDIR /app

# Instalar dependencias del sistema y Node.js para soporte de conversión IFC -> .frag
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    build-essential \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Instalar dependencias de Python
COPY requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

# Instalar transpilador Open-BIM (@thatopen/fragments + web-ifc) dentro de /converter
RUN mkdir -p /converter && cd /converter && \
    npm init -y >/dev/null 2>&1 && \
    npm install --no-audit --no-fund @thatopen/fragments@^3.4.0 web-ifc && \
    printf '%s\n' \
    'import * as FRAGS from "@thatopen/fragments";' \
    'import fs from "fs";' \
    'import path from "path";' \
    'import { fileURLToPath } from "url";' \
    'async function convert(inputPath, outputPath) {' \
    '  const importer = new FRAGS.IfcImporter();' \
    '  const scriptDir = path.dirname(fileURLToPath(import.meta.url));' \
    '  importer.wasm = { path: path.resolve(scriptDir, "node_modules/web-ifc") + "/", absolute: true };' \
    '  const buffer = fs.readFileSync(inputPath);' \
    '  const fragBytes = await importer.process({ bytes: new Uint8Array(buffer), id: path.basename(inputPath, path.extname(inputPath)) });' \
    '  fs.writeFileSync(outputPath, Buffer.from(fragBytes));' \
    '}' \
    'const [inp, outp] = process.argv.slice(2);' \
    'if (!inp || !outp) process.exit(1);' \
    'convert(inp, outp).catch(e => { console.error(e); process.exit(1); });' \
    > /converter/convert_to_frag.mjs && \
    npm pkg set type=module --prefix /converter

# Copiar el código fuente del backend
COPY . /app/

# Crear directorios de persistencia para Data Lake, Modelos y Artefactos ML
RUN mkdir -p /app/data_lake/bronze /app/data_lake/silver /app/data_lake/gold /app/models /app/ml_artifacts

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
