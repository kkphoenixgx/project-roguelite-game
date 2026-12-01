import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CognitiveCircuitBreaker } from '../../../../../domain/ObjectModule/Entities/NPCs/CognitiveCircuitBreaker';

describe('CognitiveCircuitBreaker Unit Tests', () => {
  let cb: CognitiveCircuitBreaker;

  beforeEach(() => {
    cb = new CognitiveCircuitBreaker({
      failureThreshold: 2,
      timeoutMs: 1000,
      resetTimeoutMs: 5000,
    });
  });

  it('deve inicializar no estado CLOSED com zero falhas e permitir execução', () => {
    expect(cb.state).toBe('CLOSED');
    expect(cb.failureCount).toBe(0);
    expect(cb.canAttemptExecution()).toBe(true);
  });

  it('deve permanecer CLOSED na primeira falha se failureThreshold for 2', () => {
    cb.recordFailure('timeout 1');
    expect(cb.failureCount).toBe(1);
    expect(cb.lastFailureReason).toBe('timeout 1');
    expect(cb.state).toBe('CLOSED');
    expect(cb.canAttemptExecution()).toBe(true);
  });

  it('deve transicionar para OPEN ao atingir o limiar de falhas e bloquear execução', () => {
    cb.recordFailure('falha 1');
    cb.recordFailure('falha 2');
    expect(cb.state).toBe('OPEN');
    expect(cb.canAttemptExecution()).toBe(false);
  });

  it('deve transicionar de OPEN para HALF_OPEN após expirar o tempo de reset (cooldown)', () => {
    vi.useFakeTimers();
    cb.recordFailure('falha 1');
    cb.recordFailure('falha 2');
    expect(cb.state).toBe('OPEN');
    expect(cb.canAttemptExecution()).toBe(false);

    // Avança o tempo além do resetTimeoutMs (5000ms)
    vi.advanceTimersByTime(5100);

    expect(cb.state).toBe('HALF_OPEN');
    expect(cb.canAttemptExecution()).toBe(true);
    vi.useRealTimers();
  });

  it('deve restaurar para CLOSED e zerar falhas ao registrar sucesso em HALF_OPEN', () => {
    vi.useFakeTimers();
    cb.recordFailure('falha 1');
    cb.recordFailure('falha 2');
    vi.advanceTimersByTime(5100);
    expect(cb.state).toBe('HALF_OPEN');

    cb.recordSuccess();
    expect(cb.state).toBe('CLOSED');
    expect(cb.failureCount).toBe(0);
    expect(cb.canAttemptExecution()).toBe(true);
    vi.useRealTimers();
  });

  it('deve reabrir o circuito (OPEN) imediatamente se falhar durante teste em HALF_OPEN', () => {
    vi.useFakeTimers();
    cb.recordFailure('falha 1');
    cb.recordFailure('falha 2');
    vi.advanceTimersByTime(5100);
    expect(cb.state).toBe('HALF_OPEN');

    cb.recordFailure('falha de canary probe');
    expect(cb.state).toBe('OPEN');
    expect(cb.canAttemptExecution()).toBe(false);
    vi.useRealTimers();
  });

  it('deve forçar abertura com trip() e restaurar com reset()', () => {
    cb.trip('CRASH_OLLAMA');
    expect(cb.state).toBe('OPEN');
    expect(cb.lastFailureReason).toBe('CRASH_OLLAMA');
    expect(cb.canAttemptExecution()).toBe(false);

    cb.reset();
    expect(cb.state).toBe('CLOSED');
    expect(cb.failureCount).toBe(0);
    expect(cb.canAttemptExecution()).toBe(true);
  });
});
