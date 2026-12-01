// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

// Mocks do ecossistema Tauri Desktop para testes Blackbox E2E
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

describe('Blackbox E2E - Validação de Robustez do Executável Desktop (.exe)', () => {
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
  /* PROBLEMA 1: SUPRESSÃO DE TERMINAL/CONSOLE NOS SIDECARS NO WINDOWS (.EXE)   */
  /* -------------------------------------------------------------------------- */
  describe('Problema 1: Supressão de Janelas de Terminal/Console no Spawn dos Sidecars', () => {
    it('[Blackbox E2E] Binários de sidecars para Windows devem possuir subsistema GUI para impedir abertura de janelas pretas de cmd', () => {
      // Carrega o patcher canônico de PE subsystem
      const { patchPeSubsystem, IMAGE_SUBSYSTEM_WINDOWS_GUI, IMAGE_SUBSYSTEM_WINDOWS_CUI } = require('../../../scripts/patch-pe-subsystem.cjs');

      // Cria um cabeçalho PE de teste simulando binário de sidecar compilado como Console
      const testPePath = path.resolve(rootDir, 'node_modules/.tmp_test_sidecar.exe');
      fs.mkdirSync(path.dirname(testPePath), { recursive: true });

      const peBuffer = Buffer.alloc(512);
      // Assinatura DOS (MZ)
      peBuffer.write('MZ', 0);
      // Offset PE em 0x3C
      peBuffer.writeUInt32LE(0x80, 0x3C);
      // Assinatura PE em 0x80
      peBuffer.write('PE\0\0', 0x80);
      // Optional Header magic PE32+ (0x20B) em 0x80 + 24 = 0x98
      peBuffer.writeUInt16LE(0x20B, 0x98);
      // Subsystem offset em 0x98 + 68 = 0xDC -> Inicialmente Console (3)
      peBuffer.writeUInt16LE(IMAGE_SUBSYSTEM_WINDOWS_CUI, 0xDC);

      fs.writeFileSync(testPePath, peBuffer);

      // Executa o patcher no executável
      const patched = patchPeSubsystem(testPePath, IMAGE_SUBSYSTEM_WINDOWS_GUI);
      expect(patched).toBe(true);

      // Lê o binário e valida que o subsistema foi convertido para GUI (2)
      const modifiedBuf = fs.readFileSync(testPePath);
      const resultingSubsystem = modifiedBuf.readUInt16LE(0xDC);
      expect(resultingSubsystem).toBe(IMAGE_SUBSYSTEM_WINDOWS_GUI);

      // Limpeza
      fs.unlinkSync(testPePath);
    });

    it('[Blackbox E2E] O workflow de build do release deve aplicar patch nos executáveis de sidecar antes do empacotamento', () => {
      const buildWorkflowPath = path.resolve(rootDir, '.github/workflows/build-release.yml');
      expect(fs.existsSync(buildWorkflowPath)).toBe(true);

      const content = fs.readFileSync(buildWorkflowPath, 'utf-8');
      // Verifica a etapa de patching dos binários .exe no pipeline
      expect(content).toContain('patch-pe-subsystem.cjs');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* PROBLEMA 2: MORTE/REINÍCIO COM OLLAMA OFFLINE (ZERO CARREGAMENTO INFINITO) */
  /* -------------------------------------------------------------------------- */
  describe('Problema 2: Resiliência de Carregamento Pós-Morte sem Travar em Loading Infinito', () => {
    it('[Blackbox E2E] Se o jogador morrer e reiniciar, a tela de loading deve liberar imediatamente quando a sessão já está pré-aquecida', async () => {
      // Simula sessão onde o modelo já foi previamente aquecido
      sessionStorage.setItem('ollama_warmed_up', 'true');

      const { default: MainMenuGui } = await import('../../adapters/web/GUIS/mainMenuHudModule/MainMenuGui');
      const mockDomain: any = { loadWorld: vi.fn().mockResolvedValue(undefined) };

      const mainMenu = new MainMenuGui(mockDomain, vi.fn());
      const sonharBtn = (mainMenu as any).container.querySelector('#btn-sonhar') as HTMLButtonElement;
      const loadingScreen = (mainMenu as any).container.querySelector('#loading-screen-container') as HTMLElement;

      expect(mainMenu).toBeDefined();
      expect(sonharBtn).not.toBeNull();
      // O botão sonhar não deve estar desabilitado
      expect(sonharBtn.disabled).toBe(false);
      // A tela de loading deve estar com opacidade zero
      if (loadingScreen) {
        expect(loadingScreen.style.opacity).toBe('0');
      }
    });

    it('[Blackbox E2E] Watchdog de segurança estrito deve destravar o jogo em no máximo 4s mesmo se o Ollama congelar', async () => {
      vi.useFakeTimers();

      // Simula requisições de rede que nunca respondem (black hole / travamento)
      global.fetch = vi.fn().mockImplementation(() => new Promise(() => {}));

      const { default: MainMenuGui } = await import('../../adapters/web/GUIS/mainMenuHudModule/MainMenuGui');
      const mockDomain: any = { loadWorld: vi.fn().mockResolvedValue(undefined) };

      const mainMenu = new MainMenuGui(mockDomain, vi.fn());
      const sonharBtn = (mainMenu as any).container.querySelector('#btn-sonhar') as HTMLButtonElement;
      const loadingScreen = (mainMenu as any).container.querySelector('#loading-screen-container') as HTMLElement;

      // Avança o relógio além dos 4000ms do watchdog
      await vi.advanceTimersByTimeAsync(4050);

      expect(sonharBtn.disabled).toBe(false);
      if (loadingScreen) {
        expect(loadingScreen.style.opacity).toBe('0');
      }
    });
  });

  /* -------------------------------------------------------------------------- */
  /* PROBLEMA 3: GRACEFUL SHUTDOWN RÁPIDO E LIMPEZA DE PROCESSOS FILHOS         */
  /* -------------------------------------------------------------------------- */
  describe('Problema 3: Fechamento Gracioso e Rápido da Aplicação (.exe)', () => {
    it('[Blackbox E2E] Ao solicitar saída, deve acionar exit_game via IPC nativo sem travar a interface', async () => {
      let exitGameCalled = false;
      const { invoke } = await import('@tauri-apps/api/core');
      vi.mocked(invoke).mockImplementation(async (cmd: string) => {
        if (cmd === 'exit_game') {
          exitGameCalled = true;
          return undefined;
        }
      });

      const { ConfirmationModal } = await import('../../adapters/web/GUIS/confirmationModalModule/ConfirmationModalGui');
      const confirmSpy = vi.spyOn(ConfirmationModal, 'confirm').mockResolvedValue(true);

      const { default: WindowHudGui } = await import('../../adapters/web/GUIS/windowHudModule/WindowHudGui');
      new WindowHudGui();

      const closeBtn = document.getElementById('titlebar-close');
      expect(closeBtn).not.toBeNull();
      closeBtn!.click();

      // Aguarda o dispatch assíncrono do modal e IPC
      await new Promise(r => setTimeout(r, 50));

      expect(exitGameCalled).toBe(true);
      confirmSpy.mockRestore();
    });

    it('[Blackbox E2E] Backend Rust deve implementar cleanup de processos zumbis sem bloquear a thread principal', () => {
      const libPath = path.resolve(rootDir, 'src-tauri/src/lib.rs');
      const content = fs.readFileSync(libPath, 'utf-8');

      // Verifica que exit_game existe e possui fallback com thread desacoplada
      expect(content).toContain('fn exit_game(');
      expect(content).toContain('cleanup_zombie_processes();');
      expect(content).toContain('std::thread::spawn(');
      expect(content).toContain('std::process::exit(0);');
    });
  });

  /* -------------------------------------------------------------------------- */
  /* PROBLEMA 4: TOUCHPAD SEM TRAVAMENTO DE TIRO (POINTER / TOUCH RESILIENCE)   */
  /* -------------------------------------------------------------------------- */
  describe('Problema 4: Disparo Resiliente no Touchpad sem Perda de Cliques', () => {
    it('[Blackbox E2E] Taps rápidos no touchpad (pointerdown + pointerup antes do tick) devem disparar o tiro com sucesso', async () => {
      const { default: InputGateway } = await import('../../adapters/web/components/keyboardModule/InputGateway');
      const { default: Player } = await import('../../domain/ObjectModule/Entities/Player/Player');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { default: ActionManager } = await import('../../domain/eventDispacher/ActionManager');
      const { default: Gun } = await import('../../domain/ObjectModule/Items/Weapons/RangedWeapons/Gun');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const eventManager = new EventHandler();
      let spawnedProjectile: any = null;
      eventManager.on('spawn', (payload: any) => {
        spawnedProjectile = payload;
      });

      const player = new Player(1, { x: 100, y: 100 }, new Attributes(10, 10, 10, 10, 10, 10, 10, 10), eventManager as any);
      const actionManager = new ActionManager(player, { log: vi.fn() } as any, eventManager as any);

      // Equipa arma de fogo (Pistola)
      const weapon = new Gun();
      player.backpack.push(weapon);
      player.equipItem(0);

      const mockDomain: any = {
        handlePlayerInteractions: (interactions: any, mouseCoords: any) => {
          actionManager.checkEvent(interactions.actions, mouseCoords);
        }
      };

      const inputGateway = new InputGateway(mockDomain);

      // Simula tap no touchpad: pointerdown seguido imediatamente de pointerup antes do tick
      window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 300, clientY: 200 }));
      window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 300, clientY: 200 }));

      // Executa o tick do loop de jogo
      inputGateway.handleInteractions((x, y) => ({ x, y }));

      // Verifica que o projétil foi disparado e o cooldown de ataque foi acionado
      expect(spawnedProjectile).not.toBeNull();
      expect(spawnedProjectile.type).toBe('simpleBullet');
      expect((player as any).attackCooldownTimer).toBeGreaterThan(0);

      inputGateway.destroy();
    });

    it('[Blackbox E2E] Gestos abortados (pointercancel) não devem travar o touchpad para disparos seguintes', async () => {
      const { default: InputGateway } = await import('../../adapters/web/components/keyboardModule/InputGateway');
      const { default: Player } = await import('../../domain/ObjectModule/Entities/Player/Player');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { default: ActionManager } = await import('../../domain/eventDispacher/ActionManager');
      const { default: Gun } = await import('../../domain/ObjectModule/Items/Weapons/RangedWeapons/Gun');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const eventManager = new EventHandler();
      let spawnedProjectile: any = null;
      eventManager.on('spawn', (payload: any) => {
        spawnedProjectile = payload;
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

      // 1. Simula gesto de touchpad cancelado (ex: scroll acidental ou palm rejection)
      window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
      window.dispatchEvent(new PointerEvent('pointercancel', { button: 0 }));

      inputGateway.handleInteractions((x, y) => ({ x, y }));
      expect((player as any).attackCooldownTimer).toBe(0);
      expect(spawnedProjectile).toBeNull();

      // 2. Agora o usuário dá um tap válido
      window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 120, clientY: 120 }));
      window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 120, clientY: 120 }));

      inputGateway.handleInteractions((x, y) => ({ x, y }));

      // O tiro deve funcionar perfeitamente, provando que o touchpad não ficou travado
      expect(spawnedProjectile).not.toBeNull();
      expect(spawnedProjectile.type).toBe('simpleBullet');
      expect((player as any).attackCooldownTimer).toBeGreaterThan(0);

      inputGateway.destroy();
    });
  });

  /* -------------------------------------------------------------------------- */
  /* PROBLEMA 5: RESILIÊNCIA COGNITIVA DE NPCS (CIRCUIT BREAKER & FALLBACK)     */
  /* -------------------------------------------------------------------------- */
  describe('Problema 5: Circuit Breaker e Fallback Cognitivo de NPCs quando IA Falha', () => {
    it('[Blackbox E2E] Diálogo com NPC não deve congelar se o backend Ollama/Panteão emitir erro ou falha de IPC', async () => {
      const { default: Molor } = await import('../../domain/ObjectModule/Entities/NPCs/Molor');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const eventManager = new EventHandler();
      const stats = new Attributes(10, 50, 10, 10, 10, 20, 20, 20);
      const molorNpc = new Molor(99, { x: 300, y: 300 }, stats, eventManager as any);

      // Simula falha na chamada IPC com o Panteão
      vi.spyOn(molorNpc as any, 'notificarBDI').mockResolvedValue(false);

      let dialogueReceived: any = null;
      eventManager.on('npcDialog', (payload: any) => {
        dialogueReceived = payload;
      });

      // Jogador fala com o NPC
      molorNpc.receiveMessage('Olá mestre, tudo bem?');
      await Promise.resolve(); // Drena microtask da promise

      // O NPC deve ter respondido com fallback cognitivo, sem travar o jogo
      expect(dialogueReceived).not.toBeNull();
      expect(dialogueReceived.npcId).toBe(molorNpc.id);
      expect(dialogueReceived.message.length).toBeGreaterThan(5);
      expect(molorNpc.circuitBreaker.failureCount).toBe(1);

      molorNpc.clearPendingDialogueTimeout();
    });

    it('[Blackbox E2E] Se a resposta da IA demorar além do timeout do circuit breaker, deve acionar fallback automático', async () => {
      vi.useFakeTimers();

      const { default: Molor } = await import('../../domain/ObjectModule/Entities/NPCs/Molor');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const eventManager = new EventHandler();
      const stats = new Attributes(10, 50, 10, 10, 10, 20, 20, 20);
      const molorNpc = new Molor(99, { x: 300, y: 300 }, stats, eventManager as any);

      vi.spyOn(molorNpc as any, 'notificarBDI').mockResolvedValue(true);

      let dialogueReceived: any = null;
      eventManager.on('npcDialog', (payload: any) => {
        dialogueReceived = payload;
      });

      molorNpc.receiveMessage('Qual é a missão de hoje?');
      expect(dialogueReceived).toBeNull(); // Aguardando IA

      // Avança além do timeout do circuit breaker (4000ms)
      vi.advanceTimersByTime(4050);

      // Deve ter disparado a resposta de fallback sem congelar a conversa
      expect(dialogueReceived).not.toBeNull();
      expect(dialogueReceived.message).toBeTruthy();
      expect(molorNpc.circuitBreaker.failureCount).toBe(1);

      molorNpc.clearPendingDialogueTimeout();
    });
  });

  /* -------------------------------------------------------------------------- */
  /* PROBLEMA 6: DESACOPLAMENTO DE ROLL EM FRAMERATES EXCESSIVOS (240HZ/500FPS) */
  /* -------------------------------------------------------------------------- */
  describe('Problema 6: Desacoplamento da Física de Roll em Monitores de Alta Taxa (240Hz/500FPS)', () => {
    it('[Blackbox E2E] O deslocamento do roll deve ser idêntico e limitado a ~54px (< 60px) em 60Hz, 240Hz e 500Hz', async () => {
      const { default: Player } = await import('../../domain/ObjectModule/Entities/Player/Player');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const framerates = [60, 144, 240, 500];
      const nominalDistance = 180 * 0.30; // 54px

      for (const fps of framerates) {
        const eventManager = new EventHandler();
        const testPlayer = new Player(
          fps,
          { x: 0, y: 0 },
          new Attributes(100, 100, 10, 10, 10, 10, 10, 0),
          eventManager as any
        );

        testPlayer.facingDirection.x = 1;
        testPlayer.facingDirection.y = 0;
        testPlayer.direction.x = 0;
        testPlayer.direction.y = 0;

        // Dispara o roll
        testPlayer.onShiftAction();
        expect(testPlayer.getState()).toBe('roll');

        const dt = 1 / fps;
        let remaining = 0.30; // 300ms de duração física

        while (remaining > 0) {
          const step = Math.min(remaining, dt);
          testPlayer.move(step);
          remaining -= step;
        }

        const totalDisplacement = testPlayer.coordinates.x;

        // Valida que o roll não explodiu para 200px+ em altas taxas de quadros
        expect(totalDisplacement, `Roll variou indevidamente a ${fps} FPS`).toBeCloseTo(nominalDistance, 1);
        expect(totalDisplacement).toBeLessThan(60);
      }
    });

    it('[Blackbox E2E] DeltaTimes inválidos (<= 0 ou NaN) devem ser sanitizados sem teleportar o jogador', async () => {
      const { default: Player } = await import('../../domain/ObjectModule/Entities/Player/Player');
      const { default: Attributes } = await import('../../domain/ObjectModule/Entities/Attributes');
      const { EventHandler } = await import('../../domain/eventDispacher/eventDispacher');

      const eventManager = new EventHandler();
      const player = new Player(1, { x: 250, y: 250 }, new Attributes(10, 10, 10, 10, 10, 10, 10, 10), eventManager as any);

      const initialPos = { ...player.coordinates };

      player.move(-0.016);
      expect(player.coordinates).toEqual(initialPos);

      player.move(NaN);
      expect(player.coordinates).toEqual(initialPos);

      player.move(0);
      expect(player.coordinates).toEqual(initialPos);
    });
  });
});
