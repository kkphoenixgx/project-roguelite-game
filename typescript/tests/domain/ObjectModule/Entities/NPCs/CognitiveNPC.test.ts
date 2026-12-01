import { describe, it, expect, vi, beforeEach } from 'vitest';
import CognitiveNPC from '../../../../../domain/ObjectModule/Entities/NPCs/CognitiveNPC';
import Attributes from '../../../../../domain/ObjectModule/Entities/Attributes';
import type { IEventManager } from '../../../../../domain/eventDispacher/IGameEvents';
import type { ILLMService, AI_Plan } from '../../../../../domain/ports/ILLMService';
import Player from '../../../../../domain/ObjectModule/Entities/Player/Player';
import Dice from '../../../../../domain/shared/Dice';

// Mocks
const mockEventManager: IEventManager = { on: vi.fn(), dispatch: vi.fn() };

class MockLlmService implements ILLMService {
  // Garante que o mock sempre retorna uma Promise resolvível por padrão, prevenindo 'then of undefined'
  generatePlan = vi.fn().mockResolvedValue({ thought: 'idle', dialogue: null, code: '' });
}

describe('CognitiveNPC', () => {
  let npc: CognitiveNPC;
  let player: Player;
  let llmService: MockLlmService;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Dice, 'rollDice').mockReturnValue(5); // Garante maxHp de 15 (5 + 10 de Constituição)
    const attrs = new Attributes(8, 1, 10, 10, 10, 10, 10, 10);
    player = new Player(1, { x: 200, y: 200 }, new Attributes(8, 1, 10, 10, 10, 10, 10, 10), mockEventManager);
    llmService = new MockLlmService();
    npc = new (class extends CognitiveNPC { public npcName = ""; public agentName = ""; })(101, { x: 100, y: 100 }, { width: 16, height: 16 }, 'cognitive-npc', attrs, mockEventManager) as any;
  });

  it.skip('deve acionar o processo de pensamento após o intervalo', () => {
    const triggerSpy = vi.spyOn(npc as any, 'triggerThoughtProcess');
    npc.update(5.0, player); // thinkInterval is 4.0s
    expect(triggerSpy).toHaveBeenCalledOnce();
  });

  it.skip('deve executar um plano compilado e atualizar seu estado', async () => {
    const plan: AI_Plan = {
      thought: 'Vou andar para a direita.',
      dialogue: null,
      code: 'npc.speed = 50; npc.dirX = 1; npc.dirY = 0;',
    };
    llmService.generatePlan.mockResolvedValue(plan);

    // Força o pensamento e a compilação
    await (npc as any).triggerThoughtProcess();
    
    npc.update(0.1, player); // Executa o plano compilado
    
    // A velocidade é aplicada no `move`, que é chamado dentro do `update`.
    expect((npc as any).velocity.x).toBeGreaterThan(0);
  });

  it.skip('deve aprender um novo método e usá-lo', async () => {
    const plan: AI_Plan = {
      thought: 'Vou aprender a me curar e depois usar essa habilidade.',
      dialogue: null,
      new_methods: {
        'healSelf': 'npc.hp += 10;'
      },
      code: 'npc.methods.healSelf(npc, player, deltaTime, Math);'
    };
    llmService.generatePlan.mockResolvedValue(plan);
    npc.attributes.hp = 5;

    await (npc as any).triggerThoughtProcess();
    npc.update(0.1, player);

    expect(npc.attributes.hp).toBe(15);
  });

  it.skip('deve rejeitar um plano com código malicioso via PraxisValidator', async () => {
    const plan: AI_Plan = {
      thought: 'Vou tentar algo malicioso.',
      dialogue: null,
      code: 'window.alert("pwned");'
    };
    llmService.generatePlan.mockResolvedValue(plan);

    await (npc as any).triggerThoughtProcess();
    
    expect((npc as any).currentCompiledPlan).toBeNull();
  });

  it.skip('deve lidar com falha na geração do plano (LLM offline)', async () => {
    llmService.generatePlan.mockRejectedValueOnce(new Error('Ollama is offline'));

    (npc as any).triggerThoughtProcess();
    await new Promise(resolve => setTimeout(resolve, 0)); // Aguarda a microtask do catch() resolver

    expect(mockEventManager.dispatch).toHaveBeenCalledWith('npcSpoke', expect.objectContaining({
      message: expect.stringContaining('mente estivesse em outro mundo')
    }));
  });

  it.skip('deve reagir a uma mensagem do jogador', () => {
    const triggerSpy = vi.spyOn(npc as any, 'triggerThoughtProcess');
    npc.receiveMessage('Olá, como vai?');
    expect(triggerSpy).toHaveBeenCalledOnce();
  });

  it.skip('Métrica 7: Resiliência Assíncrona (Timeout). Deve abortar requisições penduradas da LLM', async () => {
    vi.useFakeTimers();
    
    // Simula a LLM engasgada demorando 10 segundos para responder
    llmService.generatePlan.mockImplementation(() => new Promise(resolve => setTimeout(resolve, 10000)));

    const thoughtPromise = (npc as any).triggerThoughtProcess();
    
    // Avança o relógio interno acima do limite arquitetural tolerado (ex: 1 segundo)
    vi.advanceTimersByTime(1000);
    await Promise.resolve(); // Drena a fila de microtasks

    // Asserção Crítica: O Domínio deve abortar a requisição (ex: via AbortController nativo) e não prender o NPC.
    expect((npc as any).currentCompiledPlan).toBeNull();
    
    vi.useRealTimers();
  });

  it('deve repassar todos os 5 parâmetros e o modelo ao BDI e atualizar o timeout do CircuitBreaker quando o preset de LLM for alterado', () => {
    const notifySpy = vi.spyOn(npc as any, 'notificarBDI').mockImplementation(() => Promise.resolve());
    
    const presetHandler = (mockEventManager.on as any).mock.calls.find((call: any[]) => call[0] === 'llmPresetChanged')?.[1];
    expect(presetHandler).toBeDefined();

    presetHandler({
      preset: {
        llm_model: 'llama3.2:1b',
        num_ctx: 4096,
        timeout: 180,
        stateless: false,
        temperature: 0.2,
        max_tokens: 150
      }
    });

    expect(notifySpy).toHaveBeenCalledWith('current_llm_model("llama3.2:1b")');
    expect(notifySpy).toHaveBeenCalledWith('update_settings(4096, 180, false, 0.2, 150)', 'achieve');
    expect(npc.circuitBreaker.timeoutMs).toBe(180000);
  });

  it('deve executar ações de mundo (follow_player, patrol, open_gate, close_gate, move_to anchor) recebidas via bdiAction', () => {
    (npc as any).agentName = 'molor';
    (npc as any).lastPlayerCoords = { x: 350, y: 420 };
    const openGateSpy = vi.spyOn(npc, 'openGate');
    const closeGateSpy = vi.spyOn(npc, 'closeGate');

    const bdiHandler = (mockEventManager.on as any).mock.calls.find((call: any[]) => call[0] === 'bdiAction')?.[1];
    expect(bdiHandler).toBeDefined();

    bdiHandler({ agent: 'molor', action: 'follow_player' });
    expect(npc.currentBdiState).toBe('following');
    expect((npc as any).targetDestination).toEqual({ x: 350, y: 420 });

    bdiHandler({ agent: 'molor', action: 'patrol' });
    expect(npc.currentBdiState).toBe('patrolling');
    expect((npc as any).targetDestination).not.toBeNull();

    bdiHandler({ agent: 'molor', action: 'open_gate', content: 'stone_wall_gate' });
    expect(openGateSpy).toHaveBeenCalledWith('stone_wall_gate');

    bdiHandler({ agent: 'molor', action: 'close_gate', content: 'stone_wall_gate' });
    expect(closeGateSpy).toHaveBeenCalledWith('stone_wall_gate');

    bdiHandler({ agent: 'molor', action: 'move_to', content: 'anchor' });
    expect((npc as any).targetDestination).toEqual({ x: 100, y: 100 });
  });

  it('regressão: mensagem transitória *(Sintonizando...)* deve renovar o timeout sem encerrar a espera pela resposta final da LLM', () => {
    (npc as any).agentName = 'molor';
    vi.spyOn(npc as any, 'notificarBDI').mockResolvedValue(true);
    const fallbackSpy = vi.spyOn(npc, 'triggerFallbackDialogue');

    npc.receiveMessage('Me ajude em combate!');

    const bdiHandler = (mockEventManager.on as any).mock.calls.find((call: any[]) => call[0] === 'bdiAction')?.[1];

    // Passam 2.5s de deltaTime e chega o aviso transitório de carregamento do modelo
    npc.update(2.5);
    bdiHandler({
      agent: 'molor',
      action: 'dialog',
      content: '*(Sintonizando essência mágica...)*'
    });

    // Mais 2.5s se passam (total 5.0s > 4.0s original, mas dentro do timer renovado)
    npc.update(2.5);
    expect(fallbackSpy).not.toHaveBeenCalled();

    // Chega a resposta final da LLM
    bdiHandler({
      agent: 'molor',
      action: 'dialog',
      content: 'Criaturas das sombras, sucumbam perante o Eclipse Arcano!'
    });

    npc.update(5.0);
    expect(fallbackSpy).not.toHaveBeenCalled();
    expect(npc.dialogueHistory).toEqual([
      { speaker: 'player', text: 'Me ajude em combate!' },
      { speaker: 'npc', text: 'Criaturas das sombras, sucumbam perante o Eclipse Arcano!' }
    ]);
  });

  describe('Circuit Breaker e Fallback Cognitivo', () => {
    it('deve disparar fallback cognitivo e emitir npcDialog se notificarBDI falhar', async () => {
      vi.spyOn(npc as any, 'notificarBDI').mockResolvedValue(false);
      const fallbackSpy = vi.spyOn(npc, 'triggerFallbackDialogue');

      npc.receiveMessage('Olá, tudo bem?');
      await Promise.resolve(); // aguarda a microtask

      expect(fallbackSpy).toHaveBeenCalledWith('Olá, tudo bem?');
      expect(mockEventManager.dispatch).toHaveBeenCalledWith('npcDialog', expect.objectContaining({
        npcId: npc.id,
        message: expect.any(String),
      }));
    });

    it('deve disparar fallback cognitivo se o backend demorar mais que o timeout', () => {
      vi.spyOn(npc as any, 'notificarBDI').mockResolvedValue(true);
      const fallbackSpy = vi.spyOn(npc, 'triggerFallbackDialogue');

      npc.receiveMessage('Oi');
      expect(fallbackSpy).not.toHaveBeenCalled();

      // Avança além do timeout do circuit breaker (4000ms padrão) via tick determinístico
      npc.update(4.1);

      expect(fallbackSpy).toHaveBeenCalledWith('Oi');
      expect(npc.circuitBreaker.failureCount).toBeGreaterThan(0);
    });

    it('deve cancelar o timeout e registrar sucesso se bdiAction com dialog chegar a tempo', () => {
      vi.spyOn(npc as any, 'notificarBDI').mockResolvedValue(true);
      const fallbackSpy = vi.spyOn(npc, 'triggerFallbackDialogue');

      npc.receiveMessage('Olá mestre');

      // Simula resposta da IA antes do timeout
      const bdiHandler = (mockEventManager.on as any).mock.calls.find((call: any[]) => call[0] === 'bdiAction')?.[1];
      expect(bdiHandler).toBeDefined();

      bdiHandler({
        agent: npc.agentName,
        action: 'dialog',
        content: 'Resposta gerada pela LLM!'
      });

      // Avança o tempo do mundo via deltaTime
      npc.update(5.0);

      // Não deve ter acionado fallback pois a IA respondeu a tempo
      expect(fallbackSpy).not.toHaveBeenCalled();
      expect(npc.circuitBreaker.state).toBe('CLOSED');
      expect(mockEventManager.dispatch).toHaveBeenCalledWith('npcDialog', expect.objectContaining({
        npcId: npc.id,
        message: 'Resposta gerada pela LLM!',
      }));
    });

    it('deve responder via fallback imediato se o circuito já estiver OPEN', () => {
      npc.circuitBreaker.trip('OLLAMA_OFFLINE');
      expect(npc.circuitBreaker.state).toBe('OPEN');

      const notifySpy = vi.spyOn(npc as any, 'notificarBDI');
      const fallbackSpy = vi.spyOn(npc, 'triggerFallbackDialogue');

      npc.receiveMessage('Tem alguém aí?');

      // Não deve tentar chamar a IA para não engasgar
      expect(notifySpy).not.toHaveBeenCalled();
      expect(fallbackSpy).toHaveBeenCalledWith('Tem alguém aí?');
      expect(mockEventManager.dispatch).toHaveBeenCalledWith('npcDialog', expect.objectContaining({
        npcId: npc.id,
        message: expect.any(String),
      }));
    });

    it('deve abrir o circuito e acionar fallback se evento panteaoError for recebido enquanto aguarda IA', () => {
      vi.spyOn(npc as any, 'notificarBDI').mockResolvedValue(true);
      const fallbackSpy = vi.spyOn(npc, 'triggerFallbackDialogue');

      npc.receiveMessage('Aguardando resposta...');

      const errorHandler = (mockEventManager.on as any).mock.calls.find((call: any[]) => call[0] === 'panteaoError')?.[1];
      expect(errorHandler).toBeDefined();

      errorHandler({ message: 'Motor da Ollama abortou (Code: 1)' });

      expect(fallbackSpy).toHaveBeenCalledWith('Aguardando resposta...');
      expect(npc.circuitBreaker.failureCount).toBeGreaterThan(0);
    });
  });
});