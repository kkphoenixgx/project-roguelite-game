import { describe, it, expect, vi, beforeEach } from 'vitest';
import DomainFacade from '../../domain/DomainFacade';
import Player from '../../domain/ObjectModule/Entities/Player/Player';
import Attributes from '../../domain/ObjectModule/Entities/Attributes';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';
import type { IEventManager } from '../../domain/eventDispacher/IGameEvents';

const mockEventManager: IEventManager = { on: vi.fn(), dispatch: vi.fn() };

describe('PlayerRollHighFpsRegression - Regressão de Roll Desacoplado de Framerate Excessivo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deve blindar o roll para NÃO quadruplicar de tamanho quando o framerate atinge 240Hz ou 500Hz', () => {
    // Cenário histórico: a 60 FPS, o roll percorria ~54px. A 240 FPS com o bug, percorria 216px (+300%).
    const highFramerates = [240, 360, 500, 1000];
    const nominalRollDistance = 180 * 0.30; // 54px

    for (const fps of highFramerates) {
      const dt = 1 / fps;
      const testPlayer = new Player(
        fps,
        { x: 0, y: 0 },
        new Attributes(10, 1, 10, 10, 10, 10, 10, 10),
        mockEventManager
      );

      testPlayer.facingDirection.x = 1;
      testPlayer.facingDirection.y = 0;
      testPlayer.direction.x = 0;
      testPlayer.direction.y = 0;
      testPlayer.onShiftAction();

      const startX = testPlayer.coordinates.x;
      let remaining = 0.30;

      while (remaining > 0) {
        const step = Math.min(remaining, dt);
        testPlayer.move(step);
        remaining -= step;
      }

      const totalDisplacement = testPlayer.coordinates.x - startX;

      // Garante que o roll não explodiu para 200px+
      expect(totalDisplacement, `Roll explodiu para distância excessiva a ${fps} FPS`).toBeCloseTo(nominalRollDistance, 1);
      expect(totalDisplacement).toBeLessThan(60); // Limite rígido de segurança
    }
  });

  it('deve manter determinismo físico de movimento do jogador através do DomainFacade com clamp de deltaTime', () => {
    const mockConfig: any = {
      selectedClass: 'warrior',
      player: { id: 1, initialPos: { x: 500, y: 500 }, level: 1 }
    };
    const mockLogger: any = { log: vi.fn() };
    const eventManager = new EventHandler();
    const mockCollision: any = {
      checkCollisions: (_buf: any, _len: number, _bounds: any, callback: any) => { callback(new Int32Array(0), 0); },
      loadMap: async () => {},
      getTilesForBounds: () => []
    };

    const domain = new DomainFacade(mockConfig, mockLogger, eventManager, mockCollision);
    (domain as any).objectManager.setWorldBounds({ width: 2000, height: 2000, minX: 0, minY: 0, maxX: 2000, maxY: 2000 });

    const player = domain.player;
    player.coordinates = { x: 500, y: 500 };
    player.facingDirection.x = 1;
    player.facingDirection.y = 0;
    player.direction.x = 0;
    player.direction.y = 0;

    // Dispara roll
    player.onShiftAction();
    expect(player.getState()).toBe('roll');

    // Executa a 240 FPS (dt = 0.0041666s) por 72 frames (~0.30s)
    const highFpsDt = 0.30 / 72;
    for (let frame = 0; frame < 72; frame++) {
      domain.update(highFpsDt);
    }

    const distanceMoved = player.coordinates.x - 500;
    expect(distanceMoved).toBeGreaterThan(45);
    expect(distanceMoved).toBeLessThan(60);
    expect(player.getState()).toBe('idle');
  });

  it('deve ignorar deltaTimes espúrios (<= 0, NaN) no DomainFacade sem quebrar as coordenadas do jogador', () => {
    const mockConfig: any = {
      selectedClass: 'warrior',
      player: { id: 1, initialPos: { x: 200, y: 200 }, level: 1 }
    };
    const mockLogger: any = { log: vi.fn() };
    const eventManager = new EventHandler();
    const mockCollision: any = {
      checkCollisions: (_buf: any, _len: number, _bounds: any, callback: any) => { callback(new Int32Array(0), 0); },
      loadMap: async () => {},
      getTilesForBounds: () => []
    };

    const domain = new DomainFacade(mockConfig, mockLogger, eventManager, mockCollision);
    (domain as any).objectManager.setWorldBounds({ width: 2000, height: 2000, minX: 0, minY: 0, maxX: 2000, maxY: 2000 });
    domain.player.coordinates = { x: 200, y: 200 };

    const initialPos = { ...domain.player.coordinates };

    domain.update(-0.016);
    expect(domain.player.coordinates).toEqual(initialPos);

    domain.update(NaN);
    expect(domain.player.coordinates).toEqual(initialPos);

    domain.update(0);
    expect(domain.player.coordinates).toEqual(initialPos);
  });
});
