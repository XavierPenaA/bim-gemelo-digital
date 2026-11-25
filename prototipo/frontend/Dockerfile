# Etapa 1: Compilación de la aplicación React con Vite
FROM node:20-alpine AS builder

WORKDIR /app

# Copiar manifiestos de dependencias
COPY package*.json ./

# Instalar dependencias
RUN npm install

# Copiar el código fuente y compilar bundle de producción
COPY . .
RUN npm run build

# Etapa 2: Servidor NGINX ultraligero para producción
FROM nginx:alpine

# Copiar configuración de proxy inverso y WebSockets
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copiar los archivos compilados del frontend
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
