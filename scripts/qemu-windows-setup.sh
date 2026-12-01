#!/usr/bin/env bash
# scripts/qemu-windows-setup.sh
#
# Configura o ambiente de VM nativa QEMU/KVM para Windows 11 sem intermediários.
# Utiliza aceleração por hardware /dev/kvm, UEFI OVMF e disco qcow2 expansível.

set -e

VM_DIR="$(pwd)/qemu-windows-vm"
DISK_IMAGE="$VM_DIR/win11.qcow2"
DISK_SIZE="40G"
OVMF_CODE="/usr/share/OVMF/OVMF_CODE.fd"
OVMF_VARS_SRC="/usr/share/OVMF/OVMF_VARS.fd"
OVMF_VARS="$VM_DIR/OVMF_VARS.fd"

echo "=========================================================================="
echo " [QEMU/KVM Nativo] Inicializando configuração da VM Windows 11"
echo "=========================================================================="

# 1. Validação de /dev/kvm
if [ ! -e /dev/kvm ]; then
    echo "❌ Erro: /dev/kvm não encontrado. Aceleração KVM é necessária."
    exit 1
fi
echo "✓ Aceleração por hardware KVM pronta (/dev/kvm ativo)."

# 2. Criação do diretório da VM
mkdir -p "$VM_DIR"
mkdir -p test-output/windows-e2e

# 3. Criação do disco virtual QCOW2 (Thin Provisioning)
if [ ! -f "$DISK_IMAGE" ]; then
    echo "Criando disco virtual QCOW2 ($DISK_SIZE)..."
    qemu-img create -f qcow2 "$DISK_IMAGE" "$DISK_SIZE"
    echo "✓ Disco criado em: $DISK_IMAGE"
else
    echo "✓ Disco existente encontrado: $DISK_IMAGE"
fi

# 4. Cópia do arquivo de variáveis UEFI gravável
if [ ! -f "$OVMF_VARS" ]; then
    echo "Copiando variáveis UEFI OVMF..."
    cp "$OVMF_VARS_SRC" "$OVMF_VARS"
    echo "✓ UEFI NVRAM inicializada em: $OVMF_VARS"
fi

echo ""
echo "=========================================================================="
echo " SETUP DO QEMU CONCLUÍDO COM SUCESSO!"
echo "--------------------------------------------------------------------------"
echo " Para iniciar a VM com uma ISO do Windows:"
echo "   ./scripts/qemu-windows-run.sh /caminho/para/windows.iso"
echo ""
echo " Para iniciar a VM após instalada (boot direto pelo disco):"
echo "   npm run qemu:vm:run"
echo "=========================================================================="
