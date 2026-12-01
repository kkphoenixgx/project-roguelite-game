// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import InputGateway from '../../../../adapters/web/components/keyboardModule/InputGateway';
import { InputManager } from '../../../../adapters/web/components/keyboardModule/InputManager';

describe('Touchpad and Pointer Events Resilience (InputManager & InputGateway)', () => {
  let mockDomain: any;
  let inputGateway: InputGateway;

  beforeEach(() => {
    mockDomain = {
      handlePlayerInteractions: vi.fn()
    };
    inputGateway = new InputGateway(mockDomain);
  });

  afterEach(() => {
    inputGateway.destroy();
  });

  it('deve registrar e despachar leftClick mesmo para taps ultrarrápidos no touchpad (pointerdown e pointerup antes do tick)', () => {
    // Simula um tap ultrarrápido de touchpad: down seguido imediatamente de up no mesmo frame
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 250, clientY: 180 }));
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientX: 250, clientY: 180 }));

    // No momento em que o game loop rodar, o botão físico já subiu, mas o clique DEVE ser despachado
    inputGateway.handleInteractions((x, y) => ({ x, y }));

    expect(mockDomain.handlePlayerInteractions).toHaveBeenCalledTimes(1);
    const callArgs = mockDomain.handlePlayerInteractions.mock.calls[0];
    expect(callArgs[0].actions).toContain('leftClick');
    expect(callArgs[1]).toEqual({ x: 250, y: 180 });

    // No tick subsequente, a ação consumida já não deve se repetir caso o jogador não clique novamente
    mockDomain.handlePlayerInteractions.mockClear();
    inputGateway.handleInteractions((x, y) => ({ x, y }));
    expect(mockDomain.handlePlayerInteractions).not.toHaveBeenCalled();
  });

  it('deve registrar e despachar rightClick (dash) para taps rápidos de dois dedos no touchpad', () => {
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 2, clientX: 300, clientY: 400 }));
    window.dispatchEvent(new PointerEvent('pointerup', { button: 2, clientX: 300, clientY: 400 }));

    inputGateway.handleInteractions((x, y) => ({ x, y }));

    expect(mockDomain.handlePlayerInteractions).toHaveBeenCalledTimes(1);
    const callArgs = mockDomain.handlePlayerInteractions.mock.calls[0];
    expect(callArgs[0].actions).toContain('rightClick');
    expect(callArgs[1]).toEqual({ x: 300, y: 400 });
  });

  it('deve liberar o estado e não travar o clique quando ocorrer pointercancel no touchpad', () => {
    // Inicia um clique no touchpad
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    expect(inputGateway.inputManager.isActionActive('mouse_left')).toBe(true);

    // Ocorre um gesto de rolagem/palma da mão que cancela o ponteiro (sem emitir pointerup)
    window.dispatchEvent(new PointerEvent('pointercancel', { button: 0 }));

    // O botão deve ser desmarcado imediatamente para que o touchpad não fique preso
    expect(inputGateway.inputManager.isActionActive('mouse_left')).toBe(false);

    // Próximo frame não deve ter leftClick preso
    inputGateway.handleInteractions((x, y) => ({ x, y }));
    expect(mockDomain.handlePlayerInteractions).not.toHaveBeenCalled();
  });

  it('deve suportar touchstart e touchend sem prender o botão do mouse', () => {
    const fakeTouch = { clientX: 150, clientY: 220 } as Touch;

    // Dispara touchstart
    const touchStartEvent = new Event('touchstart') as any;
    touchStartEvent.touches = [fakeTouch];
    window.dispatchEvent(touchStartEvent);

    expect(inputGateway.inputManager.isActionActive('mouse_left')).toBe(true);
    expect(inputGateway.inputManager.mouseLastCoordinates).toEqual({ x: 150, y: 220 });

    // Dispara touchend
    const touchEndEvent = new Event('touchend') as any;
    touchEndEvent.touches = [];
    window.dispatchEvent(touchEndEvent);

    expect(inputGateway.inputManager.isActionActive('mouse_left')).toBe(false);
  });

  it('deve limpar botões presos ao perder a visibilidade da janela (visibilitychange document.hidden)', () => {
    window.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 100, clientY: 100 }));
    expect(inputGateway.inputManager.isActionActive('mouse_left')).toBe(true);

    // Simula aba/janela ficando oculta
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));

    expect(inputGateway.inputManager.isActionActive('mouse_left')).toBe(false);

    // Restaura document.hidden
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  });

  it('deve desvincular todos os listeners ao chamar destroy() sem lançar erros', () => {
    const customManager = new InputManager();
    expect(() => customManager.destroy()).not.toThrow();
  });
});
