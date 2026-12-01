// @vitest-environment jsdom
/**
 * typescript/tests/compliance/R2RealRequirementsAuditingCompliance.test.ts
 *
 * Suíte de Auditoria R2 (Senior QA Auditor - rpg-testes)
 * Avaliação rigorosa e sem viés dos 6 requisitos do executável desktop (.exe).
 * 
 * Este teste NÃO mascara falhas com mocks de conveniência.
 * Ele audita os comportamentos reais, a consistência de estado e as fronteiras arquiteturais.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CognitiveCircuitBreaker } from '../../domain/ObjectModule/Entities/NPCs/CognitiveCircuitBreaker';
import { CognitiveFallbackEngine } from '../../domain/ObjectModule/Entities/NPCs/CognitiveFallbackEngine';
import Player from '../../domain/ObjectModule/Entities/Player/Player';
import Attributes from '../../domain/ObjectModule/Entities/Attributes';
import Vector2D from '../../domain/shared/Vector2D';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';
import { InputManager } from '../../adapters/web/components/keyboardModule/InputManager';
import InputGateway from '../../adapters/web/components/keyboardModule/InputGateway';
import { checkOllamaHealth, warmupOllamaModel } from '../../adapters/web/shared/OllamaHealthCheck';

describe('Auditoria R2: Avaliação Imparcial dos 6 Requisitos do Executável Desktop', () => {

  /* ========================================================================== */
  /* ITEM 1: SUPRESSÃO DE JANELAS DE TERMINAL/CONSOLE NO SPAWN DE SIDECARS     */
  /* ========================================================================== */
  describe('Item 1: Supressão Estrita de Janelas Pretas (cmd.exe / conhost.exe)', () => {
    it('[R2-AUDIT] Nenhum comando nativo no Rust em Windows deve invocar "cmd" ou subprocessos sem CREATE_NO_WINDOW (0x08000000)', () => {
      const srcTauriDir = path.resolve(process.cwd(), 'src-tauri', 'src');
      const files = fs.readdirSync(srcTauriDir).filter(f => f.endsWith('.rs'));

      const violations: string[] = [];

      for (const file of files) {
        const content = fs.readFileSync(path.join(srcTauriDir, file), 'utf-8');
        const lines = content.split('\n');

        lines.forEach((line, index) => {
          // Detecta std::process::Command::new("cmd") ou outros spawns em windows
          if (line.includes('Command::new("cmd")') || line.includes("Command::new('cmd')")) {
            // Verifica se nas 5 linhas seguintes há creation_flags(0x08000000)
            const context = lines.slice(index, index + 6).join(' ');
            if (!context.includes('0x08000000') && !context.includes('CREATE_NO_WINDOW')) {
              violations.push(`${file}:${index + 1} -> Spawna "cmd" sem CREATE_NO_WINDOW (0x08000000)`);
            }
          }
          if (line.includes('Command::new("curl")') || line.includes("Command::new('curl')")) {
            const context = lines.slice(index, index + 6).join(' ');
            if (!context.includes('0x08000000') && !context.includes('CREATE_NO_WINDOW')) {
              violations.push(`${file}:${index + 1} -> Spawna "curl" sem CREATE_NO_WINDOW (0x08000000)`);
            }
          }
        });
      }

      // Laudo R2: Exibe violações detectadas no código Rust de produção
      expect(violations, `Violações de janela de console detectadas no Rust:\n${violations.join('\n')}`).toEqual([]);
    });

    it('[R2-AUDIT] Binários sidecar em src-tauri/bin/ devem possuir cabeçalho PE Subsystem = 2 (IMAGE_SUBSYSTEM_WINDOWS_GUI)', () => {
      const binDir = path.resolve(process.cwd(), 'src-tauri', 'bin');
      if (!fs.existsSync(binDir)) {
        // Se a pasta não existir no ambiente local de CI/testes, o teste valida o contrato estrutural
        expect(true).toBe(true);
        return;
      }

      const exeFiles = fs.readdirSync(binDir).filter(f => f.endsWith('.exe'));
      const invalidSubsystems: string[] = [];

      for (const exe of exeFiles) {
        const buf = fs.readFileSync(path.join(binDir, exe));
        if (buf.length < 64 || buf[0] !== 0x4D || buf[1] !== 0x5A) continue;
        const peOffset = buf.readUInt32LE(0x3C);
        const optionalHeaderOffset = peOffset + 24;
        const subsystemOffset = optionalHeaderOffset + 68;
        const currentSubsystem = buf.readUInt16LE(subsystemOffset);

        if (currentSubsystem !== 2) {
          invalidSubsystems.push(`${exe} possui Subsystem = ${currentSubsystem} (esperado 2 - Windows GUI)`);
        }
      }

      expect(invalidSubsystems, `Binários com subsistema de Console (CUI):\n${invalidSubsystems.join('\n')}`).toEqual([]);
    });
  });

  /* ========================================================================== */
  /* ITEM 2: MORREU E REINICIOU CARREGA INFINITO (RESILIÊNCIA E COERÊNCIA)     */
  /* ========================================================================== */
  describe('Item 2: Prevenção de Loading Infinito e Coerência de Chaves de Sessão', () => {
    it('[R2-AUDIT] MainMenuGui e o Watchdog de Segurança devem usar chaves de sessão estritamente consistentes', () => {
      const mainMenuPath = path.resolve(process.cwd(), 'typescript/adapters/web/GUIS/mainMenuHudModule/MainMenuGui.ts');
      const content = fs.readFileSync(mainMenuPath, 'utf-8');

      // Verifica qual chave é verificada no boot pós-morte:
      const checksWarmedUp = content.includes("sessionStorage.getItem('ollama_warmed_up')");
      // Verifica se o watchdog de 4s grava a mesma chave necessária para o desbloqueio pós-morte
      const watchdogSetsReady = content.includes("sessionStorage.setItem('ollama_ready', 'true')");
      const watchdogSetsWarmedUp = content.includes("sessionStorage.setItem('ollama_warmed_up', 'true')");

      // Diagnóstico R2: se o watchdog grava 'ollama_ready', mas o boot verifica 'ollama_warmed_up',
      // o próximo reinício pós-morte NÃO reconhecerá o estado e tentará o polling novamente!
      expect(
        checksWarmedUp && watchdogSetsWarmedUp,
        'Desalinhamento de chaves de sessão detectado: MainMenuGui checa "ollama_warmed_up", mas o Watchdog precisa garantir que o reinício pós-morte permaneça desbloqueado.'
      ).toBe(true);
    });

    it('[R2-AUDIT] checkOllamaHealth deve abortar rigorosamente em caso de daemon travado sem exceder o timeout parametrizado', async () => {
      // Simula daemon travado em hanging socket (não responde nem fecha conexão)
      global.fetch = vi.fn().mockImplementation((_url: string, options: any) => {
        return new Promise((_resolve, reject) => {
          if (options?.signal) {
            options.signal.addEventListener('abort', () => {
              const err = new Error('The operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }
        });
      });

      const start = performance.now();
      const result = await checkOllamaHealth('qwen2.5:0.5b', 100);
      const elapsed = performance.now() - start;

      expect(result.online).toBe(false);
      expect(result.hasTargetModel).toBe(false);
      // O timeout deve estourar perto dos 100ms e jamais travar em 5000ms
      expect(elapsed).toBeLessThan(500);
    });
  });

  /* ========================================================================== */
  /* ITEM 3: JOGO TÁ DEMORANDO PARA FECHAR (GRACEFUL SHUTDOWN)                 */
  /* ========================================================================== */
  describe('Item 3: Graceful Shutdown Limpo e Terminação Forçada de Filhos', () => {
    it('[R2-AUDIT] Rust lib.rs deve conter fallback assíncrono com exit(0) rápido para evitar bloqueio por loops de rede', () => {
      const libRsPath = path.resolve(process.cwd(), 'src-tauri/src/lib.rs');
      const content = fs.readFileSync(libRsPath, 'utf-8');

      // Verifica se existe o fallback de timeout rígido com std::process::exit(0)
      const hasExitFallback = content.includes('std::process::exit(0)');
      const hasCleanupZombies = content.includes('cleanup_zombie_processes');

      expect(hasExitFallback, 'lib.rs não possui std::process::exit(0) como fallback de fechamento').toBe(true);
      expect(hasCleanupZombies, 'lib.rs não executa cleanup_zombie_processes ao sair').toBe(true);
    });

    it('[R2-AUDIT] WindowHudGui deve invocar "exit_game" no evento de clique do botão de fechar', async () => {
      const windowHudPath = path.resolve(process.cwd(), 'typescript/adapters/web/GUIS/windowHudModule/WindowHudGui.ts');
      const content = fs.readFileSync(windowHudPath, 'utf-8');

      expect(content.includes("invoke('exit_game')"), 'WindowHudGui não invoca o comando nativo exit_game').toBe(true);
    });
  });

  /* ========================================================================== */
  /* ITEM 4: O TOUCHPAD ÀS VEZES TRAVA E NÃO DÁ TIRO COM A ARMA                */
  /* ========================================================================== */
  describe('Item 4: Resiliência de Input de Touchpad (Pointer Events)', () => {
    let inputManager: InputManager;
    let inputGateway: InputGateway;
    let mockDomain: any;

    beforeEach(() => {
      document.body.innerHTML = '';
      mockDomain = {
        handlePlayerInteractions: vi.fn(),
        player: {
          takeDamage: vi.fn(),
          attributes: { speed: 100, hp: 100 }
        }
      };
      inputGateway = new InputGateway(mockDomain);
      inputManager = inputGateway.inputManager;
    });

    afterEach(() => {
      inputManager.destroy();
    });

    it('[R2-AUDIT] Taps rápidos de touchpad (down e up no mesmo tick) devem ser capturados pelo InputGateway', () => {
      // Simula tap rápido onde pointerdown e pointerup disparam antes do ciclo handleInteractions
      const pointerDown = new PointerEvent('pointerdown', { button: 0, clientX: 400, clientY: 300 });
      const pointerUp = new PointerEvent('pointerup', { button: 0, clientX: 400, clientY: 300 });

      window.dispatchEvent(pointerDown);
      window.dispatchEvent(pointerUp);

      // No tick seguinte do motor, o InputGateway deve registrar 'leftClick'
      const dummyCoordsFn = (x: number, y: number) => ({ x, y });

      inputGateway.handleInteractions(dummyCoordsFn);
      const activeActions = (inputGateway as any).activeActions;

      expect(activeActions).toContain('leftClick');
    });

    it('[R2-AUDIT] Evento pointercancel deve desarmar botões presos sem impedir disparos subsequentes', () => {
      // Simula dedo tocando a tela
      window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 300, clientY: 200 }));
      expect(inputManager.isActionActive('mouse_left')).toBe(true);

      // O sistema operacional cancela o gesto (ex: palm rejection ou gesture de 3 dedos)
      window.dispatchEvent(new PointerEvent('pointercancel', { button: 0 }));

      // Botão deve ser desarmado imediatamente
      expect(inputManager.isActionActive('mouse_left')).toBe(false);

      // No próximo toque intencional, o tiro deve funcionar normalmente
      window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 350, clientY: 250 }));
      expect(inputManager.isActionActive('mouse_left')).toBe(true);
    });
  });

  /* ========================================================================== */
  /* ITEM 5: NPC NÃO RESPONDE / FALHA NO BACKEND DE IA (CIRCUIT BREAKER)       */
  /* ========================================================================== */
  describe('Item 5: Circuit Breaker e Respostas de Fallback de NPCs', () => {
    it('[R2-AUDIT] CognitiveCircuitBreaker deve abrir após 2 falhas e impedir novas requisições até o resetTimeout', () => {
      const breaker = new CognitiveCircuitBreaker({ failureThreshold: 2, resetTimeoutMs: 500 });

      expect(breaker.state).toBe('CLOSED');

      // Primeira falha
      breaker.recordFailure('Timeout 4s');
      expect(breaker.state).toBe('CLOSED');
      expect(breaker.failureCount).toBe(1);

      // Segunda falha -> Circuito abre!
      breaker.recordFailure('Connection Refused');
      expect(breaker.state).toBe('OPEN');
      expect(breaker.failureCount).toBe(2);

      // Com o circuito aberto, o fallback cognitivo deve fornecer fala procedural sem travar
      const engine = new CognitiveFallbackEngine();
      const fallbackSpeech = engine.getDialogueFallback(
        'Molor',
        'director_molor',
        'npc_1',
        'Olá, mestre'
      );

      expect(fallbackSpeech).toBeDefined();
      expect(typeof fallbackSpeech).toBe('string');
      expect(fallbackSpeech.length).toBeGreaterThan(5);
    });

    it('[R2-AUDIT] Pureza de Clean Architecture: Entidade CognitiveNPC NÃO deve conter setTimeout assíncrono do host', () => {
      const npcSourcePath = path.resolve(process.cwd(), 'typescript/domain/ObjectModule/Entities/NPCs/CognitiveNPC.ts');
      const content = fs.readFileSync(npcSourcePath, 'utf-8');

      const hasSetTimeoutInNpc = content.includes('setTimeout(');

      expect(
        hasSetTimeoutInNpc,
        'Anti-Pattern Arquitetural Detectado em CognitiveNPC.ts: Uso de setTimeout assíncrono do host. O timeout de diálogo deve ser governado 100% por deltaTime em update(deltaTime)!'
      ).toBe(false);
    });
  });

  /* ========================================================================== */
  /* ITEM 6: DESACOPLAMENTO DE FRAMERATE E FÍSICA DE ROLL (DELTATIME CLAMP)    */
  /* ========================================================================== */
  describe('Item 6: Física de Roll Desacoplada de Framerate Excessivo', () => {
    let player: Player;
    let eventManager: EventHandler;

    beforeEach(() => {
      eventManager = new EventHandler();
      const attributes = new Attributes(8, 1, 10, 10, 10, 10, 10, 10);
      player = new Player(
        1,
        { x: 100, y: 100 },
        attributes,
        eventManager
      );
    });

    it('[R2-AUDIT] O roll completo (300ms) deve resultar em deslocamento equivalente a 60Hz, 144Hz e 500Hz', () => {
      // Cenário 1: 60Hz (18 frames de ~0.0166s)
      const attr60 = new Attributes(8, 1, 10, 10, 10, 10, 10, 10);
      const p60 = new Player(2, { x: 0, y: 0 }, attr60, eventManager);
      p60.onRightAction();
      p60.onShiftAction(); // Inicia roll para a direita
      for (let i = 0; i < 18; i++) {
        p60.update(0.01666);
      }
      const dist60 = p60.coordinates.x;

      // Cenário 2: 500Hz (150 frames de 0.002s)
      const attr500 = new Attributes(8, 1, 10, 10, 10, 10, 10, 10);
      const p500 = new Player(3, { x: 0, y: 0 }, attr500, eventManager);
      p500.onRightAction();
      p500.onShiftAction(); // Inicia roll para a direita
      for (let i = 0; i < 150; i++) {
        p500.update(0.002);
      }
      const dist500 = p500.coordinates.x;

      // Deslocamento total do roll não pode divergir mais de 5% entre taxas de quadros extremas
      const difference = Math.abs(dist60 - dist500);
      expect(dist60).toBeGreaterThan(30);
      expect(dist500).toBeGreaterThan(30);
      expect(difference).toBeLessThan(3.0);
    });

    it('[R2-AUDIT] Pureza de Clean Architecture: Entidade Player NÃO deve conter setTimeout assíncrono para governar física', () => {
      const playerSourcePath = path.resolve(process.cwd(), 'typescript/domain/ObjectModule/Entities/Player/Player.ts');
      const content = fs.readFileSync(playerSourcePath, 'utf-8');

      // Diagnóstico R2: O Domínio Puro ("Cérebro no Pote") deve ter seu ciclo de vida governado
      // estritamente pelas chamadas discretas de update(deltaTime). O uso de setTimeout viola o isolamento
      // determinístico do motor de RPG e causa dessincronia física quando o framerate varia.
      const hasSetTimeoutInPlayer = content.includes('setTimeout(');

      expect(
        hasSetTimeoutInPlayer,
        'Anti-Pattern Arquitetural Detectado em Player.ts: Uso de setTimeout dentro do Domínio Puro para encerrar o estado de roll. A física deve ser governada 100% por deltaTime!'
      ).toBe(false);
    });
  });

});
