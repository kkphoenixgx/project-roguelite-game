# Testes Blackbox E2E em Ambiente Real (QEMU / KVM Nativo)

Este documento especifica a infraestrutura de **Testes Blackbox E2E em Ambiente Real** para o `rpg-roguelite-game`, executando o executável nativo `.exe` sobre o Windows 11 utilizando virtualização de hardware pura com **QEMU / KVM** no Linux e controle via servidor MCP para agentes de IA.

---

## 1. Visão Geral da Arquitetura QEMU Nativa

Sem intermediários ou camadas de contêiner:
1. **Hipervisor KVM Puro (`/dev/kvm`):** Executa o código x86_64 diretamente no processador host (AMD Ryzen 7) através de `qemu-system-x86_64 -enable-kvm -cpu host`.
2. **Firmware UEFI Real:** Utiliza o firmware oficial OVMF (`/usr/share/OVMF/OVMF_CODE.fd`) com NVRAM persistente em `qemu-windows-vm/OVMF_VARS.fd`.
3. **Controlador Gráfico & Display Nativo:**
   - Abre uma janela nativa no seu desktop Linux via **GTK / OpenGL** (`-display gtk,gl=on`), permitindo interagir diretamente com o Windows como uma janela normal do seu sistema operacional.
   - Suporte a modo `--headless` com VNC em `:0` para rodar em segundo plano ou em pipelines de CI.
4. **Servidor MCP para Agentes de IA (`qemu-game-tester`):**
   - Registrado em `~/.gemini/config/mcp_config.json`.
   - Permite que qualquer agente execute macros de teste completas através da ferramenta `qemu_execute_script`.

---

## 2. Roteiros e Macros com a Ferramenta MCP `qemu_execute_script`

Os agentes podem enviar scripts completos de interação simulando o comportamento de um jogador humano:

```json
{
  "steps": [
    { "action": "click", "x": 640, "y": 420, "button": "left" },
    { "action": "wait", "durationMs": 1000 },
    { "action": "keyDown", "key": "w" },
    { "action": "wait", "durationMs": 1500 },
    { "action": "keyUp", "key": "w" },
    { "action": "touchpadTap", "x": 700, "y": 350 },
    { "action": "key", "key": "shift" },
    { "action": "wait", "durationMs": 350 },
    { "action": "screenshot", "tag": "apos_o_roll" },
    { "action": "eval", "code": "window.__GAME_DOMAIN__.player.coordinates" }
  ]
}
```

---

## 3. Comandos de Uso

### Passo 1: Inicializar o Disco Virtual
```bash
npm run qemu:vm:setup
```

### Passo 2: Iniciar a VM com a ISO do Windows (Instalação Inicial)
```bash
./scripts/qemu-windows-run.sh /caminho/para/windows.iso
```

### Passo 3: Iniciar a VM (Boot Normal pelo Disco)
```bash
npm run qemu:vm:run
```
*(Ou em segundo plano: `./scripts/qemu-windows-run.sh --headless`)*

### Passo 4: Executar a Bateria E2E Blackbox
```bash
npm run test:e2e:windows-vm
```
