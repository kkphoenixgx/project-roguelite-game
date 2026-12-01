import { describe, it, expect, vi, beforeEach } from 'vitest';
import Player from '../../../../../domain/ObjectModule/Entities/Player/Player';
import Attributes from '../../../../../domain/ObjectModule/Entities/Attributes';
import type { IEventManager } from '../../../../../domain/eventDispacher/IGameEvents';
import Vector2D from '../../../../../domain/shared/Vector2D';

const mockEventManager: IEventManager = { on: vi.fn(), dispatch: vi.fn() };

describe('PlayerRollPhysics - Física de Movimento e Desacoplamento de Framerate', () => {
  let player: Player;

  beforeEach(() => {
    vi.clearAllMocks();
    const attributes = new Attributes(100, 100, 10, 10, 10, 10, 10, 0);
    player = new Player(1, { x: 0, y: 0 }, attributes, mockEventManager);
  });

  it('deve percorrer rigorosamente a mesma distância no roll parado a 30 FPS, 60 FPS, 144 FPS, 240 FPS e 1000 FPS', () => {
    const fpsList = [30, 60, 120, 144, 240, 500, 1000];
    const totalDuration = 0.30; // 300ms de duração física do dash
    const expectedDistance = 180 * 0.30; // 54 pixels nominais desacoplados de framerate

    for (const fps of fpsList) {
      const dt = 1 / fps;
      const testPlayer = new Player(
        fps,
        { x: 100, y: 100 },
        new Attributes(100, 100, 10, 10, 10, 10, 10, 0),
        mockEventManager
      );

      // Dash a partir do repouso apontando para a direita (sem segurar tecla WASD)
      testPlayer.facingDirection.x = 1;
      testPlayer.facingDirection.y = 0;
      testPlayer.direction.x = 0;
      testPlayer.direction.y = 0;
      testPlayer.onShiftAction();

      const startX = testPlayer.coordinates.x;
      let elapsed = 0;

      // Avança a simulação até esgotar o tempo do dash
      while (elapsed < totalDuration + dt / 2) {
        testPlayer.move(dt);
        elapsed += dt;
      }

      const totalDisplacement = testPlayer.coordinates.x - startX;
      expect(totalDisplacement, `Discrepância de distância a ${fps} FPS`).toBeCloseTo(expectedDistance, 1);
      expect((testPlayer as any).dashTimeRemaining).toBe(0);
      expect(testPlayer.getState()).toBe('idle');
    }
  });

  it('deve percorrer distância perfeitamente idêntica em todas as taxas de FPS mesmo combinando roll com tecla WASD', () => {
    const fpsList = [30, 60, 120, 144, 240, 500, 1000];
    const totalDuration = 0.30;
    let referenceDistance: number | null = null;

    for (const fps of fpsList) {
      const dt = 1 / fps;
      const testPlayer = new Player(
        fps,
        { x: 0, y: 0 },
        new Attributes(100, 100, 10, 10, 10, 10, 10, 0),
        mockEventManager
      );

      // Segurando 'D' (WASD para a direita) e apertando Shift
      testPlayer.direction = new Vector2D(1, 0);
      testPlayer.onShiftAction();

      let remaining = totalDuration;
      while (remaining > 0) {
        const step = Math.min(remaining, dt);
        testPlayer.move(step);
        remaining -= step;
      }

      if (referenceDistance === null) {
        referenceDistance = testPlayer.coordinates.x;
      } else {
        expect(testPlayer.coordinates.x, `Inconsistência entre framerates a ${fps} FPS`).toBeCloseTo(referenceDistance, 1);
      }
    }
  });

  it('deve aplicar clamp estrito de deltaTime contra NaN, valores negativos e infinitos', () => {
    player.coordinates = { x: 50, y: 50 };
    player.facingDirection = new Vector2D(1, 0);
    player.onShiftAction();

    // Passa deltaTimes inválidos
    player.move(-0.016);
    expect(player.coordinates.x).toBe(50); // Não deve retroceder nem quebrar

    player.move(NaN);
    expect(Number.isFinite(player.coordinates.x)).toBe(true);
    expect(player.coordinates.x).toBe(50);

    player.move(Infinity);
    expect(Number.isFinite(player.coordinates.x)).toBe(true);

    // Agora passa um frame válido de 60 FPS (16.6ms)
    player.move(0.016);
    expect(player.coordinates.x).toBeGreaterThan(50);
  });

  it('deve manter o deslocamento do dash estritamente constante mesmo com oscilação caótica de framerate', () => {
    player.coordinates = { x: 0, y: 0 };
    player.facingDirection = new Vector2D(1, 0);
    player.direction = new Vector2D(0, 0);
    player.onShiftAction();

    const chaoticFrames = [
      0.001, 0.033, 0.004, 0.008, 0.016, 0.002, 0.020, 0.005,
      0.012, 0.003, 0.025, 0.009, 0.016, 0.001, 0.040, 0.010,
      0.050, 0.050 // Tempo total > 0.30s
    ];

    for (const dt of chaoticFrames) {
      player.move(dt);
    }

    const expectedDistance = 180 * 0.30; // 54px
    expect(player.coordinates.x).toBeCloseTo(expectedDistance, 1);
    expect(player.coordinates.y).toBe(0);
    expect(player.getState()).toBe('idle');
  });

  it('deve restaurar rotação para 0 e recompor estado para idle ao concluir os 300ms', () => {
    player.facingDirection = new Vector2D(0, 1); // Dash para baixo
    player.direction = new Vector2D(0, 0);
    player.onShiftAction();

    expect(player.rotation).toBeCloseTo(Math.PI / 2, 4);
    expect(player.getState()).toBe('roll');

    // Executa em 3 passos de 100ms
    player.move(0.10);
    expect(player.getState()).toBe('roll');
    player.move(0.10);
    expect(player.getState()).toBe('roll');
    player.move(0.10);

    expect((player as any).dashTimeRemaining).toBe(0);
    expect(player.rotation).toBe(0);
    expect(player.getState()).toBe('idle');
  });
});
