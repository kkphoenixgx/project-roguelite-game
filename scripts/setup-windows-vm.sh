#!/usr/bin/env bash
# scripts/setup-windows-vm.sh
#
# Script de automação para inicializar o ambiente virtualizado Windows 11 no Linux
# com aceleração por hardware KVM para testes E2E do .exe compilado.

set -e

echo "=========================================================================="
echo " [Setup VM Windows 11] Verificando pré-requisitos de virtualização KVM... "
echo "=========================================================================="

if [ ! -e /dev/kvm ]; then
    echo "❌ Erro: /dev/kvm não encontrado. Verifique se a virtualização está ativa na BIOS."
    exit 1
fi

echo "✓ Aceleração por hardware KVM detectada (/dev/kvm ativo)."

if command -v docker >/dev/null 2>&1; then
    echo "✓ Docker disponível no sistema."
else
    echo "❌ Docker não encontrado. Instale o docker para gerenciar a VM automaticamente."
    exit 1
fi

mkdir -p test-output/windows-e2e

echo ""
echo "Iniciando container Windows 11 VM com VirtIO e suporte a CDP..."

# Para e remove qualquer instância anterior
docker stop windows-e2e-runner 2>/dev/null || true
docker rm windows-e2e-runner 2>/dev/null || true

docker run -d \
  --name windows-e2e-runner \
  --device /dev/kvm \
  --cap-add NET_ADMIN \
  -p 8006:8006 \
  -p 9222:9222 \
  -p 2222:22 \
  -p 3389:3389 \
  -e VERSION="tiny11" \
  -e RAM_SIZE="6G" \
  -e CPU_CORES="4" \
  -e DISK_SIZE="32G" \
  -e SSH="Y" \
  -e USER="qa" \
  -e PASSWORD="qapassword123" \
  -v "$(pwd)/src-tauri/target/release:/storage/shared:ro" \
  -v "$(pwd)/test-output/windows-e2e:/storage/output" \
  --restart unless-stopped \
  --stop-timeout 30 \
  dockurr/windows:latest

echo ""
echo "=========================================================================="
echo " VM WINDOWS INICIADA COM SUCESSO!"
echo "--------------------------------------------------------------------------"
echo " 🖥️  Visualizador Web ao vivo: http://localhost:8006"
echo " 🔌 Porta CDP WebView2:       http://localhost:9222"
echo " 🔑 SSH da VM:                localhost:2222 (user: qa / pass: qapassword123)"
echo "--------------------------------------------------------------------------"
echo " Para rodar a bateria de testes E2E: npm run test:e2e:windows-vm"
echo " Para parar a VM:                    npm run windows:vm:down"
echo "=========================================================================="
