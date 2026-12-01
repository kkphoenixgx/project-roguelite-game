#!/usr/bin/env node
/**
 * scripts/record-test-macro.mjs
 *
 * Gravador Interativo de Macros e Inspetor de Coordenadas para Testes E2E.
 * Conecta-se à WebView2 (porta 9222), injeta um overlay visual na tela com mira de coordenadas
 * e grava em tempo real cliques, teclas, seletores e tempos para gerar scripts prontos de teste.
 *
 * Uso:
 *   node scripts/record-test-macro.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const CDP_HOST = process.env.CDP_HOST || '127.0.0.1';
const CDP_PORT = process.env.CDP_PORT || 9222;
const OUTPUT_FILE = path.resolve(process.cwd(), 'test-output', 'recorded-macro.json');
fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`Falha no parse de ${url}: ${e.message}`));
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
    this.eventListeners = new Map();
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
            if (payload.error) cb.reject(new Error(payload.error.message));
            else cb.resolve(payload.result);
          } else if (payload.method && this.eventListeners.has(payload.method)) {
            for (const listener of this.eventListeners.get(payload.method)) {
              listener(payload.params);
            }
          }
        } catch {}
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

  on(method, listener) {
    if (!this.eventListeners.has(method)) this.eventListeners.set(method, []);
    this.eventListeners.get(method).push(listener);
  }

  close() {
    if (this.ws) try { this.ws.close(); } catch {}
  }
}

async function startRecorder() {
  console.log('========================================================================');
  console.log('   GRAVADOR DE MACROS E INSPETOR DE COORDENADAS PARA TESTES AUTOMÁTICOS ');
  console.log('========================================================================');
  console.log(`Conectando à porta CDP http://${CDP_HOST}:${CDP_PORT}...`);

  let targets;
  try {
    targets = await fetchJson(`http://${CDP_HOST}:${CDP_PORT}/json/list`);
  } catch (err) {
    console.error(`❌ Não foi possível conectar ao jogo na porta ${CDP_PORT}.`);
    console.log('   Certifique-se de que o jogo está em execução (npm run qemu:vm:run ou jogo local).');
    process.exit(1);
  }

  const gamePage = targets.find(t => t.type === 'page' || t.url?.includes('localhost') || t.title?.includes('Alvorada'));
  if (!gamePage || !gamePage.webSocketDebuggerUrl) {
    console.error('❌ Nenhuma janela de jogo encontrada na lista de alvos.');
    process.exit(1);
  }

  const cdp = new SimpleCdpClient(gamePage.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Runtime.enable');

  console.log('✓ Conectado ao jogo com sucesso!');
  console.log('Injetando HUD do Inspetor de Coordenadas na tela do jogo...');

  // Injeta o inspetor visual e capturador de eventos diretamente no DOM do jogo
  await cdp.send('Runtime.evaluate', {
    expression: `
      (() => {
        if (window.__QA_RECORDER_ACTIVE__) return;
        window.__QA_RECORDER_ACTIVE__ = true;
        window.__QA_RECORDED_STEPS__ = [];
        let lastActionTime = Date.now();

        // 1. Cria o badge flutuante de coordenadas no canto superior da tela
        const badge = document.createElement('div');
        badge.id = 'qa-coord-badge';
        badge.style.position = 'fixed';
        badge.style.top = '10px';
        badge.style.right = '10px';
        badge.style.zIndex = '999999';
        badge.style.backgroundColor = 'rgba(15, 23, 42, 0.9)';
        badge.style.color = '#38bdf8';
        badge.style.fontFamily = 'monospace';
        badge.style.fontSize = '12px';
        badge.style.padding = '8px 14px';
        badge.style.borderRadius = '6px';
        badge.style.border = '1px solid #0284c7';
        badge.style.pointerEvents = 'none';
        badge.style.boxShadow = '0 4px 12px rgba(0,0,0,0.5)';
        badge.innerText = 'QA Inspector Ativo | Mova o mouse ou clique';
        document.body.appendChild(badge);

        // 2. Rastreador de movimento
        window.addEventListener('mousemove', (e) => {
          const target = document.elementFromPoint(e.clientX, e.clientY);
          const sel = target ? (target.id ? '#' + target.id : (target.className ? '.' + target.className.split(' ')[0] : target.tagName.toLowerCase())) : '';
          badge.innerText = \`Mouse: X=\${e.clientX}, Y=\${e.clientY} | Sel: \${sel}\`;
        }, { passive: true });

        // 3. Capturador de cliques
        window.addEventListener('pointerdown', (e) => {
          const now = Date.now();
          const waitTime = now - lastActionTime;
          lastActionTime = now;

          if (waitTime > 150 && window.__QA_RECORDED_STEPS__.length > 0) {
            window.__QA_RECORDED_STEPS__.push({ action: 'wait', durationMs: Math.min(waitTime, 3000) });
          }

          const target = e.target;
          const selector = target ? (target.id ? '#' + target.id : (target.className ? '.' + target.className.split(' ')[0] : '')) : '';
          const text = target && target.innerText ? target.innerText.trim().slice(0, 20) : '';

          const step = {
            action: 'click',
            x: e.clientX,
            y: e.clientY,
            button: e.button === 2 ? 'right' : (e.button === 1 ? 'middle' : 'left'),
            ...(selector ? { selector } : {}),
            ...(text ? { text } : {})
          };

          window.__QA_RECORDED_STEPS__.push(step);
          console.log('[QA_RECORD_ACTION]', JSON.stringify(step));
        }, { capture: true, passive: true });

        // 4. Capturador de teclas
        window.addEventListener('keydown', (e) => {
          if (['f12', 'f5'].includes(e.key.toLowerCase())) return;
          const now = Date.now();
          const waitTime = now - lastActionTime;
          lastActionTime = now;

          if (waitTime > 150 && window.__QA_RECORDED_STEPS__.length > 0) {
            window.__QA_RECORDED_STEPS__.push({ action: 'wait', durationMs: Math.min(waitTime, 3000) });
          }

          const step = { action: 'keyDown', key: e.key.toLowerCase() };
          window.__QA_RECORDED_STEPS__.push(step);
          console.log('[QA_RECORD_ACTION]', JSON.stringify(step));
        }, { capture: true, passive: true });

        window.addEventListener('keyup', (e) => {
          if (['f12', 'f5'].includes(e.key.toLowerCase())) return;
          const step = { action: 'keyUp', key: e.key.toLowerCase() };
          window.__QA_RECORDED_STEPS__.push(step);
          console.log('[QA_RECORD_ACTION]', JSON.stringify(step));
        }, { capture: true, passive: true });
      })()
    `
  });

  console.log('------------------------------------------------------------------------');
  console.log(' 🎯 MODO GRAVAÇÃO ATIVO NO JOGO!');
  console.log('   - Olhe no canto superior direito da janela do jogo: há um badge mostrando X e Y.');
  console.log('   - Jogue normalmente (clique em botões, ande com WASD, use magias).');
  console.log('   - Cada ação é gravada com suas coordenadas exatas e tempos de espera.');
  console.log('   - Pressione CTRL + C neste terminal para encerrar e gerar o arquivo JSON.');
  console.log('------------------------------------------------------------------------\n');

  // Escuta logs do console para exibir ações gravadas ao vivo no terminal
  cdp.on('Runtime.consoleAPICalled', (params) => {
    if (params.args && params.args[0]?.value === '[QA_RECORD_ACTION]') {
      const stepJson = params.args[1]?.value;
      console.log(`  ▶ Ação registrada: ${stepJson}`);
    }
  });

  const saveAndExit = async () => {
    console.log('\n\nFinalizando gravação e exportando macro de teste...');
    try {
      const res = await cdp.send('Runtime.evaluate', {
        expression: 'JSON.stringify(window.__QA_RECORDED_STEPS__ || [])',
        returnByValue: true
      });
      const steps = JSON.parse(res.result?.value || '[]');
      const macroFile = {
        name: 'Macro Gravada pelo Usuário',
        createdAt: new Date().toISOString(),
        totalSteps: steps.length,
        steps
      };

      fs.writeFileSync(OUTPUT_FILE, JSON.stringify(macroFile, null, 2));
      console.log('========================================================================');
      console.log(` SUCESSO! Macro com ${steps.length} passos salva em:`);
      console.log(` 📁 ${OUTPUT_FILE}`);
      console.log('========================================================================');
      console.log('\nExemplo de uso com qemu_execute_script no MCP:');
      console.log(JSON.stringify({ steps: steps.slice(0, 5) }, null, 2));
      console.log('...\n');
    } catch (e) {
      console.error('Erro ao salvar macro:', e.message);
    }
    cdp.close();
    process.exit(0);
  };

  process.on('SIGINT', saveAndExit);
  process.on('SIGTERM', saveAndExit);
}

startRecorder().catch(err => {
  console.error('Erro no gravador:', err);
  process.exit(1);
});
