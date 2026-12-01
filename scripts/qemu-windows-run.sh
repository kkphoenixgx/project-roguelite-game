#!/usr/bin/env bash
# scripts/qemu-windows-run.sh
#
# Executa a VM Windows 11 nativamente via qemu-system-x86_64 com aceleração KVM.
#
# Uso:
#   npm run qemu:vm:run                      (Boot normal pelo disco)
#   ./scripts/qemu-windows-run.sh /path/iso   (Boot com CD-ROM para instalação)
#   ./scripts/qemu-windows-run.sh --headless  (Modo headless para CI/automação sem GUI)

set -e

VM_DIR="$(pwd)/qemu-windows-vm"
DISK_IMAGE="$VM_DIR/win11.qcow2"
OVMF_CODE="/usr/share/OVMF/OVMF_CODE.fd"
OVMF_VARS="$VM_DIR/OVMF_VARS.fd"

if [ ! -f "$DISK_IMAGE" ] || [ ! -f "$OVMF_VARS" ]; then
    echo "Configuração inicial necessária. Executando setup..."
    bash scripts/qemu-windows-setup.sh
fi

EXTRA_ARGS=()
DISPLAY_ARG="-display gtk"

# Processa parâmetros de linha de comando
ISO_FOUND=""
for arg in "$@"; do
    if [ "$arg" == "--headless" ]; then
        DISPLAY_ARG="-display none -vnc :0"
    elif [ -f "$arg" ] && [[ "$arg" =~ \.(iso|img)$ ]]; then
        ISO_FOUND="$arg"
    fi
done

# Se a imagem Golden Base já existe e nenhuma ISO foi passada explicitamente, inicializa a partir do disco
if [ -f "$VM_DIR/win10-golden.qcow2" ] && [ -z "$ISO_FOUND" ]; then
    echo "⚡ Golden Base identificada ($VM_DIR/win10-golden.qcow2)"
    # Usa win11.qcow2 como overlay de execução ou disco ativo
    EXTRA_ARGS+=("-boot" "order=c")
elif [ -n "$ISO_FOUND" ]; then
    echo "💿 ISO identificada: $ISO_FOUND"
    EXTRA_ARGS+=("-drive" "file=$ISO_FOUND,media=cdrom,readonly=on" "-boot" "order=d,menu=on")
    
    # Se existe o disco OEMDRV ou unattend.img com autounattend.xml, anexa para auto-instalação
    if [ -f "$VM_DIR/oemdrv.iso" ]; then
        echo "⚡ Modo Silencioso Ativo: Anexando OEMDRV ISO (Zero cliques, bypass de OOBE e auto-login)"
        EXTRA_ARGS+=("-drive" "file=$VM_DIR/oemdrv.iso,media=cdrom,readonly=on")
    elif [ -f "$VM_DIR/unattend.img" ]; then
        echo "⚡ Modo Silencioso Ativo: Anexando autounattend.xml USB"
        EXTRA_ARGS+=("-drive" "file=$VM_DIR/unattend.img,if=none,id=unattend,format=raw" "-device" "usb-storage,drive=unattend")
    fi
else
    EXTRA_ARGS+=("-boot" "order=c")
fi

echo "=========================================================================="
echo " [QEMU Nativo] Iniciando Windows VM com KVM Host-Passthrough"
echo "--------------------------------------------------------------------------"
echo " 🖥️  Janela de vídeo:       Nativa GTK/OpenGL (ou VNC :0 se headless)"
echo " 🔌 Porta CDP WebView2:     localhost:9222 -> VM:9222"
echo " 🔑 Porta SSH:              localhost:2222 -> VM:22"
echo " 🌐 Porta RDP:              localhost:3389 -> VM:3389"
echo " 💾 Controlador de Disco:   NVMe nativo (reconhecido direto pelo instalador Windows)"
echo " 🌐 Placa de Rede:          e1000e nativa (rede e internet imediata)"
echo "=========================================================================="

rm -f "$VM_DIR/qmp.sock"
python3 scripts/qemu-auto-boot-key.py &

exec qemu-system-x86_64 \
    -enable-kvm \
    -name "rpg-roguelite-windows-qa" \
    -machine q35,accel=kvm \
    -cpu host,hv_relaxed,hv_spinlocks=0x1fff,hv_vapic,hv_time \
    -smp 4,cores=4,threads=1 \
    -m 3072M \
    -drive if=pflash,format=raw,readonly=on,file="$OVMF_CODE" \
    -drive if=pflash,format=raw,file="$OVMF_VARS" \
    -drive file="$DISK_IMAGE",if=none,id=disk0,format=qcow2 \
    -device nvme,serial=qa-nvme-1,drive=disk0 \
    -netdev user,id=net0,hostfwd=tcp::2222-:22,hostfwd=tcp::9222-:9222,hostfwd=tcp::3389-:3389 \
    -device e1000e,netdev=net0 \
    -vga std \
    $DISPLAY_ARG \
    -qmp unix:"$VM_DIR/qmp.sock",server,nowait \
    -device usb-ehci,id=ehci \
    -device usb-kbd \
    -device usb-tablet \
    -device intel-hda -device hda-duplex \
    "${EXTRA_ARGS[@]}"
