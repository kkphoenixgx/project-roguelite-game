import { describe, it, expect, beforeEach, vi } from 'vitest';
import Player from '../../domain/ObjectModule/Entities/Player/Player';
import Attributes from '../../domain/ObjectModule/Entities/Attributes';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';
import Vector2D from '../../domain/shared/Vector2D';

describe('Unit Test: Física Determinística de Roll e Gestão de Cooldown (Zero setTimeout)', () => {
  let player: Player;
  let eventManager: EventHandler;

  beforeEach(() => {
    eventManager = new EventHandler();
    const attributes = new Attributes(8, 1, 10, 10, 10, 10, 10, 10);
    player = new Player(1, { x: 0, y: 0 }, attributes, eventManager);
  });

  it('deve iniciar o roll com duração física de 0.30s e cooldown de 1.00s sem invocar setTimeout', () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    player.onRightAction();
    player.onShiftAction();

    expect(player.getState()).toBe('roll');
    expect((player as any).isDashing).toBe(true);
    expect((player as any).dashTimeRemaining).toBeCloseTo(0.30, 2);
    expect((player as any).dashCooldownRemaining).toBeCloseTo(1.00, 2);

    // Domínio puro não pode chamar setTimeout do host
    expect(setTimeoutSpy).not.toHaveBeenCalled();
    setTimeoutSpy.mockRestore();
  });

  it('deve atualizar o roll exclusivamente via deltaTime em move() e retornar a idle após 0.30s', () => {
    player.onRightAction();
    player.onShiftAction();

    // 0.15s (metade do roll)
    player.move(0.15);
    expect(player.getState()).toBe('roll');
    expect((player as any).isDashing).toBe(true);
    expect((player as any).dashTimeRemaining).toBeCloseTo(0.15, 2);

    // Mais 0.16s (total 0.31s > 0.30s)
    player.move(0.16);
    expect((player as any).dashTimeRemaining).toBe(0);
    expect(player.rotation).toBe(0);

    // Ainda em cooldown (passou 0.31s, faltam ~0.69s)
    expect((player as any).isDashing).toBe(true);
  });

  it('deve liberar o cooldown (isDashing = false) exatamente após 1.00s acumulado de deltaTime', () => {
    player.onRightAction();
    player.onShiftAction();

    // Passa 0.90s em fatias de frame
    for (let i = 0; i < 9; i++) {
      player.move(0.10);
    }
    expect((player as any).isDashing).toBe(true);
    expect((player as any).dashCooldownRemaining).toBeCloseTo(0.10, 2);

    // Passa os últimos 0.10s (total 1.00s)
    player.move(0.10);
    expect((player as any).dashCooldownRemaining).toBe(0);
    expect((player as any).isDashing).toBe(false);

    // Novo dash deve ser aceito imediatamente
    player.onShiftAction();
    expect((player as any).isDashing).toBe(true);
  });

  it('resetDashCooldown deve limpar imediatamente isDashing, dashTimeRemaining e dashCooldownRemaining', () => {
    player.onRightAction();
    player.onShiftAction();
    expect((player as any).isDashing).toBe(true);

    player.resetDashCooldown();
    expect((player as any).isDashing).toBe(false);
    expect((player as any).dashTimeRemaining).toBe(0);
    expect((player as any).dashCooldownRemaining).toBe(0);
  });
});
