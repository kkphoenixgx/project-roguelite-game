#!/usr/bin/env node
/**
 * scripts/ai-game-tester.js
 *
 * Cliente de Testes Automatizados via Chrome DevTools Protocol (CDP) para IA.
 * Conecta-se ao Chromium rodando o jogo BUILDADO no container Docker,
 * valida a inicialização dos módulos, tela, Canvas WebGL/2D, captura screenshots
 * e valida a estabilidade da taxa de quadros e integridade da engine.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const CDP_HOST = process.env.CDP_HOST || '127.0.0.1';
const CDP_PORT = process.env.CDP_PORT || 9222;
const OUTPUT_DIR = process.env.OUTPUT_DIR || path.join(process.cwd(), 'docker', 'test-output');

function log(msg, ...args) {
  console.log(`[AI-Tester] ${msg}`, ...args);
}

function error(msg, ...args) {
  console.error(`[AI-Tester ERROR] ${msg}`, ...args);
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
          reject(new Error(`Falha no parse JSON de ${url}: ${e.message} - Resposta: ${data}`));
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
            if (payload.error) {
              cb.reject(new Error(`CDP Error [${payload.error.code}]: ${payload.error.message}`));
            } else {
              cb.resolve(payload.result);
            }
          } else if (payload.method && this.eventListeners.has(payload.method)) {
            for (const listener of this.eventListeners.get(payload.method)) {
              listener(payload.params);
            }
          }
        } catch (e) {
          error('Erro ao processar mensagem CDP:', e);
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

  on(method, listener) {
    if (!this.eventListeners.has(method)) {
      this.eventListeners.set(method, []);
    }
    this.eventListeners.get(method).push(listener);
  }

  close() {
    if (this.ws) {
      this.ws.close();
    }
  }
}

async function waitForCdp(maxRetries = 30, intervalMs = 1000) {
  const versionUrl = `http://${CDP_HOST}:${CDP_PORT}/json/version`;
  log(`Aguardando porta CDP em ${versionUrl}...`);

  for (let i = 1; i <= maxRetries; i++) {
    try {
      const version = await fetchJson(versionUrl);
      log(`CDP detectado: ${version.Browser}`);
      return version;
    } catch {
      await new Promise(r => setTimeout(r, intervalMs));
    }
  }
  throw new Error(`Tempo limite esgotado esperando CDP em ${versionUrl}`);
}

async function findGamePage() {
  const listUrl = `http://${CDP_HOST}:${CDP_PORT}/json/list`;
  const targets = await fetchJson(listUrl);
  const page = targets.find(t => t.type === 'page');
  if (!page) {
    throw new Error('Nenhuma página ativa encontrada no Chromium.');
  }
  if (page.webSocketDebuggerUrl) {
    const url = new URL(page.webSocketDebuggerUrl);
    url.hostname = CDP_HOST;
    url.port = String(CDP_PORT);
    page.webSocketDebuggerUrl = url.toString();
  }
  return page;
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  if (result.exceptionDetails) {
    throw new Error(`Runtime Exception: ${JSON.stringify(result.exceptionDetails)}`);
  }
  return result.result?.value;
}

async function runAiGameTest() {
  log('==================================================');
  log('Iniciando Verificação de Jogo Buildado com IA (CDP)');
  log(`Host CDP: ${CDP_HOST}:${CDP_PORT}`);
  log('==================================================');

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const testReport = {
    timestamp: new Date().toISOString(),
    status: 'UNKNOWN',
    browser: null,
    metrics: {},
    consoleLogs: [],
    errors: [],
  };

  try {
    const version = await waitForCdp();
    testReport.browser = version.Browser;

    const gamePage = await findGamePage();
    log(`Página detectada: "${gamePage.title}" (${gamePage.url})`);

    const client = new SimpleCdpClient(gamePage.webSocketDebuggerUrl);
    await client.connect();
    log('Conexão WebSocket com a página estabelecida via CDP.');

    await client.send('Runtime.enable');
    await client.send('Page.enable');
    await client.send('DOM.enable');

    client.on('Runtime.consoleAPICalled', (params) => {
      const text = params.args.map(a => a.value || a.description || '').join(' ');
      testReport.consoleLogs.push({ type: params.type, text });
      if (params.type === 'error') {
        log(`[Browser Console ERROR] ${text}`);
      }
    });

    client.on('Runtime.exceptionThrown', (params) => {
      const desc = params.exceptionDetails?.text || 'Erro em runtime';
      testReport.errors.push(desc);
      error(`[Browser Exception] ${desc}`);
    });

    log('Aguardando carregamento da engine e renderização do jogo...');
    await new Promise(r => setTimeout(r, 4000));

    // 1. Diagnóstico do DOM e Elementos Canvas
    const canvasInfo = await evaluate(client, `(() => {
      const canvases = Array.from(document.querySelectorAll('canvas')).map(c => ({
        id: c.id || '(sem id)',
        className: c.className || '(sem classe)',
        width: c.width,
        height: c.height,
        clientWidth: c.clientWidth,
        clientHeight: c.clientHeight
      }));
      return {
        title: document.title,
        bodyChildCount: document.body.childElementCount,
        canvases: canvases,
        url: window.location.href
      };
    })()`);

    log('Informações do DOM extraídas:', JSON.stringify(canvasInfo, null, 2));
    testReport.domInfo = canvasInfo;

    // 2. Telemetria do Game Loop (Taxa de Quadros via requestAnimationFrame)
    log('Medindo estabilidade e taxa de quadros (FPS) por 2 segundos...');
    const fpsTelemetry = await evaluate(client, `new Promise((resolve) => {
      let frames = 0;
      const start = performance.now();
      function loop(now) {
        frames++;
        if (now - start >= 2000) {
          const elapsed = (now - start) / 1000;
          resolve({
            frames,
            fps: Math.round(frames / elapsed),
            durationSec: elapsed
          });
        } else {
          requestAnimationFrame(loop);
        }
      }
      requestAnimationFrame(loop);
    })`);

    log(`Taxa de atualização da Engine: ${fpsTelemetry.fps} FPS (${fpsTelemetry.frames} quadros em ${fpsTelemetry.durationSec.toFixed(2)}s)`);
    testReport.metrics.fpsTelemetry = fpsTelemetry;

    // 3. Simulação de Ações de Input por IA (Disparo de Teclas WASD / Movimento)
    log('Simulando inputs de movimentação via IA (W, A, S, D)...');
    const simulateKey = async (key, code) => {
      await client.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code });
      await new Promise(r => setTimeout(r, 80));
      await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
      await new Promise(r => setTimeout(r, 40));
    };

    await simulateKey('w', 'KeyW');
    await simulateKey('d', 'KeyD');
    await simulateKey('s', 'KeyS');
    await simulateKey('a', 'KeyA');
    log('Inputs simulados com sucesso.');

    // 4. Captura de Screenshot da Tela Virtual
    log('Capturando screenshot da tela para auditoria visual da IA...');
    const screenshotData = await client.send('Page.captureScreenshot', { format: 'png' });
    const screenshotPath = path.join(OUTPUT_DIR, 'ai-test-screenshot.png');
    fs.writeFileSync(screenshotPath, Buffer.from(screenshotData.data, 'base64'));
    log(`Screenshot gravada em: ${screenshotPath}`);
    testReport.screenshot = screenshotPath;

    // 5. Validação dos Critérios de Sucesso
    const hasCanvas = canvasInfo.canvases && canvasInfo.canvases.length > 0;
    const isFpsHealthy = fpsTelemetry.fps >= 10; // Em software rendering virtual, esperamos pelo menos 10-60 FPS
    const noFatalErrors = testReport.errors.length === 0;

    if (hasCanvas && isFpsHealthy && noFatalErrors) {
      testReport.status = 'PASSED';
      log('==================================================');
      log(' ✅ TESTE DE INTEGRAÇÃO COM IA CONCLUÍDO COM SUCESSO!');
      log('==================================================');
    } else {
      testReport.status = 'FAILED';
      log('==================================================');
      log(` ❌ TESTE FALHOU! Canvas: ${hasCanvas}, FPS: ${fpsTelemetry.fps}, Erros: ${testReport.errors.length}`);
      log('==================================================');
    }

    client.close();
  } catch (err) {
    error('Exceção fatal durante execução do teste:', err);
    testReport.status = 'ERROR';
    testReport.exception = err.message || String(err);
  } finally {
    const reportPath = path.join(OUTPUT_DIR, 'ai-test-report.json');
    fs.writeFileSync(reportPath, JSON.stringify(testReport, null, 2), 'utf-8');
    log(`Relatório salvo em: ${reportPath}`);
  }

  if (testReport.status !== 'PASSED') {
    process.exit(1);
  }
}

runAiGameTest().catch((err) => {
  error('Falha não tratada:', err);
  process.exit(1);
});
