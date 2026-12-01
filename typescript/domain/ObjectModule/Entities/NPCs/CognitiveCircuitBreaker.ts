/**
 * @file CognitiveCircuitBreaker.ts
 * Implementa o padrão Circuit Breaker para monitorar e proteger a resiliência cognitiva de NPCs.
 * Evita travamentos de interface e chamadas desnecessárias quando o backend de IA (Ollama / Panteão)
 * estiver offline, instável ou com timeouts.
 */

export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerConfig {
  /** Número de falhas consecutivas toleradas antes de abrir o circuito. Padrão: 2 */
  failureThreshold?: number;
  /** Tempo limite (ms) esperando uma resposta da IA antes de registrar timeout. Padrão: 4000ms */
  timeoutMs?: number;
  /** Tempo de cooldown (ms) com o circuito aberto antes de transicionar para HALF_OPEN. Padrão: 15000ms */
  resetTimeoutMs?: number;
}

export class CognitiveCircuitBreaker {
  private _state: CircuitBreakerState = 'CLOSED';
  private _failureCount: number = 0;
  private _lastStateChangeTimestamp: number = Date.now();
  private _lastFailureReason: string = '';

  public readonly failureThreshold: number;
  private _timeoutMs: number;
  public readonly resetTimeoutMs: number;

  constructor(config: CircuitBreakerConfig = {}) {
    this.failureThreshold = config.failureThreshold ?? 2;
    this._timeoutMs = config.timeoutMs ?? 4000;
    this.resetTimeoutMs = config.resetTimeoutMs ?? 15000;
  }

  /**
   * Tempo limite atual (ms) aguardando resposta da IA antes de acionar fallback.
   */
  public get timeoutMs(): number {
    return this._timeoutMs;
  }

  /**
   * Atualiza dinamicamente o tempo limite (ms) de resposta da IA (vinculado aos presets e menu de pausa).
   */
  public setTimeoutMs(timeoutMs: number): void {
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      this._timeoutMs = Math.max(1000, Math.floor(timeoutMs));
    }
  }

  /**
   * Estado atual do circuito.
   */
  public get state(): CircuitBreakerState {
    if (this._state === 'OPEN') {
      const now = Date.now();
      if (now - this._lastStateChangeTimestamp >= this.resetTimeoutMs) {
        this._state = 'HALF_OPEN';
        this._lastStateChangeTimestamp = now;
      }
    }
    return this._state;
  }

  /**
   * Quantidade de falhas consecutivas acumuladas no estado atual.
   */
  public get failureCount(): number {
    return this._failureCount;
  }

  /**
   * Motivo da última falha registrada.
   */
  public get lastFailureReason(): string {
    return this._lastFailureReason;
  }

  /**
   * Retorna `true` se uma chamada à IA generativa pode ser tentada.
   * Se o circuito estiver `OPEN` e o cooldown não tiver expirado, retorna `false`.
   */
  public canAttemptExecution(): boolean {
    const currentState = this.state;
    return currentState === 'CLOSED' || currentState === 'HALF_OPEN';
  }

  /**
   * Registra uma resposta bem-sucedida da IA, restaurando o circuito para CLOSED e zerando contadores.
   */
  public recordSuccess(): void {
    this._failureCount = 0;
    this._lastFailureReason = '';
    if (this._state !== 'CLOSED') {
      this._state = 'CLOSED';
      this._lastStateChangeTimestamp = Date.now();
    }
  }

  /**
   * Registra uma falha (erro de IPC, timeout de resposta, etc.).
   * Se o limiar de falhas for atingido ou se o circuito estiver em teste (HALF_OPEN), o circuito é aberto.
   */
  public recordFailure(reason: string = 'unknown'): void {
    this._failureCount++;
    this._lastFailureReason = reason;

    if (this._state === 'HALF_OPEN' || this._failureCount >= this.failureThreshold) {
      this._state = 'OPEN';
      this._lastStateChangeTimestamp = Date.now();
    }
  }

  /**
   * Força a abertura imediata do circuito (ex: crash fatal do daemon Ollama/Panteão).
   */
  public trip(reason: string = 'forced_trip'): void {
    this._failureCount = this.failureThreshold;
    this._lastFailureReason = reason;
    this._state = 'OPEN';
    this._lastStateChangeTimestamp = Date.now();
  }

  /**
   * Restaura manualmente o circuito para o estado operacional fechado.
   */
  public reset(): void {
    this._state = 'CLOSED';
    this._failureCount = 0;
    this._lastFailureReason = '';
    this._lastStateChangeTimestamp = Date.now();
  }
}
