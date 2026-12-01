#!/usr/bin/env bash
# scripts/qemu-golden-manager.sh
#
# Gerencia a imagem base (Golden Image) e overlays descartáveis para testes replicáveis.
#
# Uso:
#   bash scripts/qemu-golden-manager.sh save   (Congela o estado atual do disco como Golden Base)
#   bash scripts/qemu-golden-manager.sh reset  (Descarta alterações e restaura para o estado Golden limpo)
#   bash scripts/qemu-golden-manager.sh status (Exibe informações dos snapshots e camadas QCOW2)

set -e

VM_DIR="$(pwd)/qemu-windows-vm"
BASE_IMAGE="$VM_DIR/win10-golden.qcow2"
LIVE_IMAGE="$VM_DIR/win11.qcow2"
SESSION_IMAGE="$VM_DIR/win10-session.qcow2"

ACTION="${1:-status}"

case "$ACTION" in
    save)
        echo "=========================================================="
        echo " 💾 Congelando Imagem Base (Golden Pre-load State)..."
        echo "=========================================================="
        # Verifica se o QEMU está rodando
        if pgrep -f "qemu-system-x86_64.*rpg-roguelite" > /dev/null; then
            echo "Aviso: O QEMU está em execução. Finalize a VM antes de congelar a imagem base."
            exit 1
        fi
        
        if [ -f "$LIVE_IMAGE" ]; then
            cp -v --sparse=always "$LIVE_IMAGE" "$BASE_IMAGE"
            echo "✅ Imagem Base criada com sucesso em: $BASE_IMAGE"
            echo "A partir de agora você pode rodar testes descartáveis e replicáveis."
        else
            echo "Erro: Imagem $LIVE_IMAGE não encontrada."
            exit 1
        fi
        ;;

    reset)
        echo "=========================================================="
        echo " 🔄 Restaurando VM para o Estado Pré-load (Golden Base)..."
        echo "=========================================================="
        if pgrep -f "qemu-system-x86_64.*rpg-roguelite" > /dev/null; then
            echo "Finalizando processo ativo do QEMU..."
            killall qemu-system-x86_64 || true
            sleep 2
        fi

        if [ -f "$BASE_IMAGE" ]; then
            # Cria um overlay descartável limpo apontando para a base
            rm -f "$SESSION_IMAGE" "$LIVE_IMAGE"
            qemu-img create -f qcow2 -b "$BASE_IMAGE" -F qcow2 "$LIVE_IMAGE"
            echo "✅ Estado restaurado com sucesso para a Golden Base em 0.1s!"
        else
            echo "Erro: Imagem $BASE_IMAGE não encontrada. Execute 'save' primeiro."
            exit 1
        fi
        ;;

    status)
        echo "=========================================================="
        echo " 📊 Status das Imagens QCOW2:"
        echo "=========================================================="
        ls -lh "$VM_DIR"/*.qcow2 2>/dev/null || echo "Nenhuma imagem encontrada."
        if [ -f "$BASE_IMAGE" ]; then
            echo "  -> Golden Base ativa: Sim ($BASE_IMAGE)"
        else
            echo "  -> Golden Base ativa: Não (salve com 'npm run qemu:golden:save')"
        fi
        ;;

    *)
        echo "Uso: $0 {save|reset|status}"
        exit 1
        ;;
esac
