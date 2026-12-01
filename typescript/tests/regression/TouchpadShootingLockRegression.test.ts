// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import InputGateway from '../../adapters/web/components/keyboardModule/InputGateway';
import Player from '../../domain/ObjectModule/Entities/Player/Player';
import Attributes from '../../domain/ObjectModule/Entities/Attributes';
import ActionManager from '../../domain/eventDispacher/ActionManager';
import SimpleSword from '../../domain/ObjectModule/Items/Weapons/MeleeWeapons/SimpleSword';
import FishingRod from '../../domain/ObjectModule/Items/Weapons/RangedWeapons/FishingRod';
import type { IEventManager } from '../../domain/eventDispacher/IGameEvents';
import type { IGameDomain } from '../../domain/ports/domain-contracts';

function createMockEventManager(): IEventManager {
  const listeners: Record<string, Function[]> = {};
  return {
    on: vi.fn((event: string, callback: Function) => {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(callback);
    }),
    dispatch: vi.fn((event: string, payload: any) => {
      if (listeners[event]) {
        listeners[event].forEach(cb => cb(payload));
      }
    })
  };
}

describe('Regressão: Resiliência de Disparo e Destravamento de Touchpad', () => {
  let eventManager: IEventManager;
  let player: Player;
  let actionManager: ActionManager;
  let inputGateway: InputGateway;
  let dispatchedProjectiles: any[] = [];

  beforeEach(() => {
    dispatchedProjectiles = [];
    eventManager = createMockEventManager();
    (eventManager.dispatch as any).mockImplementation((event: string, payload: any) => {
      if (event === 'playerFiredProjectile' || event === 'projectileSpawned') {
        dispatchedProjectiles.push(payload);
      }
    });

    player = new Player(
      1,
      { x: 100, y: 100 },
      new Attributes(10, 10, 10, 10, 10, 10, 10, 10),
      eventManager as any
    );

    const logger = { log: vi.fn() };
    actionManager = new ActionManager(player, logger as any, eventManager as any);

    // Cria fachada simulada do domínio conectada ao ActionManager
    const mockDomain: Partial<IGameDomain> = {
      handlePlayerInteractions: (interactions, mouseCoordinates) => {
        actionManager.checkEvent(interactions.actions, mouseCoordinates);
      }
    };

    inputGateway = new InputGateway(mockDomain as IGameDomain);
  });

  afterEach(() => {
    inputGateway.destroy();
  });

  it('deve disparar a arma quando o jogador der um tap rápido no touchpad (pointerdown e pointerup antes do tick)', () => {
    // Equipa arma de projétil (Vara de Pesca)
    const fishingRod = new FishingRod();
    player.backpack.push(fishingRod);
    player.equipItem(0);

    const initialCooldown = (player as any).attackCooldownTimer;
    expect(initialCooldown).toBe(0);

    // Simula tap no touchpad: evento de descida e subida ocorrem rapidamente entre frames
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, clientY: 100 }));
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 200, clientY: 100 }));

    // Game loop executa handleInteractions no próximo tick
    inputGateway.handleInteractions((x, y) => ({ x, y }));

    // Verifica que o ataque ocorreu de verdade (cooldown ativado)
    expect((player as any).attackCooldownTimer).toBeGreaterThan(0);
  });

  it('não deve travar o touchpad nem impedir tiros subsequentes após um gesto cancelado (pointercancel)', () => {
    const sword = new SimpleSword();
    player.backpack.push(sword);
    player.equipItem(0);

    // 1. Simula toque que é abortado por gesto do sistema (pointercancel)
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 150, clientY: 150 }));
    window.dispatchEvent(new PointerEvent('pointercancel', { button: 0 }));

    inputGateway.handleInteractions((x, y) => ({ x, y }));

    // Cooldown não deve ter ativado pois foi cancelado
    expect((player as any).attackCooldownTimer).toBe(0);

    // 2. Agora o jogador dá um novo tap limpo no touchpad
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 180, clientY: 180 }));
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 180, clientY: 180 }));

    inputGateway.handleInteractions((x, y) => ({ x, y }));

    // A arma deve ter atacado com sucesso, provando que o touchpad NÃO travou!
    expect((player as any).attackCooldownTimer).toBeGreaterThan(0);
  });

  it('deve permitir múltiplos tiros em taps sucessivos após término do cooldown sem retenção de estado', () => {
    const fishingRod = new FishingRod();
    player.backpack.push(fishingRod);
    player.equipItem(0);

    // Primeiro disparo via tap no touchpad
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, clientY: 200 }));
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 200, clientY: 200 }));
    inputGateway.handleInteractions((x, y) => ({ x, y }));

    expect((player as any).attackCooldownTimer).toBeGreaterThan(0);

    // Simula transcurso do tempo de cooldown no game loop (frames intermediários sem clique)
    player.update(0.5);
    player.update(0.5);
    expect((player as any).attackCooldownTimer).toBe(0);

    // Segundo disparo via tap no touchpad
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 220, clientY: 220 }));
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 220, clientY: 220 }));
    inputGateway.handleInteractions((x, y) => ({ x, y }));

    // O segundo tiro deve ser efetuado com sucesso sem ficar preso
    expect((player as any).attackCooldownTimer).toBeGreaterThan(0);
  });
});
