# ==============================================================================
# STAGE 1: Build do Jogo (Geração dos Artefatos Estáticos de Produção /dist)
# ==============================================================================
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Instala dependências
COPY package.json package-lock.json ./
RUN npm install --legacy-peer-deps

# Copia código-fonte e executa a build de produção (Vite)
COPY . .
RUN npx vite build

# ==============================================================================
# STAGE 2: Ambiente de Execução Fechado (Xvfb + noVNC + Chromium + CDP para IA)
# Compatível nativamente com Windows, macOS e Linux
# ==============================================================================
FROM debian:bookworm-slim AS runner

ENV DEBIAN_FRONTEND=noninteractive
ENV DISPLAY=:99
ENV RESOLUTION=1280x720x24

# Instalação dos pacotes de servidor web, display virtual, aceleração e Chromium
RUN apt-get update && apt-get install -y --no-install-recommends \
    nginx \
    xvfb \
    fluxbox \
    x11vnc \
    novnc \
    websockify \
    chromium \
    libgl1-mesa-dri \
    libgl1-mesa-glx \
    libosmesa6 \
    mesa-utils \
    curl \
    ca-certificates \
    procps \
    nodejs \
    npm \
    && rm -rf /var/lib/apt/lists/*

# Configuração do Nginx para servir o jogo buildado
RUN rm -rf /etc/nginx/sites-enabled/default /var/www/html
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# Copia os arquivos do build gerados no Stage 1
COPY --from=builder /app/dist /var/www/game/dist

# Copia scripts de IA e ponto de entrada
WORKDIR /app
COPY scripts/ai-game-tester.js /app/scripts/ai-game-tester.js
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# Portas de Exposição:
# - 8080: Jogo Web Buildado (acesso direto no browser do host)
# - 6080: Display noVNC (tela virtual interativa do container via browser)
# - 9222: Porta de depuração remota Chrome DevTools Protocol (CDP) para IA
EXPOSE 8080 6080 9222

ENTRYPOINT ["/entrypoint.sh"]
