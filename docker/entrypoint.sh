#!/bin/bash
set -e

DISPLAY_NUM=99
RESOLUTION="${RESOLUTION:-1280x720x24}"
GAME_URL="http://localhost:8080"

echo "=========================================================="
echo " [RPG ROGUELITE] Iniciando Container de Teste Fechado"
echo " Ambiente: Debian Linux (Compatível com Windows, Mac e Linux)"
echo " Resolução Virtual: $RESOLUTION"
echo "=========================================================="

# 1. Inicia o Nginx para servir o jogo BUILDADO
echo "-> [1/5] Iniciando Nginx (Porta 8080 - Jogo Web Buildado)..."
nginx -g "daemon on;"

# Aguarda Nginx estar pronto
for i in {1..30}; do
  if curl -s http://localhost:8080/healthz > /dev/null 2>&1; then
    echo "   [✓] Nginx pronto e servindo /dist!"
    break
  fi
  sleep 0.2
done

# 2. Inicia Display Virtual Xvfb
echo "-> [2/5] Iniciando Xvfb no Display :$DISPLAY_NUM..."
export DISPLAY=":$DISPLAY_NUM"
Xvfb :$DISPLAY_NUM -screen 0 $RESOLUTION -ac +extension GLX +render -noreset &
XVFB_PID=$!
sleep 1

# 3. Inicia Gerenciador de Janelas (Fluxbox)
echo "-> [3/5] Iniciando Fluxbox..."
fluxbox &
sleep 1

# 4. Inicia Servidor VNC e Interface Web noVNC
echo "-> [4/5] Iniciando x11vnc (5900) e noVNC (6080)..."
x11vnc -display :$DISPLAY_NUM -forever -shared -rfbport 5900 -nopw -bg -quiet

# Redireciona o index do noVNC para autoconectar automaticamente
if [ -f /usr/share/novnc/vnc.html ] && [ ! -f /usr/share/novnc/index.html ]; then
  ln -s /usr/share/novnc/vnc.html /usr/share/novnc/index.html
fi

websockify --web /usr/share/novnc 6080 localhost:5900 > /dev/null 2>&1 &

# 5. Inicia o Navegador Chromium rodando o jogo buildado com porta CDP para IA
echo "-> [5/5] Iniciando Chromium com Chrome DevTools Protocol (Porta 9222)..."
CHROMIUM_FLAGS=(
  "--no-sandbox"
  "--disable-dev-shm-usage"
  "--disable-gpu-sandbox"
  "--enable-webgl"
  "--ignore-gpu-blocklist"
  "--use-gl=angle"
  "--use-angle=swiftshader"
  "--autoplay-policy=no-user-gesture-required"
  "--disable-infobars"
  "--disable-session-crashed-bubble"
  "--disable-translate"
  "--no-first-run"
  "--window-size=1280,720"
  "--window-position=0,0"
  "--remote-debugging-port=9223"
  "--remote-debugging-address=0.0.0.0"
  "--remote-allow-origins=*"
  "--kiosk"
)

chromium "${CHROMIUM_FLAGS[@]}" "$GAME_URL" &
CHROMIUM_PID=$!

echo ""
echo "=========================================================="
echo " [RPG ROGUELITE] AMBIENTE DE TESTES PRONTO!"
echo "----------------------------------------------------------"
echo " 🌐 Jogo Buildado Direto:  http://localhost:8080"
echo " 🖥️ Visualizador noVNC:     http://localhost:6080"
echo " 🤖 Porta CDP para IA:     http://localhost:9222"
echo "=========================================================="
echo " Pressione Ctrl+C para encerrar o container."

# Graceful shutdown handler
cleanup() {
  echo ""
  echo "Encerrando serviços do container..."
  kill -TERM "$CHROMIUM_PID" 2>/dev/null || true
  kill -TERM "$XVFB_PID" 2>/dev/null || true
  nginx -s quit 2>/dev/null || true
  exit 0
}

trap cleanup SIGINT SIGTERM

# Mantém o container ativo monitorando o processo do Chromium
wait $CHROMIUM_PID
