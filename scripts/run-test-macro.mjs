#!/usr/bin/env node
/**
 * scripts/run-test-macro.mjs
 *
 * Executor CLI universal de scripts de teste e macros de automação.
 * Executa sequências de cliques, teclas, taps de touchpad, asserts e screenshots
 * no jogo real (Desktop .exe no QEMU ou local via CDP).
 *
 * Uso:
 *   npm run test:macro -- <caminho-do-script.json>
 *   node scripts/run-test-macro.mjs <caminho-do-script.json> [--port 9222] [--host 127.0.0.1]
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';

// Cores ANSI para o terminal
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
};

function log(msg) {
  console.log(`${colors.cyan}[TEST-RUNNER]${colors.reset} ${msg}`);
}
function success(msg) {
  console.log(`${colors.green}✔ ${msg}${colors.reset}`);
}
function warn(msg) {
  console.log(`${colors.yellow}⚠ ${msg}${colors.reset}`);
}
function fail(msg) {
  console.error(`${colors.red}✖ ${msg}${colors.reset}`);
}

// Argumentos da linha de comando
const args = process.argv.slice(2);
let scriptPath = null;
let cdpHost = '127.0.0.1';
let cdpPort = 9222;

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--port' || arg === '-p') {
    cdpPort = parseInt(args[++i], 10);
  } else if (arg === '--host' || arg === '-h') {
    cdpHost = args[++i];
  } else if (!arg.startsWith('-') && !scriptPath) {
    scriptPath = arg;
  }
}

if (!scriptPath) {
  console.log(`
${colors.bright}Uso do Executor de Scripts / Macros:${colors.reset}
  npm run test:macro -- <caminho-do-script.json> [opções]
  node scripts/run-test-macro.mjs <caminho-do-script.json>

${colors.bright}Opções:${colors.reset}
  --port, -p <porta>   Porta CDP de depuração do jogo (padrão: 9222)
  --host, -h <host>    Host da VM ou máquina de teste (padrão: 127.0.0.1)

${colors.bright}Exemplo de Script JSON (test-macro-exemplo.json):${colors.reset}
[
  { "type": "wait", "ms": 500 },
  { "type": "click", "x": 640, "y": 400, "description": "Clica no menu inicial" },
  { "type": "click", "selector": "#btn-novo-jogo", "description": "Clica no botão Novo Jogo" },
  { "type": "press", "key": "w", "description": "Anda para frente" },
  { "type": "touchpad_tap", "x": 500, "y": 300, "description": "Disparo com tap de touchpad" },
  { "type": "screenshot", "name": "teste_inicial" },
  { "type": "eval", "code": "window.__GAME_DOMAIN__?.player?.getState()", "description": "Lê estado do jogador" },
  { "type": "assert", "code": "document.querySelectorAll('canvas').length > 0", "description": "Valida se tela renderizou" }
]
  `);
  process.exit(1);
}

const resolvedPath = path.resolve(process.cwd(), scriptPath);
if (!fs.existsSync(resolvedPath)) {
  fail(`Arquivo de script não encontrado: ${resolvedPath}`);
  process.exit(1);
}

let scriptContent;
try {
  scriptContent = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
} catch (e) {
  fail(`Erro ao ler/parsear arquivo JSON em ${resolvedPath}: ${e.message}`);
  process.exit(1);
}

const actions = Array.isArray(scriptContent) ? scriptContent : scriptContent.actions;
if (!actions || !Array.isArray(actions)) {
  fail(`O arquivo precisa conter um array de ações JSON ou um objeto com a chave "actions": [...]`);
  process.exit(1);
}

// Cliente CDP Minimalista
class SimpleCdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.messageId = 1;
    this.callbacks = new Map();
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.on('open', () => resolve());
      this.ws.on('error', reject);
      this.ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString());
          if (msg.id && this.callbacks.has(msg.id)) {
            const cb = this.callbacks.get(msg.id);
            this.callbacks.delete(msg.id);
            if (msg.error) cb.reject(new Error(msg.error.message));
            else cb.resolve(msg.result);
          }
        } catch (e) {}
      });
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.messageId++;
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const res = await this.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true
    });
    return res && res.result ? res.result.value : null;
  }

  close() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`Falha no parse JSON de ${url}: ${e.message}`));
        }
      });
    }).on('error', reject);
  });
}

async function findCdpTarget(host, port) {
  const url = `http://${host}:${port}/json`;
  for (let attempt = 1; attempt <= 15; attempt++) {
    try {
      const targets = await fetchJson(url);
      const gameTarget = targets.find(t => t.type === 'page' || t.url.includes('index.html') || t.title.includes('RPG') || t.title.includes('Alvorada'));
      if (gameTarget && gameTarget.webSocketDebuggerUrl) {
        return gameTarget.webSocketDebuggerUrl;
      }
      if (targets.length > 0 && targets[0].webSocketDebuggerUrl) {
        return targets[0].webSocketDebuggerUrl;
      }
    } catch (e) {
      // aguarda conexão
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`Não foi possível conectar na porta de depuração do jogo em ${url}. Certifique-se de que o jogo foi iniciado com --remote-debugging-port=${port}.`);
}

async function resolveCoordinates(cdp, action) {
  if (typeof action.x === 'number' && typeof action.y === 'number') {
    return { x: action.x, y: action.y };
  }
  if (action.selector) {
    const coords = await cdp.eval(`
      (() => {
        const el = document.querySelector(${JSON.stringify(action.selector)});
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
      })()
    `);
    if (coords) return coords;
    throw new Error(`Elemento com seletor "${action.selector}" não foi encontrado na tela.`);
  }
  if (action.text) {
    const coords = await cdp.eval(`
      (() => {
        const els = Array.from(document.querySelectorAll('button, a, div, span, h1, h2, h3'));
        const el = els.find(e => e.innerText && e.innerText.trim().includes(${JSON.stringify(action.text)}));
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
      })()
    `);
    if (coords) return coords;
    throw new Error(`Elemento com texto contendo "${action.text}" não foi encontrado.`);
  }
  return { x: 400, y: 300 };
}

async function runAction(cdp, action, index, total) {
  const type = action.type;
  const desc = action.description ? ` (${action.description})` : '';
  const prefix = `[${index + 1}/${total}] ${type.toUpperCase()}${desc}:`;

  switch (type) {
    case 'wait': {
      const ms = action.ms || 500;
      log(`${prefix} Aguardando ${ms}ms...`);
      await new Promise(r => setTimeout(r, ms));
      break;
    }
    case 'click': {
      const coords = await resolveCoordinates(cdp, action);
      log(`${prefix} Clicando em (${coords.x}, ${coords.y})...`);
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: coords.x,
        y: coords.y,
        button: action.button || 'left',
        clickCount: 1
      });
      await new Promise(r => setTimeout(r, 50));
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: coords.x,
        y: coords.y,
        button: action.button || 'left',
        clickCount: 1
      });
      break;
    }
    case 'touchpad_tap': {
      const coords = await resolveCoordinates(cdp, action);
      log(`${prefix} Simulando tap de touchpad em (${coords.x}, ${coords.y})...`);
      await cdp.send('Input.dispatchPointerEvent', {
        type: 'pointerDown',
        x: coords.x,
        y: coords.y,
        button: 'left',
        buttons: 1,
        pointerType: 'touch'
      });
      await new Promise(r => setTimeout(r, 40));
      await cdp.send('Input.dispatchPointerEvent', {
        type: 'pointerUp',
        x: coords.x,
        y: coords.y,
        button: 'left',
        buttons: 0,
        pointerType: 'touch'
      });
      break;
    }
    case 'press':
    case 'key': {
      const key = action.key || 'Space';
      log(`${prefix} Pressionando tecla "${key}"...`);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: key, text: key.length === 1 ? key : undefined });
      await new Promise(r => setTimeout(r, 50));
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: key });
      break;
    }
    case 'keyDown': {
      const key = action.key || 'w';
      log(`${prefix} Segurando tecla "${key}"...`);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: key, text: key.length === 1 ? key : undefined });
      break;
    }
    case 'keyUp': {
      const key = action.key || 'w';
      log(`${prefix} Soltando tecla "${key}"...`);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: key });
      break;
    }
    case 'screenshot': {
      const name = action.name || `screenshot_${Date.now()}`;
      const outDir = path.resolve(process.cwd(), 'test-output', 'screenshots');
      fs.mkdirSync(outDir, { recursive: true });
      const filePath = path.join(outDir, `${name}.png`);
      log(`${prefix} Capturando screenshot...`);
      const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
      success(`Screenshot gravado em: ${filePath}`);
      break;
    }
    case 'eval': {
      log(`${prefix} Avaliando JavaScript no jogo...`);
      const val = await cdp.eval(action.code);
      console.log(`  ${colors.bright}Resultado:${colors.reset}`, JSON.stringify(val, null, 2));
      break;
    }
    case 'assert': {
      log(`${prefix} Verificando assertiva: ${action.code}`);
      const val = await cdp.eval(action.code);
      if (!val) {
        throw new Error(`Falha na asserção! Expressão retornou falso: ${action.code}`);
      }
      success(`Asserção confirmada (verdadeira).`);
      break;
    }
    default:
      warn(`Tipo de ação desconhecido: "${type}". Pulando.`);
  }
}

async function main() {
  console.log(`\n========================================================================`);
  console.log(` ${colors.bright}EXECUTOR DE TESTES & MACROS AUTOMATIZADOS${colors.reset}`);
  console.log(`------------------------------------------------------------------------`);
  console.log(` Script:      ${resolvedPath}`);
  console.log(` Alvo CDP:    http://${cdpHost}:${cdpPort}`);
  console.log(` Total ações: ${actions.length}`);
  console.log(`========================================================================\n`);

  log(`Conectando ao jogo via CDP (${cdpHost}:${cdpPort})...`);
  const wsUrl = await findCdpTarget(cdpHost, cdpPort);
  log(`Alvo encontrado: ${wsUrl}`);

  const cdp = new SimpleCdpClient(wsUrl);
  await cdp.connect();
  success('Conectado ao jogo com sucesso!\n');

  for (let i = 0; i < actions.length; i++) {
    await runAction(cdp, actions[i], i, actions.length);
  }

  cdp.close();

  console.log(`\n========================================================================`);
  success(`Todas as ${actions.length} ações do script foram executadas com êxito!`);
  console.log(`========================================================================\n`);
}

main().catch(err => {
  fail(`Erro durante a execução do script de teste: ${err.message}`);
  process.exit(1);
});
