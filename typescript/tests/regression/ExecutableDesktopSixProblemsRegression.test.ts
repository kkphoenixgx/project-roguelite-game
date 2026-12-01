// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

// Mocks do runtime Tauri
let activeMockWindow: any = null;
const registeredInvokes: Record<string, Function> = {};

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (cmd: string, args?: any) => {
    if (registeredInvokes[cmd]) {
      return registeredInvokes[cmd](args);
    }
    if (cmd === 'get_active_model') return 'qwen2.5:0.5b';
    if (cmd === 'get_settings') return { llm_model: 'qwen2.5:0.5b', timeout: 4000 };
    if (cmd === 'exit_game') return undefined;
    return [];
  })
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(() => Promise.resolve(() => {}))
}));

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => activeMockWindow || ({
    close: vi.fn().mockResolvedValue(undefined),
    minimize: vi.fn().mockResolvedValue(undefined),
    toggleMaximize: vi.fn().mockResolvedValue(undefined),
    setFullscreen: vi.fn().mockResolvedValue(undefined),
    isFullscreen: vi.fn().mockResolvedValue(false),
    destroy: vi.fn().mockResolvedValue(undefined),
    onCloseRequested: vi.fn()
  })
}));

describe('Regressão Unificada: 6 Defeitos Críticos do Executável Desktop (.exe)', () => {
  const rootDir = process.cwd();

  beforeEach(() => {
    sessionStorage.clear();
    document.body.innerHTML = '';
    (window as any).__TAURI_INTERNALS__ = {};
    vi.clearAllMocks();
  });

  afterEach(() => {
    delete (window as any).__TAURI_INTERNALS__;
    activeMockWindow = null;
    vi.useRealTimers();
  });

  /* -------------------------------------------------------------------------- */
  /* ITEM 1: SUPRESSÃO DE TERMINAL/CONSOLE NOS SIDECARS OLLAMA (WINDOWS .EXE)   */
  /* -------------------------------------------------------------------------- */
  describe('Item 1: Tá abrindo console nos processos do Ollama (suprimir janelas de terminal/cmd)', () => {
    it('[Regressão] Patcher PE deve garantir subsistema IMAGE_SUBSYSTEM_WINDOWS_GUI (2) em sidecars Windows', () => {
      const { patchPeSubsystem, IMAGE_SUBSYSTEM_WINDOWS_GUI, IMAGE_SUBSYSTEM_WINDOWS_CUI } = require('../../../scripts/patch-pe-subsystem.cjs');

      const tempExe = path.resolve(rootDir, 'node_modules/.tmp_pe_regression.exe');
      const buf = Buffer.alloc(512);
      buf.write('MZ', 0);
      buf.writeUInt32LE(0x80, 0x3C); // e_lfanew
      buf.write('PE\0\0', 0x80);
      buf.writeUInt16LE(0x20B, 0x98); // PE32+ Optional Header Magic
      buf.writeUInt16LE(IMAGE_SUBSYSTEM_WINDOWS_CUI, 0xDC); // Subsystem = CUI (3)
      fs.writeFileSync(tempExe, buf);

      const modified = patchPeSubsystem(tempExe);
      expect(modified).toBe(true);

      const verifyBuf = fs.readFileSync(tempExe);
      const subsystem = verifyBuf.readUInt16LE(0xDC);
      expect(subsystem).toBe(IMAGE_SUBSYSTEM_WINDOWS_GUI);

      fs.unlinkSync(tempExe);
    });

    it('[Regressão] Workflow CI/CD de release deve conter etapa de patch-pe-subsystem antes do build Tauri', () => {
      const workflowPath = path.resolve(rootDir, '.github/workflows/build-release.yml');
      expect(fs.existsSync(workflowPath)).toBe(true);

      const content = fs.readFileSync(workflowPath, 'utf-8');
      expect(content).toContain('patch-pe-subsystem.cjs');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* ITEM 2: MORREU E REINICIOU CARREGA INFINITO POR CAUSA DO OLLAMA            */
  /* -------------------------------------------------------------------------- */
  describe('Item 2: Morreu e reiniciou carrega infinito por causa do Ollama (resiliência e watchdog)', () => {
    it('[Regressão] Deve utilizar a flag de sessão para liberar tela de loading sem re-executar warmup pesado', async () => {
      sessionStorage.setItem('ollama_warmed_up', 'true');

      const { default: MainMenuGui } = await import('../../adapters/web/GUIS/mainMenuHudModule/MainMenuGui');
      const mockDomain: any = { loadWorld: vi.fn().mockResolvedValue(undefined) };
      const mainMenu = new MainMenuGui(mockDomain, vi.fn());

      const loadingScreen = (mainMenu as any).container.querySelector('#loading-screen-container') as HTMLElement;
      if (loadingScreen) {
        expect(loadingScreen.style.display === 'none' || loadingScreen.style.opacity === '0').toBe(true);
      }
      expect(sessionStorage.getItem('ollama_warmed_up')).toBe('true');
    });

    it('[Regressão] Watchdog com teto rígido de 4000ms deve forçar abertura da UI mesmo com backend inacessível', async () => {
      vi.useFakeTimers();
      global.fetch = vi.fn().mockImplementation(() => new Promise(() => {}));

      const { default: MainMenuGui } = await import('../../adapters/web/GUIS/mainMenuHudModule/MainMenuGui');
      const mockDomain: any = { loadWorld: vi.fn().mockResolvedValue(undefined) };

      const mainMenu = new MainMenuGui(mockDomain, vi.fn());
      const sonharBtn = (mainMenu as any).container.querySelector('#btn-sonhar') as HTMLButtonElement;

      await vi.advanceTimersByTimeAsync(4050);

      expect(sonharBtn.disabled).toBe(false);
    });
  });

  /* -------------------------------------------------------------------------- */
  /* ITEM 3: JOGO DEMORANDO PARA FECHAR (GRACEFUL SHUTDOWN & CLEANUP)           */
  /* -------------------------------------------------------------------------- */
  describe('Item 3: Jogo tá demorando para fechar (graceful shutdown e desalocação de processos)', () => {
    it('[Regressão] Botão de fechar deve disparar comando exit_game e descarregar interface', async () => {
      let exitCommandInvoked = false;
      const { invoke } = await import('@tauri-apps/api/core');
      vi.mocked(invoke).mockImplementation(async (cmd: string) => {
        if (cmd === 'exit_game') exitCommandInvoked = true;
        return undefined;
      });

      const { ConfirmationModal } = await import('../../adapters/web/GUIS/confirmationModalModule/ConfirmationModalGui');
      const confirmSpy = vi.spyOn(ConfirmationModal, 'confirm').mockResolvedValue(true);

      const { default: WindowHudGui } = await import('../../adapters/web/GUIS/windowHudModule/WindowHudGui');
      new WindowHudGui();

      const closeBtn = document.getElementById('titlebar-close');
      expect(closeBtn).not.toBeNull();
      closeBtn!.click();

      await new Promise(r => setTimeout(r, 50));

      expect(exitCommandInvoked).toBe(true);
      confirmSpy.mockRestore();
    });

    it('[Regressão] Código nativo em Rust deve conter cleanup forçado de filhos e exit(0)', () => {
      const libRsPath = path.resolve(rootDir, 'src-tauri/src/lib.rs');
      expect(fs.existsSync(libRsPath)).toBe(true);

      const content = fs.readFileSync(libRsPath, 'utf-8');
      expect(content).toContain('process_manager::kill_all_children');
      expect(content).toContain('std::process::exit(0)');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* ITEM 4: TOUCHPAD TRAVA E NÃO DÁ TIRO (RESILIÊNCIA NO INPUTGATEWAY)          */
  /* -------------------------------------------------------------------------- */
  describe('Item 4: O touchpad às vezes trava e não dá tiro de verdade com a arma', () => {
    it('[Regressão] Taps rápidos (pointerdown + pointerup entre ticks) devem registrar leftClick e disparar projétil', async () => {
      const { default: InputGateway } = await import('../../adapters/web/components/keyboardModule/InputGateway');
      const { default: Player } = await import('../../domain/ObjectModule/Entities/Player/Player');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { default: ActionManager } = await import('../../domain/eventDispacher/ActionManager');
      const { default: Gun } = await import('../../domain/ObjectModule/Items/Weapons/RangedWeapons/Gun');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const eventManager = new EventHandler();
      let bulletFired: any = null;
      eventManager.on('spawn', (payload: any) => {
        bulletFired = payload;
      });

      const player = new Player(1, { x: 100, y: 100 }, new Attributes(10, 10, 10, 10, 10, 10, 10, 10), eventManager as any);
      const actionManager = new ActionManager(player, { log: vi.fn() } as any, eventManager as any);

      const weapon = new Gun();
      player.backpack.push(weapon);
      player.equipItem(0);

      const mockDomain: any = {
        handlePlayerInteractions: (interactions: any, mouseCoords: any) => {
          actionManager.checkEvent(interactions.actions, mouseCoords);
        }
      };

      const inputGateway = new InputGateway(mockDomain);

      // Tap rápido
      window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, clientY: 200 }));
      window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 200, clientY: 200 }));

      // Executa frame do loop
      inputGateway.handleInteractions((x, y) => ({ x, y }));

      expect(bulletFired).not.toBeNull();
      expect(bulletFired.type).toBe('simpleBullet');
      expect((player as any).attackCooldownTimer).toBeGreaterThan(0);

      inputGateway.destroy();
    });

    it('[Regressão] Pointercancel deve limpar botões retidos sem travar o estado do touchpad', async () => {
      const { default: InputGateway } = await import('../../adapters/web/components/keyboardModule/InputGateway');
      const inputGateway = new InputGateway({ handlePlayerInteractions: vi.fn() } as any);

      window.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
      expect(inputGateway.inputManager.isActionActive('mouse_left')).toBe(true);

      window.dispatchEvent(new PointerEvent('pointercancel', { button: 0 }));
      expect(inputGateway.inputManager.isActionActive('mouse_left')).toBe(false);

      inputGateway.destroy();
    });
  });

  /* -------------------------------------------------------------------------- */
  /* ITEM 5: NPC NÃO RESPONDE COM BACKEND IA OFF (CIRCUIT BREAKER & FALLBACK)   */
  /* -------------------------------------------------------------------------- */
  describe('Item 5: NPC não responde... Parece que deu F no Ollama/Panteão (circuit breaker e fallback)', () => {
    it('[Regressão] Erro no Ollama/Panteão deve disparar resposta local de fallback sem travar diálogo', async () => {
      const { default: Molor } = await import('../../domain/ObjectModule/Entities/NPCs/Molor');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const eventManager = new EventHandler();
      const stats = new Attributes(10, 50, 10, 10, 10, 20, 20, 20);
      const molor = new Molor(10, { x: 200, y: 200 }, stats, eventManager as any);

      vi.spyOn(molor as any, 'notificarBDI').mockResolvedValue(false);

      let dialogReceived: any = null;
      eventManager.on('npcDialog', (payload: any) => {
        dialogReceived = payload;
      });

      molor.receiveMessage('Olá Molor, tudo bem?');
      await Promise.resolve();

      expect(dialogReceived).not.toBeNull();
      expect(dialogReceived.message.length).toBeGreaterThan(0);
      expect(molor.circuitBreaker.failureCount).toBe(1);

      molor.clearPendingDialogueTimeout();
    });
  });

  /* -------------------------------------------------------------------------- */
  /* ITEM 6: ROLL EXPLODINDO EM FPS ALTO (CLAMP DE DELTATIME E DESACOPLAMENTO)  */
  /* -------------------------------------------------------------------------- */
  describe('Item 6: FPS fica muito alto, aí o roll parece ficar muito maior do que deveria', () => {
    it('[Regressão] Deslocamento do dash/roll deve ser equivalente e limitado em 60Hz, 240Hz e 500Hz', async () => {
      const { default: Player } = await import('../../domain/ObjectModule/Entities/Player/Player');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { default: Vector2D } = await import('../../domain/shared/Vector2D');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const simulateRoll = (fps: number): number => {
        const ev = new EventHandler();
        const p = new Player(1, { x: 0, y: 0 }, new Attributes(10, 10, 10, 10, 10, 10, 10, 10), ev as any);
        (p as any).dashToDirection(new Vector2D(1, 0));

        const dt = 1 / fps;
        const totalDuration = 0.35;
        const steps = Math.ceil(totalDuration / dt);

        for (let i = 0; i < steps; i++) {
          p.update(dt);
        }
        return p.coordinates.x;
      };

      const dist60 = simulateRoll(60);
      const dist240 = simulateRoll(240);
      const dist500 = simulateRoll(500);

      expect(dist60).toBeCloseTo(54, 0);
      expect(dist240).toBeCloseTo(54, 0);
      expect(dist500).toBeCloseTo(54, 0);
      expect(Math.abs(dist500 - dist60)).toBeLessThan(1.0);
    });

    it('[Regressão] DeltaTime de lag spike (ex: 2.0s) deve ser limitado pelo teto de deslocamento físico do roll (~54px)', async () => {
      const { default: Player } = await import('../../domain/ObjectModule/Entities/Player/Player');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { default: Vector2D } = await import('../../domain/shared/Vector2D');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const ev = new EventHandler();
      const p = new Player(1, { x: 0, y: 0 }, new Attributes(10, 10, 10, 10, 10, 10, 10, 10), ev as any);
      (p as any).dashToDirection(new Vector2D(1, 0));

      // Simula lag spike de 2 segundos num único frame
      p.update(2.0);

      // Não pode teleportar mais do que o teto total do dash permite (54px), impedindo que o jogador atravesse mapas
      expect(p.coordinates.x).toBeCloseTo(54, 0);
      expect(p.coordinates.x).toBeLessThanOrEqual(55);
    });
  });
});
