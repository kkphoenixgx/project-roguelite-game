/**
 * @file CognitiveNpcCircuitBreakerRegression.test.ts
 * @vitest-environment jsdom
 * 
 * Teste de Regressão: Circuit Breaker e Fallback Cognitivo de NPCs
 * Blindagem arquitetural contra travamento de diálogos e gameplay quando o backend
 * de IA generativa (Ollama) ou a engine BDI (Panteão) estiverem offline, com timeout ou em crash.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CognitiveNPC from '../../domain/ObjectModule/Entities/NPCs/CognitiveNPC';
import Attributes from '../../domain/ObjectModule/Entities/Attributes';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';
import Molor from '../../domain/ObjectModule/Entities/NPCs/Molor';

describe('Regressão: Circuit Breaker e Fallback Cognitivo de NPCs (Backend IA Offline / Degradação)', () => {
  let eventManager: EventHandler;
  let molorNpc: Molor;

  beforeEach(() => {
    eventManager = new EventHandler();
    const stats = new Attributes(10, 50, 10, 10, 10, 20, 20, 20);
    molorNpc = new Molor(99, { x: 300, y: 300 }, stats, eventManager as any);
  });

  afterEach(() => {
    molorNpc.clearPendingDialogueTimeout();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('1. Cenário Offline: Falha de conexão/IPC com Panteão aciona fallback cognitivo sem travar o diálogo', async () => {
    vi.spyOn(molorNpc as any, 'notificarBDI').mockResolvedValue(false);

    let receivedDialog: any = null;
    eventManager.on('npcDialog', (payload: any) => {
      receivedDialog = payload;
    });

    molorNpc.receiveMessage('[Aproximou-se para conversar]');
    await Promise.resolve(); // Drena microtask da Promise rejeitada/falha

    expect(receivedDialog).not.toBeNull();
    expect(receivedDialog.npcId).toBe(molorNpc.id);
    expect(receivedDialog.npcName).toBe('Diretor Molor');
    expect(receivedDialog.message).toMatch(/Academia|éter|vento|vigília/i);
    expect(molorNpc.circuitBreaker.failureCount).toBe(1);
  });

  it('2. Cenário Timeout: Se a LLM travar e não responder dentro da janela limite, dispara fallback automático', () => {
    vi.spyOn(molorNpc as any, 'notificarBDI').mockResolvedValue(true);

    let receivedDialog: any = null;
    eventManager.on('npcDialog', (payload: any) => {
      receivedDialog = payload;
    });

    molorNpc.receiveMessage('Pode me ensinar um feitiço de fogo?');
    expect(receivedDialog).toBeNull(); // Ainda aguardando a IA

    // Avança o tempo além do timeout do circuit breaker (4000ms) via tick determinístico
    molorNpc.update(4.05);

    expect(receivedDialog).not.toBeNull();
    expect(receivedDialog.npcId).toBe(molorNpc.id);
    expect(receivedDialog.message).toMatch(/disciplina|feitiço|mana|éter|estudo/i);
    expect(molorNpc.circuitBreaker.failureCount).toBe(1);
    expect(molorNpc.circuitBreaker.lastFailureReason).toBe('IA_RESPONSE_TIMEOUT');
  });

  it('3. Cenário Circuit Breaker Aberto: Falhas repetidas abrem o circuito e respondem imediatamente via fallback determinístico', () => {
    const notifySpy = vi.spyOn(molorNpc as any, 'notificarBDI').mockResolvedValue(true);

    // Provoca 2 timeouts seguidos para atingir o failureThreshold
    molorNpc.receiveMessage('Mensagem 1');
    molorNpc.update(4.05);

    molorNpc.receiveMessage('Mensagem 2');
    molorNpc.update(4.05);

    expect(molorNpc.circuitBreaker.state).toBe('OPEN');
    expect(molorNpc.circuitBreaker.canAttemptExecution()).toBe(false);

    // Terceira mensagem do jogador: não deve nem tentar chamar notificarBDI
    notifySpy.mockClear();
    let thirdDialogMessage = '';
    eventManager.on('npcDialog', (payload: any) => {
      thirdDialogMessage = payload.message;
    });

    molorNpc.receiveMessage('Mensagem 3');

    expect(notifySpy).not.toHaveBeenCalled();
    expect(thirdDialogMessage).toBeTruthy();
    expect(thirdDialogMessage.length).toBeGreaterThan(10);
  });

  it('4. Cenário Crash Repentino: Recebimento de panteaoError desengasga diálogo pendente instantaneamente', () => {
    vi.spyOn(molorNpc as any, 'notificarBDI').mockResolvedValue(true);

    let receivedDialog: any = null;
    eventManager.on('npcDialog', (payload: any) => {
      receivedDialog = payload;
    });

    molorNpc.receiveMessage('Socorro, estamos sendo atacados!');
    expect(receivedDialog).toBeNull(); // Aguardando IA

    // Backend do Panteão ou Ollama cai abruptamente emitindo panteaoError
    eventManager.dispatch('panteaoError', {
      message: 'Motor da Ollama abortou (Code: Some(1))'
    });

    // O NPC deve ter respondido via fallback imediatamente desengasgando a UI
    expect(receivedDialog).not.toBeNull();
    expect(receivedDialog.message).toMatch(/sombras|postura|barreiras|bravura|aberrações/i);
    expect(molorNpc.circuitBreaker.failureCount).toBeGreaterThan(0);
  });

  it('5. Cenário Recuperação: Quando a IA responde com sucesso, o circuito fecha e entrega o texto gerado pela LLM', () => {
    vi.spyOn(molorNpc as any, 'notificarBDI').mockResolvedValue(true);

    let receivedDialogMessage = '';
    eventManager.on('npcDialog', (payload: any) => {
      receivedDialogMessage = payload.message;
    });

    molorNpc.receiveMessage('Olá Molor');

    // Simula resposta gerada pelo Ollama / Athena entregue via evento BDI
    eventManager.dispatch('bdiAction', {
      agent: molorNpc.agentName,
      action: 'dialog',
      content: 'Bem-vindo de volta à Academia, meu estimado pupilo.'
    });

    expect(receivedDialogMessage).toBe('Bem-vindo de volta à Academia, meu estimado pupilo.');
    expect(molorNpc.circuitBreaker.state).toBe('CLOSED');
    expect(molorNpc.circuitBreaker.failureCount).toBe(0);
  });

  it('6. Cenário Gameplay Vivo: Movimentação suave de patrulha casual é ativada quando a IA está em fallback', () => {
    molorNpc.circuitBreaker.trip('OLLAMA_OFFLINE');
    expect(molorNpc.circuitBreaker.state).toBe('OPEN');

    const initialPos = { x: molorNpc.coordinates.x, y: molorNpc.coordinates.y };
    expect((molorNpc as any).targetDestination).toBeNull();

    // Simula o tempo de jogo passando (idleWanderInterval = 10s)
    molorNpc.update(10.1);

    // O NPC deve ter gerado um novo destino de patrulha casual nas proximidades
    const newTarget = (molorNpc as any).targetDestination;
    expect(newTarget).not.toBeNull();
    const dist = Math.hypot(newTarget.x - initialPos.x, newTarget.y - initialPos.y);
    expect(dist).toBeGreaterThan(0);
    expect(dist).toBeLessThanOrEqual(55);
  });
});
