# Ambiente de Testes do Jogo com Docker e IA (Cross-Platform)

Este documento descreve como compilar, executar e testar o jogo em sua **versão BUILDADA de produção** (`dist/`) dentro de um container Docker isolado. O ambiente foi projetado para funcionar de forma transparente em **Windows**, **macOS** e **Linux**, além de expor interfaces nativas para validação e testes automatizados orientados por **Agentes de Inteligência Artificial**.

---

## 1. Visão Geral da Arquitetura

O container utiliza uma estratégia de **Multi-Stage Build** para garantir máximo desempenho, isolamento e reprodutibilidade:

```
┌────────────────────────────────────────────────────────────────────────┐
│ STAGE 1: Builder (node:22-bookworm-slim)                               │
│ - Instala dependências do repositório                                 │
│ - Executa: npx vite build                                              │
│ - Gera os artefatos estáticos de produção na pasta /app/dist          │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │ Copia /dist
┌──────────────────────────────────▼─────────────────────────────────────┐
│ STAGE 2: Runner Fechado (debian:bookworm-slim)                         │
│                                                                        │
│ ┌──────────────────────┐    ┌────────────────────────────────────────┐ │
│ │ Nginx (Porta 8080)   │    │ Chromium (Kiosk / WebGL Software)       │ │
│ │ - Serve /dist        │◄───┤ - Acessa http://localhost:8080         │ │
│ │ - SPA fallback       │    │ - CDP ativo na porta 9222 (para IA)    │ │
│ └──────────────────────┘    └──────────────────┬─────────────────────┘ │
│                                                │ Desenha no             │
│                                                ▼                       │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │ Xvfb Virtual Display (:99, 1280x720x24) + Fluxbox WM               │ │
│ │ Mesa / LLVMpipe / SwiftShader (Aceleração Gráfica Software Zero-GPU)│ │
│ └──────────────────────────────┬─────────────────────────────────────┘ │
│                                │ Espelha via VNC                       │
│                                ▼                                       │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │ x11vnc (5900) + noVNC Web Viewer (Porta 6080)                      │ │
│ └────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Portas de Exposição e Acessos

| Porta | Protocolo | Serviço | Descrição e Uso |
| :--- | :--- | :--- | :--- |
| **8080** | HTTP | Nginx | **Jogo Buildado**: Acesse `http://localhost:8080` no seu navegador habitual para jogar a build de produção diretamente. |
| **6080** | HTTP / WebSocket | noVNC | **Visualizador da Tela Virtual**: Acesse `http://localhost:6080` para visualizar em tempo real a tela do container (Xvfb) exibindo o jogo e a interação dos testes. |
| **9222** | HTTP / WebSocket | Chrome DevTools (CDP) | **Interface para IA**: Permite que ferramentas de automação (Playwright, Puppeteer, scripts Node) controlem o jogo, capturem telas, meçam FPS e injetem inputs. |

---

## 3. Comandos Rápidos (NPM Scripts)

Na raiz do projeto:

| Comando | Descrição |
| :--- | :--- |
| `npm run docker:build` | Constrói a imagem Docker executando a build completa do jogo (`rpg-roguelite-game:test`). |
| `npm run docker:run` | Inicia o container com 1GB de memória compartilhada (`--shm-size=1g`) e portas mapeadas. |
| `npm run docker:test:ai` | Executa o script de IA (`scripts/ai-game-tester.js`) conectado à porta 9222 do container. |
| `npm run docker:stop` | Encerra e remove o container de testes. |
| `npm run docker:compose:up` | Sobe o ambiente usando Docker Compose em background com build automático. |
| `npm run docker:compose:down` | Encerra o ambiente via Docker Compose. |

---

## 4. Guia Passo a Passo de Execução

### Passo 1: Construir a Imagem do Jogo Buildado
```bash
npm run docker:build
```

### Passo 2: Iniciar o Container
```bash
npm run docker:run
```
> O container iniciará o Nginx na porta 8080, o servidor gráfico virtual noVNC na porta 6080 e o Chromium apontado para o jogo com a porta CDP 9222 aberta.

### Passo 3: Executar a Auditoria Automatizada com IA
```bash
npm run docker:test:ai
```
O script de IA realiza as seguintes validações:
1. Conecta-se via CDP na porta `9222`.
2. Confirma a integridade do DOM e inicialização do `<canvas>`.
3. Mede a taxa de quadros (FPS) via `requestAnimationFrame` por 2 segundos contínuos sob renderização de software.
4. Simula o envio de inputs do jogador (W, A, S, D).
5. Captura uma captura de tela (screenshot PNG) em alta definição.
6. Salva os artefatos de saída em `docker/test-output/`:
   - `docker/test-output/ai-test-screenshot.png` (evidência visual).
   - `docker/test-output/ai-test-report.json` (métricas, logs de console e status).

### Passo 4: Encerrar o Container
```bash
npm run docker:stop
```

---

## 5. Compatibilidade por Sistema Operacional

### Windows (WSL2 / Docker Desktop)
- Certifique-se de que o **Docker Desktop** esteja instalado com a integração WSL2 ativada.
- Pode ser executado a partir do terminal PowerShell, CMD ou do ambiente WSL2 Ubuntu/Debian.
- Acesso no browser host: `http://localhost:8080` ou `http://localhost:6080`.

### macOS (Intel & Apple Silicon M1/M2/M3)
- Funciona nativamente via **Docker Desktop**, **OrbStack** ou **Colima**.
- A imagem Debian Bookworm com Mesa llvmpipe opera tanto em arquitetura `amd64` quanto sob emulação Rosetta 2 / binário multi-arch sem necessidade de configurações adicionais de driver de GPU.

### Linux (Ubuntu, Fedora, Debian, Arch)
- Compatível nativamente com o daemon Docker oficial ou Podman (via socket Docker).
- Não requer flags `--gpus all` pois o container utiliza os drivers de software `llvmpipe` / `swiftshader` do Mesa, permitindo testes em máquinas locais ou pipelines de CI/CD (GitHub Actions) sem placa gráfica dedicada.

---

## 6. Integração com Agentes de IA Externos

Se você ou um agente de IA quiser se conectar programaticamente ao container para sessões longas de exploração ou reforço:

### Via Playwright / Puppeteer:
```typescript
import { chromium } from 'playwright';

// Conecta diretamente ao Chromium que já está rodando o jogo dentro do container
const browser = await chromium.connectOverCDP('http://localhost:9222');
const defaultContext = browser.contexts()[0];
const page = defaultContext.pages()[0];

// Interagir com o jogo
await page.keyboard.press('KeyW');
const canvas = page.locator('canvas');
console.log('Dimensões do Canvas:', await canvas.boundingBox());
```

### Via HTTP REST / WebSocket Nativo:
- Metadados de versão: `http://localhost:9222/json/version`
- Lista de alvos e abas ativas: `http://localhost:9222/json/list`
- Protocolo WebSocket de depuração: `webSocketDebuggerUrl` exposto no endpoint JSON.
