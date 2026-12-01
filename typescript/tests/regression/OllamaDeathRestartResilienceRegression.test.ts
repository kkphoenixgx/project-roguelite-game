// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { checkOllamaHealth, warmupOllamaModel } from '../../adapters/web/shared/OllamaHealthCheck';
import MainMenuGui from '../../adapters/web/GUIS/mainMenuHudModule/MainMenuGui';
import DomainFacade from '../../domain/DomainFacade';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (cmd: string) => {
    if (cmd === 'get_active_model') return 'qwen2.5:0.5b';
    return [];
  })
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(() => Promise.resolve(() => {}))
}));

vi.mock('../../adapters/web/shared/Logger', () => ({
  logger: {
    log: vi.fn()
  }
}));

describe('Regressão de Resiliência do Ollama: Reinício Pós-Morte e Timeout Rigoroso', () => {
  let eventManager: EventHandler;
  let mockLogger: any;
  let mockCollision: any;
  let domain: DomainFacade;

  beforeEach(() => {
    sessionStorage.clear();
    document.body.innerHTML = '';
    (window as any).__TAURI_INTERNALS__ = {};
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ models: [] }) });

    eventManager = new EventHandler();
    mockLogger = { log: vi.fn() };
    mockCollision = {
      checkCollisions: vi.fn(),
      getPossibleCollisions: vi.fn(),
      updateEntityPosition: vi.fn(),
      removeEntity: vi.fn(),
      clear: vi.fn()
    };

    domain = new DomainFacade(
      { player: { id: 1, level: 1, initialPos: { x: 512, y: 591 } } } as any,
      mockLogger,
      eventManager,
      mockCollision
    );
  });

  afterEach(() => {
    try {
      vi.clearAllTimers();
      vi.useRealTimers();
    } catch (_) {}
    delete (window as any).__TAURI_INTERNALS__;
    vi.restoreAllMocks();
  });

  it('deve aplicar timeout rigoroso em checkOllamaHealth e warmupOllamaModel sem travar em promessas infinitas', async () => {
    // Simula fetch que respeita o AbortSignal
    global.fetch = vi.fn().mockImplementation((_url: string, options: any) => new Promise((_resolve, reject) => {
      if (options?.signal) {
        options.signal.addEventListener('abort', () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      }
    }));

    const start = performance.now();
    const health = await checkOllamaHealth('qwen2.5:0.5b', 50);
    const duration = performance.now() - start;

    expect(health.online).toBe(false);
    expect(health.hasTargetModel).toBe(false);
    expect(duration).toBeLessThan(1000);

    const warmStart = performance.now();
    const isWarm = await warmupOllamaModel('qwen2.5:0.5b', 50);
    const warmDuration = performance.now() - warmStart;

    expect(isWarm).toBe(false);
    expect(warmDuration).toBeLessThan(1000);
  });

  it('deve liberar o loading imediatamente pós-morte/reload quando o modelo já foi aquecido na sessão (ollama_warmed_up)', async () => {
    sessionStorage.setItem('ollama_warmed_up', 'true');

    const mainMenu = new MainMenuGui(domain, vi.fn());
    const sonharBtn = (mainMenu as any).container.querySelector('#btn-sonhar') as HTMLButtonElement;
    const loadingScreen = (mainMenu as any).container.querySelector('#loading-screen-container') as HTMLElement;

    expect(mainMenu).toBeDefined();
    expect(sonharBtn).not.toBeNull();
    // Botão sonhar deve estar liberado
    expect(sonharBtn.disabled).toBe(false);
    // Loading screen deve ter opacity 0
    if (loadingScreen) {
      expect(loadingScreen.style.opacity).toBe('0');
    }
  });

  it('deve ativar fallback offline resiliente quando o daemon do Ollama estiver indisponível no startup', async () => {
    vi.useFakeTimers();

    global.fetch = vi.fn().mockRejectedValue(new Error('Connection refused'));

    const mainMenu = new MainMenuGui(domain, vi.fn());
    const sonharBtn = (mainMenu as any).container.querySelector('#btn-sonhar') as HTMLButtonElement;

    // Avança o tempo para esgotar as tentativas de polling (maxPollAttempts)
    await vi.advanceTimersByTimeAsync(4000);

    expect(mainMenu).toBeDefined();
    expect(sonharBtn.disabled).toBe(false);

    vi.useRealTimers();
  });

  it('o watchdog de segurança de 4s deve forçar a liberação do jogo caso qualquer pendência ocorra', async () => {
    vi.useFakeTimers();

    // Fetch travado sem resposta
    global.fetch = vi.fn().mockImplementation(() => new Promise(() => {}));

    const mainMenu = new MainMenuGui(domain, vi.fn());
    const sonharBtn = (mainMenu as any).container.querySelector('#btn-sonhar') as HTMLButtonElement;
    const loadingScreen = (mainMenu as any).container.querySelector('#loading-screen-container') as HTMLElement;

    // Avança 4100ms para disparar o watchdog de 4s
    await vi.advanceTimersByTimeAsync(4100);

    expect(sonharBtn.disabled).toBe(false);
    if (loadingScreen) {
      expect(loadingScreen.style.opacity).toBe('0');
    }

    vi.useRealTimers();
  });
});
