import { describe, it, expect, vi, beforeEach } from 'vitest';
import CognitiveNPC from '../../domain/ObjectModule/Entities/NPCs/CognitiveNPC';
import Attributes from '../../domain/ObjectModule/Entities/Attributes';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';

class TestableCognitiveNPC extends CognitiveNPC {
  public npcName = 'Mestre Elion';
  public agentName = 'elion';
}

describe('Unit: CognitiveNPC Deterministic Dialogue Timeout & BDI Sync (Zero setTimeout)', () => {
  let eventManager: EventHandler;
  let npc: TestableCognitiveNPC;

  beforeEach(() => {
    eventManager = new EventHandler();
    const attrs = new Attributes(8, 1, 10, 10, 10, 10, 10, 10);
    npc = new TestableCognitiveNPC(
      301,
      { x: 200, y: 200 },
      { width: 32, height: 32 },
      'molor',
      attrs,
      eventManager
    );
  });

  it('1. Deve governar o timeout de resposta de diálogo exclusivamente pelo update(deltaTime)', () => {
    vi.spyOn(npc as any, 'notificarBDI').mockResolvedValue(true);
    const dialogs: string[] = [];
    eventManager.on('npcDialog', (payload) => {
      dialogs.push(payload.message);
    });

    npc.receiveMessage('Qual é o segredo do Eclipse?');
    expect(dialogs).toHaveLength(0);

    // Simula 3.9 segundos de jogo (ainda dentro do limite de 4.0s)
    for (let i = 0; i < 39; i++) {
      npc.update(0.1);
    }
    expect(dialogs).toHaveLength(0);
    expect(npc.circuitBreaker.failureCount).toBe(0);

    // Avança mais 0.1s (atingindo 4.0s exatos)
    npc.update(0.1);
    expect(dialogs).toHaveLength(1);
    expect(npc.circuitBreaker.failureCount).toBe(1);
    expect(npc.circuitBreaker.lastFailureReason).toBe('IA_RESPONSE_TIMEOUT');
  });

  it('2. Deve cancelar a contagem regressiva de timeout quando bdiAction dialog final chega antes de expirar', () => {
    vi.spyOn(npc as any, 'notificarBDI').mockResolvedValue(true);
    const dialogs: string[] = [];
    eventManager.on('npcDialog', (payload) => {
      dialogs.push(payload.message);
    });

    npc.receiveMessage('Olá Mestre');
    npc.update(1.5); // 1.5s decorridos

    eventManager.dispatch('bdiAction', {
      agent: 'elion',
      action: 'dialog',
      content: 'Saudações, viajante.'
    });

    expect(dialogs).toEqual(['Saudações, viajante.']);

    // Avança mais 10 segundos no loop de jogo: não deve disparar fallback tardio
    npc.update(10.0);
    expect(dialogs).toHaveLength(1);
    expect(npc.circuitBreaker.failureCount).toBe(0);
  });

  it('3. Deve sincronizar o estado inicial com o BDI após 0.1s de deltaTime sem usar setTimeout no construtor', () => {
    const syncSpy = vi.spyOn(npc as any, 'initializeBdiSync').mockResolvedValue(undefined);

    npc.update(0.05);
    expect(syncSpy).not.toHaveBeenCalled();

    npc.update(0.05);
    expect(syncSpy).toHaveBeenCalledOnce();

    // Ticks subsequentes não devem reinicializar
    npc.update(1.0);
    expect(syncSpy).toHaveBeenCalledOnce();
  });
});
