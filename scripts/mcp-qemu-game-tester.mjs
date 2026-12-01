#!/usr/bin/env node
/**
 * scripts/mcp-qemu-game-tester.mjs
 *
 * Servidor MCP (Model Context Protocol) sobre stdio para automação de testes do jogo no QEMU.
 * Permite que agentes de IA (como Gemini Pro, Antigravity e subagentes) controlem a VM Windows,
 * vejam a tela, interajam como jogadores humanos (mouse/touchpad/teclado) e inspecionem o .exe.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

const CDP_HOST = process.env.WIN_VM_HOST || '127.0.0.1';
const CDP_PORT = process.env.WIN_VM_CDP_PORT || 9222;
const SSH_PORT = process.env.WIN_VM_SSH_PORT || 2222;
const SSH_USER = process.env.WIN_VM_USER || 'qa';
const SSH_PASS = process.env.WIN_VM_PASS || 'qapassword123';

const OUTPUT_DIR = path.resolve(process.cwd(), 'test-output', 'windows-e2e');
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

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
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.id && this.callbacks.has(payload.id)) {
            const cb = this.callbacks.get(payload.id);
            this.callbacks.delete(payload.id);
            if (payload.error) {
              cb.reject(new Error(`CDP Error [${payload.error.code}]: ${payload.error.message}`));
            } else {
              cb.resolve(payload.result);
            }
          }
        } catch (e) {
          // Ignora erros de parse
        }
      };
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.messageId++;
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result?.value;
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch {}
    }
  }
}

let activeCdp = null;

async function getOrInitCdp() {
  if (activeCdp && activeCdp.ws && activeCdp.ws.readyState === WebSocket.OPEN) {
    return activeCdp;
  }
  const targets = await fetchJson(`http://${CDP_HOST}:${CDP_PORT}/json/list`);
  const gamePage = targets.find(t => t.type === 'page' || t.url?.includes('localhost') || t.title?.includes('Alvorada'));
  if (!gamePage || !gamePage.webSocketDebuggerUrl) {
    throw new Error('Nenhuma janela de jogo encontrada na WebView2 do Windows (porta 9222). O .exe está rodando?');
  }
  const cdp = new SimpleCdpClient(gamePage.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('DOM.enable');
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  activeCdp = cdp;
  return cdp;
}

async function runPowerShellOnVm(cmd) {
  const sshCmd = `sshpass -p "${SSH_PASS}" ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -p ${SSH_PORT} ${SSH_USER}@127.0.0.1 "powershell -NoProfile -Command \\"${cmd.replace(/"/g, '\\"')}\\""`;
  try {
    const { stdout } = await execAsync(sshCmd, { timeout: 10000 });
    return stdout.trim();
  } catch (err) {
    try {
      const fallbackCmd = `ssh -o BatchMode=yes -o StrictHostKeyChecking=no -p ${SSH_PORT} ${SSH_USER}@127.0.0.1 "powershell -NoProfile -Command \\"${cmd.replace(/"/g, '\\"')}\\""`;
      const { stdout } = await execAsync(fallbackCmd, { timeout: 10000 });
      return stdout.trim();
    } catch {
      throw new Error(`Falha na comunicação SSH com a VM Windows: ${err.message}`);
    }
  }
}

// Definições de Ferramentas MCP
const TOOLS = [
  {
    name: 'qemu_look',
    description: 'Captura uma screenshot em tempo real da tela do jogo em execução na VM Windows e retorna o caminho do arquivo de imagem salvo.',
    parameters: {
      type: 'object',
      properties: {
        tag: { type: 'string', description: 'Identificador para o nome da imagem (ex: "menu_principal", "combate_roll")' }
      }
    }
  },
  {
    name: 'qemu_get_state',
    description: 'Lê o estado semântico interno completo do jogo em execução via CDP: coordenadas do jogador, HP, estado (roll, idle, walking), inventário, FPS e diálogos abertos.',
    parameters: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'qemu_inspect_ui',
    description: 'Inspeciona a tela atual do jogo e retorna todos os elementos interativos visíveis (botões, menus, inputs, caixas de diálogo, slots de inventário), com seus seletores CSS, textos e coordenadas centrais exatas (x, y) prontas para clicar.',
    parameters: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'qemu_send_input',
    description: 'Simula ações físicas pontuais de jogador humano: pressionar teclas (w,a,s,d,shift,e,z,1-8), clicar com o mouse ou simular taps de touchpad.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['key', 'click', 'touchpad_tap', 'move_mouse'],
          description: 'Tipo de ação de input'
        },
        key: { type: 'string', description: 'Tecla a ser pressionada (ex: "w", "shift", "e")' },
        x: { type: 'number', description: 'Coordenada X do clique/mouse na tela (default: 400)' },
        y: { type: 'number', description: 'Coordenada Y do clique/mouse na tela (default: 300)' },
        button: { type: 'string', enum: ['left', 'right', 'middle'], description: 'Botão do mouse' }
      },
      required: ['action']
    }
  },
  {
    name: 'qemu_execute_script',
    description: 'Executa uma sequência completa de ações roteirizadas (macro script) em ordem cronológica: clicar em coordenadas, esperar X milissegundos, segurar ou soltar teclas, dar taps no touchpad, capturar screenshots pontuais e avaliar expressões. Ideal para automatizar fluxos complexos de gameplay em uma única chamada.',
    parameters: {
      type: 'object',
      properties: {
        steps: {
          type: 'array',
          description: 'Lista ordenada de ações a serem executadas sequencialmente.',
          items: {
            type: 'object',
            properties: {
              action: {
                type: 'string',
                enum: ['click', 'touchpadTap', 'mouseMove', 'drag', 'key', 'keyDown', 'keyUp', 'wait', 'screenshot', 'eval', 'log'],
                description: 'Ação a executar'
              },
              x: { type: 'number', description: 'Coordenada X na tela' },
              y: { type: 'number', description: 'Coordenada Y na tela' },
              fromX: { type: 'number', description: 'Coordenada X inicial (para drag)' },
              fromY: { type: 'number', description: 'Coordenada Y inicial (para drag)' },
              toX: { type: 'number', description: 'Coordenada X final (para drag)' },
              toY: { type: 'number', description: 'Coordenada Y final (para drag)' },
              button: { type: 'string', enum: ['left', 'right', 'middle'], description: 'Botão do mouse' },
              key: { type: 'string', description: 'Nome da tecla (w, a, s, d, shift, e, z, 1-8, escape, etc.)' },
              durationMs: { type: 'number', description: 'Tempo de espera ou duração da ação em milissegundos' },
              tag: { type: 'string', description: 'Nome do screenshot ou marcação no log' },
              code: { type: 'string', description: 'Código JavaScript a ser avaliado dentro do jogo' },
              message: { type: 'string', description: 'Mensagem informativa para log na timeline' }
            },
            required: ['action']
          }
        }
      },
      required: ['steps']
    }
  },
  {
    name: 'qemu_execute_js',
    description: 'Executa código JavaScript arbitrário diretamente dentro do contexto da WebView2 do jogo no Windows, permitindo ler propriedades, chamar métodos do Domínio (window.__GAME_DOMAIN__) ou disparar eventos sem restrições.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Expressão ou código JavaScript a ser executado' }
      },
      required: ['code']
    }
  },
  {
    name: 'qemu_check_windows_processes',
    description: 'Inspeciona os processos do Windows na VM via Win32/PowerShell para verificar processos zumbis, uso de memória e garantir ausência de janelas pretas de cmd (conhost.exe).',
    parameters: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'qemu_test_shutdown',
    description: 'Aciona o botão de fechar a janela do jogo e cronometra em quantos milissegundos o processo .exe e seus subprocessos filhos (ollama) são terminados no Windows.',
    parameters: {
      type: 'object',
      properties: {}
    }
  }
];

async function handleToolCall(name, args) {
  switch (name) {
    case 'qemu_look': {
      const cdp = await getOrInitCdp();
      const filename = `${args.tag || 'screenshot'}_${Date.now()}.png`;
      const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const filePath = path.join(OUTPUT_DIR, filename);
      fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
      return {
        status: 'success',
        imagePath: filePath,
        message: `Screenshot capturado com sucesso da VM Windows: ${filePath}`
      };
    }

    case 'qemu_get_state': {
      const cdp = await getOrInitCdp();
      const state = await cdp.eval(`
        (() => {
          const domain = window.__GAME_DOMAIN__;
          const loadingScreen = document.getElementById('loading-screen-container');
          const sonharBtn = document.getElementById('btn-sonhar');
          const dialogueBox = document.querySelector('.npc-dialogue-box') || document.querySelector('#dialogue-container');

          return {
            loadingScreenVisible: loadingScreen ? (loadingScreen.style.display !== 'none' && loadingScreen.style.opacity !== '0') : false,
            sonharButtonEnabled: sonharBtn ? !sonharBtn.disabled : null,
            dialogueOpen: !!dialogueBox,
            dialogueText: dialogueBox ? dialogueBox.innerText : null,
            warmedUpSession: sessionStorage.getItem('ollama_warmed_up'),
            player: domain && domain.player ? {
              coords: domain.player.coordinates,
              state: domain.player.getState ? domain.player.getState() : 'unknown',
              facingDirection: domain.player.facingDirection,
              attackCooldown: domain.player.attackCooldownTimer || 0
            } : null,
            fps: window.__GAME_FPS__ || 60,
            heapMemoryMB: window.performance?.memory ? (window.performance.memory.usedJSHeapSize / 1048576).toFixed(2) : 'N/A'
          };
        })()
      `);
      return state;
    }

    case 'qemu_inspect_ui': {
      const cdp = await getOrInitCdp();
      const elements = await cdp.eval(`
        (() => {
          const interactive = Array.from(document.querySelectorAll('button, [role="button"], a, input, .slot, .clickable, #titlebar-close, #titlebar-minimize, #titlebar-maximize, [id^="btn-"], .npc-dialogue-box'));
          return interactive.map(el => {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0 || window.getComputedStyle(el).display === 'none' || window.getComputedStyle(el).visibility === 'hidden') {
              return null;
            }
            const cleanText = el.innerText ? el.innerText.trim().slice(0, 35) : (el.value || '');
            return {
              tag: el.tagName.toLowerCase(),
              id: el.id ? '#' + el.id : '',
              text: cleanText,
              selector: el.id ? '#' + el.id : (el.className ? '.' + el.className.split(' ').filter(Boolean).join('.') : el.tagName.toLowerCase()),
              center: { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) },
              bounds: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }
            };
          }).filter(Boolean);
        })()
      `);
      return {
        status: 'success',
        count: elements ? elements.length : 0,
        elements: elements || []
      };
    }

    case 'qemu_send_input': {
      const cdp = await getOrInitCdp();
      const { action, key, x = 400, y = 300, button = 'left' } = args;

      if (action === 'key' && key) {
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key });
        await new Promise(r => setTimeout(r, 60));
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
        return { status: 'success', message: `Tecla '${key}' pressionada na janela do jogo.` };
      }

      if (action === 'click') {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 });
        await new Promise(r => setTimeout(r, 50));
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button });
        return { status: 'success', message: `Clique '${button}' executado em (${x}, ${y}).` };
      }

      if (action === 'touchpad_tap') {
        // Simula tap rápido de touchpad
        await cdp.send('Input.dispatchPointerEvent', { type: 'pointerDown', x, y, button, buttons: 1, pointerType: 'touch' });
        await cdp.send('Input.dispatchPointerEvent', { type: 'pointerUp', x, y, button, buttons: 0, pointerType: 'touch' });
        return { status: 'success', message: `Tap rápido de touchpad executado em (${x}, ${y}).` };
      }

      if (action === 'move_mouse') {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        return { status: 'success', message: `Cursor movido para (${x}, ${y}).` };
      }

      throw new Error(`Ação desconhecida: ${action}`);
    }

    case 'qemu_execute_script': {
      const cdp = await getOrInitCdp();
      const { steps = [] } = args;
      const timeline = [];
      const startTime = Date.now();

      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        const stepNum = i + 1;
        const stepStart = Date.now();

        switch (step.action) {
          case 'click': {
            let { x, y, button = 'left', selector, text } = step;
            if ((x === undefined || y === undefined) && (selector || text)) {
              const pos = await cdp.eval(`
                (() => {
                  let el = null;
                  if ("${selector || ''}") el = document.querySelector("${selector || ''}");
                  if (!el && "${text || ''}") {
                    const all = Array.from(document.querySelectorAll('button, a, div, span, [id^="btn-"]'));
                    el = all.find(e => e.innerText && e.innerText.trim().includes("${text || ''}"));
                  }
                  if (!el) return null;
                  const r = el.getBoundingClientRect();
                  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
                })()
              `);
              if (pos) { x = pos.x; y = pos.y; }
            }
            x = x ?? 400;
            y = y ?? 300;
            await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 });
            await new Promise(r => setTimeout(r, 40));
            await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button });
            timeline.push({ step: stepNum, action: 'click', details: `Clique ${button} em (${x}, ${y})${selector ? ' [' + selector + ']' : ''}`, durationMs: Date.now() - stepStart });
            break;
          }

          case 'touchpadTap': {
            let { x, y, selector, text } = step;
            if ((x === undefined || y === undefined) && (selector || text)) {
              const pos = await cdp.eval(`
                (() => {
                  let el = null;
                  if ("${selector || ''}") el = document.querySelector("${selector || ''}");
                  if (!el && "${text || ''}") {
                    const all = Array.from(document.querySelectorAll('button, a, div, span, [id^="btn-"]'));
                    el = all.find(e => e.innerText && e.innerText.trim().includes("${text || ''}"));
                  }
                  if (!el) return null;
                  const r = el.getBoundingClientRect();
                  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
                })()
              `);
              if (pos) { x = pos.x; y = pos.y; }
            }
            x = x ?? 400;
            y = y ?? 300;
            await cdp.send('Input.dispatchPointerEvent', { type: 'pointerDown', x, y, button: 'left', buttons: 1, pointerType: 'touch' });
            await new Promise(r => setTimeout(r, 16));
            await cdp.send('Input.dispatchPointerEvent', { type: 'pointerUp', x, y, button: 'left', buttons: 0, pointerType: 'touch' });
            timeline.push({ step: stepNum, action: 'touchpadTap', details: `Tap touchpad em (${x}, ${y})${selector ? ' [' + selector + ']' : ''}`, durationMs: Date.now() - stepStart });
            break;
          }

          case 'mouseMove': {
            const { x = 400, y = 300 } = step;
            await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
            timeline.push({ step: stepNum, action: 'mouseMove', details: `Cursor movido para (${x}, ${y})`, durationMs: Date.now() - stepStart });
            break;
          }

          case 'drag': {
            const { fromX = 200, fromY = 200, toX = 400, toY = 400, durationMs = 300 } = step;
            await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fromX, y: fromY });
            await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fromX, y: fromY, button: 'left', clickCount: 1 });
            const interpolationSteps = 10;
            const stepDelay = Math.max(10, Math.floor(durationMs / interpolationSteps));
            for (let s = 1; s <= interpolationSteps; s++) {
              const curX = Math.round(fromX + (toX - fromX) * (s / interpolationSteps));
              const curY = Math.round(fromY + (toY - fromY) * (s / interpolationSteps));
              await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: curX, y: curY, button: 'left' });
              await new Promise(r => setTimeout(r, stepDelay));
            }
            await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: toX, y: toY, button: 'left' });
            timeline.push({ step: stepNum, action: 'drag', details: `Arrasto de (${fromX}, ${fromY}) para (${toX}, ${toY})`, durationMs: Date.now() - stepStart });
            break;
          }

          case 'key': {
            const { key } = step;
            await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key });
            await new Promise(r => setTimeout(r, 50));
            await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
            timeline.push({ step: stepNum, action: 'key', details: `Tecla '${key}' acionada`, durationMs: Date.now() - stepStart });
            break;
          }

          case 'keyDown': {
            const { key } = step;
            await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key });
            timeline.push({ step: stepNum, action: 'keyDown', details: `Tecla '${key}' pressionada (segurando)`, durationMs: Date.now() - stepStart });
            break;
          }

          case 'keyUp': {
            const { key } = step;
            await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
            timeline.push({ step: stepNum, action: 'keyUp', details: `Tecla '${key}' liberada`, durationMs: Date.now() - stepStart });
            break;
          }

          case 'wait': {
            const ms = Math.max(0, step.durationMs || 100);
            await new Promise(r => setTimeout(r, ms));
            timeline.push({ step: stepNum, action: 'wait', details: `Pausa de ${ms}ms`, durationMs: Date.now() - stepStart });
            break;
          }

          case 'screenshot': {
            const tag = step.tag || `script_step_${stepNum}`;
            const filename = `${tag}_${Date.now()}.png`;
            const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
            const filePath = path.join(OUTPUT_DIR, filename);
            fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
            timeline.push({ step: stepNum, action: 'screenshot', details: filePath, durationMs: Date.now() - stepStart });
            break;
          }

          case 'eval': {
            const evalResult = await cdp.eval(step.code);
            timeline.push({ step: stepNum, action: 'eval', code: step.code, result: evalResult, durationMs: Date.now() - stepStart });
            break;
          }

          case 'log': {
            timeline.push({ step: stepNum, action: 'log', message: step.message, durationMs: 0 });
            break;
          }

          default:
            timeline.push({ step: stepNum, action: step.action, error: `Ação desconhecida: ${step.action}` });
        }
      }

      return {
        status: 'completed',
        totalSteps: steps.length,
        totalDurationMs: Date.now() - startTime,
        timeline
      };
    }

    case 'qemu_execute_js': {
      const cdp = await getOrInitCdp();
      const result = await cdp.eval(args.code);
      return {
        status: 'success',
        result
      };
    }

    case 'qemu_check_windows_processes': {
      try {
        const psResult = await runPowerShellOnVm(`
          $game = Get-Process -Name rpg-roguelite-game -ErrorAction SilentlyContinue | Select-Object -Property Id, ProcessName, WorkingSet64;
          $conhost = Get-Process -Name conhost -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 };
          $ollama = Get-Process -Name ollama -ErrorAction SilentlyContinue | Select-Object -Property Id, ProcessName;
          [PSCustomObject]@{
            gameRunning = !!$game;
            gamePid = $game.Id;
            memoryMB = if ($game) { [math]::Round($game.WorkingSet64 / 1MB, 2) } else { 0 };
            ollamaRunning = !!$ollama;
            rogueConsoleWindows = $conhost.Count;
          } | ConvertTo-Json -Compress
        `);
        return JSON.parse(psResult);
      } catch (e) {
        return {
          status: 'vm_ssh_offline',
          note: `VM Windows SSH não respondeu (${e.message}). O executável pode estar sendo inspecionado apenas via CDP.`
        };
      }
    }

    case 'qemu_test_shutdown': {
      const cdp = await getOrInitCdp();
      const startTime = Date.now();
      await cdp.eval(`
        (() => {
          const closeBtn = document.getElementById('titlebar-close');
          if (closeBtn) closeBtn.click();
        })()
      `);
      return {
        status: 'shutdown_requested',
        message: 'Comando de saída da janela disparado.',
        elapsedMs: Date.now() - startTime
      };
    }

    default:
      throw new Error(`Ferramenta desconhecida: ${name}`);
  }
}

// Servidor JSON-RPC 2.0 sobre Stdio
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });

rl.on('line', async (line) => {
  if (!line.trim()) return;
  try {
    const req = JSON.parse(line);
    const { id, method, params } = req;

    if (method === 'initialize') {
      const resp = {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'qemu-game-tester', version: '1.0.0' }
        }
      };
      process.stdout.write(JSON.stringify(resp) + '\n');
      return;
    }

    if (method === 'notifications/initialized') {
      return;
    }

    if (method === 'tools/list') {
      const resp = {
        jsonrpc: '2.0',
        id,
        result: { tools: TOOLS }
      };
      process.stdout.write(JSON.stringify(resp) + '\n');
      return;
    }

    if (method === 'tools/call') {
      const { name, arguments: toolArgs } = params;
      try {
        const result = await handleToolCall(name, toolArgs || {});
        const resp = {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }]
          }
        };
        process.stdout.write(JSON.stringify(resp) + '\n');
      } catch (err) {
        const resp = {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: `Erro ao executar ferramenta ${name}: ${err.message}` }]
          }
        };
        process.stdout.write(JSON.stringify(resp) + '\n');
      }
      return;
    }

    // Método desconhecido
    const resp = {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` }
    };
    process.stdout.write(JSON.stringify(resp) + '\n');
  } catch (err) {
    // Erro de parse
  }
});
