/** @file Contém a classe InputManager, responsável por gerenciar e mapear todos os inputs do usuário para ações de jogo. */

import { logger } from "../../shared/Logger";
import keymapConfig from '../../assets/keymap.json';
import type { action } from "../../../../domain/eventDispacher/actions.type";

/** Define as ações de jogo possíveis, desacoplando as teclas físicas das ações lógicas. */
export type GameAction =
  | 'move_up'
  | 'move_down'
  | 'move_left'
  | 'move_right'
  | 'log_debug'
  | 'shift'
  | 'mouse_left'
  | 'mouse_middle'
  | 'mouse_right'
  | 'spell_0'
  | 'spell_1'
  | 'spell_2'
  | 'spell_3'
  | 'spell_4'
  | 'spell_5'
  | 'spell_6'
  | 'spell_7'
  | 'spell_8'
  | 'spell_9'
  | 'spell_f'
  | 'cast_spell'
  | 'toggle_attributes'
  | 'toggle_skill_tree'
  | 'interact'
  | 'slot_1'
  | 'slot_2'
  | 'slot_3'
  | 'slot_4'
  | 'slot_5'
  | 'slot_6'
  | 'slot_7'
  | 'slot_8'
  | 'swap_weapon';

/**  @class InputManager Gerencia todos os inputs do usuário, mapeando eventos brutos de teclado para ações de jogo específicas. Esta classe centraliza a lógica de input, permitindo bindings complexos, combos e remapeamento de teclas. */
export class InputManager {
  private pressedKeys: Set<string> = new Set();
  private justPressedKeys: Set<string> = new Set();
  private keyMap: Map<string, GameAction> = new Map();
  private actionMap: Map<GameAction, string[]> = new Map();
  private preventUnload: boolean = false;
  public mouseLastCoordinates: { x: number, y: number } = { x: 0, y: 0 }
  public clickActions: Set<action> = new Set(["leftClick", "scrollClick", "rightClick"])

  // Handlers vinculados para desregistro seguro (Clean Teardown / destroy)
  private boundKeyDown = this.handleKeyDown.bind(this);
  private boundKeyUp = this.handleKeyUp.bind(this);
  private boundMouseDown = this.handleMouseDown.bind(this);
  private boundMouseUp = this.handleMouseUp.bind(this);
  private boundMouseMove = this.handleClick.bind(this);
  private boundContextMenu = this.handleRightClick.bind(this);
  private boundBeforeUnload = this.handleBeforeUnload.bind(this);
  private boundBlur = this.handleBlur.bind(this);
  private boundMouseOut = this.handleMouseOut.bind(this);
  private boundMouseLeave = this.handleMouseLeave.bind(this);
  private boundPointerDown = this.handlePointerDown.bind(this);
  private boundPointerUp = this.handlePointerUp.bind(this);
  private boundPointerCancel = this.handlePointerCancel.bind(this);
  private boundPointerMove = this.handlePointerMove.bind(this);
  private boundTouchStart = this.handleTouchStart.bind(this);
  private boundTouchEnd = this.handleTouchEnd.bind(this);
  private boundTouchCancel = this.handleTouchCancel.bind(this);
  private boundVisibilityChange = this.handleVisibilityChange.bind(this);

  /** @constructor Carrega o mapa de teclas a partir da configuração e anexa os listeners de evento. */
  constructor() {
    this.loadKeyMap();
    this.attachEventListeners();
    logger.log('init', 'InputManager instantiated and listening for events.');
  }

  /** Verifica se uma ação de jogo específica está ativa (ou seja, se sua tecla correspondente está pressionada). @param action A ação de jogo a ser verificada. @returns `true` se a ação estiver ativa, `false` caso contrário. */
  public isActionActive(action: GameAction): boolean {
    const keys = this.actionMap.get(action);
    return keys ? keys.some(k => this.pressedKeys.has(k)) : false;
  }

  /** Verifica se uma ação de jogo acabou de ser ativada e a consome (útil para capturar uma única tecla por clique, como magias). @param action A ação a ser consumida. @returns `true` se a ação estava ativa e foi consumida, `false` caso contrário. */
  public consumeAction(action: GameAction): boolean {
    const keys = this.actionMap.get(action);
    if (keys) {
      for (const key of keys) {
        if (this.justPressedKeys.has(key)) {
          this.justPressedKeys.delete(key);
          return true;
        }
      }
    }
    return false;
  }

  /** Limpa de justPressedKeys todas as teclas que já foram liberadas fisicamente após o frame de interação. */
  public clearReleasedJustPressed(): void {
    for (const key of this.justPressedKeys) {
      if (!this.pressedKeys.has(key)) {
        this.justPressedKeys.delete(key);
      }
    }
  }

  /** Limpa todos os botões e teclas pressionados (útil em blur, troca de foco e perda de visibilidade). */
  public clearPressedKeys(): void {
    this.pressedKeys.clear();
    this.justPressedKeys.clear();
  }

  /** Remapeia uma ação de jogo para uma nova tecla, atualizando os mapas internos. @param action A ação a ser remapeada. @param newKey A nova tecla a ser associada à ação. */
  public remapAction(action: GameAction, newKey: string): void {
    const normalizedNewKey = newKey.toLowerCase();

    const oldKeys = this.actionMap.get(action);
    if (oldKeys) {
      oldKeys.forEach(k => this.keyMap.delete(k));
    }

    this.actionMap.set(action, []); // Limpa o array antigo para o novo remapeamento
    this.setKeyForAction(action, normalizedNewKey);
    logger.log('init', `Action '${action}' remapped to key '${normalizedNewKey}'.`);
  }

  /** Carrega o mapa de teclas a partir do arquivo `keymap.json` importado. @private */
  private loadKeyMap(): void {
    Object.entries(keymapConfig).forEach(([action, keyOrKeys]) => {
      if (Array.isArray(keyOrKeys)) {
        keyOrKeys.forEach(key => this.setKeyForAction(action as GameAction, key.toLowerCase()));
      } else {
        this.setKeyForAction(action as GameAction, (keyOrKeys as string).toLowerCase());
      }
    });

    // Fallback de Segurança: Garante que a tecla F invoque a magia F se não estiver no JSON
    if (!this.actionMap.has('spell_f')) {
      this.setKeyForAction('spell_f', 'f');
    }

    // Fallback de Segurança: Garante que o Z funcione para interação mesmo se o keymap.json estiver desatualizado ou com erro.
    if (!this.actionMap.has('interact')) {
      this.setKeyForAction('interact', 'z');
    }

    // Fallback de Segurança: Atalhos padrão para os slots de habilidade (Loadout) independentes do Mago
    if (!this.actionMap.has('slot_1')) this.setKeyForAction('slot_1', '1');
    if (!this.actionMap.has('slot_2')) this.setKeyForAction('slot_2', '2');
    if (!this.actionMap.has('slot_3')) this.setKeyForAction('slot_3', '3');
    if (!this.actionMap.has('slot_4')) this.setKeyForAction('slot_4', '4');
    if (!this.actionMap.has('slot_5')) this.setKeyForAction('slot_5', '5');
    if (!this.actionMap.has('slot_6')) this.setKeyForAction('slot_6', '6');
    if (!this.actionMap.has('slot_7')) this.setKeyForAction('slot_7', '7');
    if (!this.actionMap.has('slot_8')) this.setKeyForAction('slot_8', '8');
  }

  /** Mapeia códigos de botão do mouse/pointer para identificadores de tecla internos. */
  private getButtonKey(button: number): string {
    switch (button) {
      case 0:
        return 'mouse_left';
      case 1:
        return 'mouse_middle';
      case 2:
        return 'mouse_right';
      default:
        return '';
    }
  }

  /** Anexa os listeners de evento de teclado, mouse, pointer e touch à janela do navegador. @private */
  private attachEventListeners(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    window.addEventListener('mousemove', this.boundMouseMove);
    window.addEventListener('contextmenu', this.boundContextMenu);
    window.addEventListener('beforeunload', this.boundBeforeUnload);
    window.addEventListener('blur', this.boundBlur);
    window.addEventListener('mouseout', this.boundMouseOut);
    window.addEventListener('mouseleave', this.boundMouseLeave);

    // Suporte e resiliência a Touchpad, Stylus e Gestos modernos via Pointer Events
    window.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerCancel);
    window.addEventListener('pointermove', this.boundPointerMove);

    // Fallback para dispositivos touch
    window.addEventListener('touchstart', this.boundTouchStart, { passive: false });
    window.addEventListener('touchend', this.boundTouchEnd, { passive: false });
    window.addEventListener('touchcancel', this.boundTouchCancel, { passive: false });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.boundVisibilityChange);
    }
  }

  /** Remove todos os listeners registrados e limpa as teclas ativas (Teardown limpo). */
  public destroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.boundKeyDown);
      window.removeEventListener('keyup', this.boundKeyUp);
      window.removeEventListener('mousedown', this.boundMouseDown);
      window.removeEventListener('mouseup', this.boundMouseUp);
      window.removeEventListener('mousemove', this.boundMouseMove);
      window.removeEventListener('contextmenu', this.boundContextMenu);
      window.removeEventListener('beforeunload', this.boundBeforeUnload);
      window.removeEventListener('blur', this.boundBlur);
      window.removeEventListener('mouseout', this.boundMouseOut);
      window.removeEventListener('mouseleave', this.boundMouseLeave);

      window.removeEventListener('pointerdown', this.boundPointerDown);
      window.removeEventListener('pointerup', this.boundPointerUp);
      window.removeEventListener('pointercancel', this.boundPointerCancel);
      window.removeEventListener('pointermove', this.boundPointerMove);

      window.removeEventListener('touchstart', this.boundTouchStart);
      window.removeEventListener('touchend', this.boundTouchEnd);
      window.removeEventListener('touchcancel', this.boundTouchCancel);
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    }

    this.clearPressedKeys();
  }

  /** Permite ativar ou desativar o popup de confirmação de saída programaticamente. */
  public setPreventUnload(prevent: boolean): void {
    this.preventUnload = prevent;
  }

  private handleBlur(): void {
    // Quando a janela perde o foco (alt+tab ou clique fora), limpamos as teclas
    // para evitar que o personagem continue andando sozinho ("sticky keys") ou atirando preso.
    logger.log('input', 'Window lost focus. Clearing pressed keys.');
    this.clearPressedKeys();
  }

  private handleVisibilityChange(): void {
    if (typeof document !== 'undefined' && document.hidden) {
      logger.log('input', 'Document hidden. Clearing pressed keys.');
      this.clearPressedKeys();
    }
  }

  private handleMouseLeave(): void {
    logger.log('input', 'Mouse left window view. Clearing pointer pressed keys.');
    this.pressedKeys.delete('mouse_left');
    this.pressedKeys.delete('mouse_middle');
    this.pressedKeys.delete('mouse_right');
  }

  private handleMouseOut(e: MouseEvent): void {
    if (!e.relatedTarget) {
      logger.log('input', 'Mouse left the window. Clearing pressed keys.');
      this.clearPressedKeys();
    }
  }

  private handleBeforeUnload(e: BeforeUnloadEvent): void {
    // Zero modais nativos: confirmações de saída são gerenciadas exclusivamente pelo ConfirmationModal
    // e interceptadores de janela do Tauri, impedindo que o navegador/webview gere diálogos nativos.
  }

  private handleClick(e: MouseEvent) {
    this.mouseLastCoordinates.x = e.clientX;
    this.mouseLastCoordinates.y = e.clientY;
  }

  private handleMouseDown(e: MouseEvent) {
    // Força a atualização imediata da mira na hora do clique
    this.mouseLastCoordinates.x = e.clientX;
    this.mouseLastCoordinates.y = e.clientY;

    // Previne comportamentos padrão (seleção de texto no canvas, auto-scroll do middle click)
    if (e.target instanceof HTMLCanvasElement || e.button === 1 || e.button === 2) {
      e.preventDefault();
    }

    const key = this.getButtonKey(e.button);
    if (key && !this.pressedKeys.has(key) && this.keyMap.has(key)) {
      logger.log('input', `Mouse Down: ${key}`);
      this.pressedKeys.add(key);
      this.justPressedKeys.add(key);
    }
  }

  private handleMouseUp(e: MouseEvent) {
    const key = this.getButtonKey(e.button);
    if (key) {
      logger.log('input', `Mouse Up: ${key}`);
      this.pressedKeys.delete(key);
      // Mantém justPressedKeys intacto aqui para que taps rápidos (down + up no mesmo tick)
      // possam ser consumidos com segurança pelo game loop através de consumeAction().
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    this.mouseLastCoordinates.x = e.clientX;
    this.mouseLastCoordinates.y = e.clientY;

    if (e.target instanceof HTMLCanvasElement || e.button === 1 || e.button === 2) {
      e.preventDefault();
    }

    const key = this.getButtonKey(e.button);
    if (key && !this.pressedKeys.has(key) && this.keyMap.has(key)) {
      logger.log('input', `Pointer Down: ${key}`);
      this.pressedKeys.add(key);
      this.justPressedKeys.add(key);
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    const key = this.getButtonKey(e.button);
    if (key) {
      logger.log('input', `Pointer Up: ${key}`);
      this.pressedKeys.delete(key);
      // Mantém justPressedKeys intacto para consumo no frame
    }
  }

  private handlePointerCancel(e: PointerEvent): void {
    // Gestos de touchpad (scroll, pinch, palm rejection) emitem pointercancel.
    // Libera imediatamente todos os botões e intenções pendentes para garantir que o touchpad nunca trave
    // e que gestos cancelados pelo sistema operacional não gerem tiros fantasmas.
    logger.log('input', 'Pointer Cancel: clearing pointer buttons.');
    this.pressedKeys.delete('mouse_left');
    this.pressedKeys.delete('mouse_middle');
    this.pressedKeys.delete('mouse_right');
    this.justPressedKeys.delete('mouse_left');
    this.justPressedKeys.delete('mouse_middle');
    this.justPressedKeys.delete('mouse_right');
  }

  private handlePointerMove(e: PointerEvent): void {
    this.mouseLastCoordinates.x = e.clientX;
    this.mouseLastCoordinates.y = e.clientY;
  }

  private handleTouchStart(e: TouchEvent): void {
    if (e.touches && e.touches.length > 0) {
      const touch = e.touches[0];
      if (touch) {
        this.mouseLastCoordinates.x = touch.clientX;
        this.mouseLastCoordinates.y = touch.clientY;
      }

      if (!this.pressedKeys.has('mouse_left') && this.keyMap.has('mouse_left')) {
        logger.log('input', 'Touch Start: mouse_left');
        this.pressedKeys.add('mouse_left');
        this.justPressedKeys.add('mouse_left');
      }
    }
  }

  private handleTouchEnd(e: TouchEvent): void {
    if (!e.touches || e.touches.length === 0) {
      logger.log('input', 'Touch End: mouse_left');
      this.pressedKeys.delete('mouse_left');
    }
  }

  private handleTouchCancel(e: TouchEvent): void {
    logger.log('input', 'Touch Cancel: clearing mouse_left');
    this.pressedKeys.delete('mouse_left');
    this.justPressedKeys.delete('mouse_left');
  }

  private handleRightClick(e: MouseEvent) {
    e.preventDefault();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    let key = e.key.toLowerCase();

    // Diferencia os números do teclado físico superior dos números do Numpad
    if (e.location === KeyboardEvent.DOM_KEY_LOCATION_NUMPAD) {
      key = `numpad_${key}`;
    }

    const isBrowserShortcut =
      ((e.ctrlKey || e.metaKey) && ['s', 'p', 'f', 'g', 'r', 'j', 'u', 'd', 'h', 'w', 't', 'n'].includes(key)) || // Atalhos com Ctrl
      ['f3', 'f5', 'f6', 'f7'].includes(key) || // Teclas de função
      (e.altKey && ['arrowleft', 'arrowright'].includes(key)); // Alt + Setas (Voltar/Avançar página)

    if (isBrowserShortcut) {
      e.preventDefault();
      logger.log('input', `Blocked browser shortcut: ${e.key}`);
    }

    if (this.keyMap.has(key) && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
    }

    if (!this.pressedKeys.has(key) && this.keyMap.has(key)) {
      logger.log('input', `Key Down: ${key}`);
      this.pressedKeys.add(key);
      this.justPressedKeys.add(key);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    let key = e.key.toLowerCase();

    if (e.location === KeyboardEvent.DOM_KEY_LOCATION_NUMPAD) {
      key = `numpad_${key}`;
    }

    logger.log('input', `Key Up: ${key}`);
    this.pressedKeys.delete(key);
    // Não deletamos justPressedKeys imediatamente aqui para permitir que taps ultrarrápidos
    // de teclado sejam devidamente consumidos pelo loop via consumeAction().
  }

  /** Define a tecla para uma ação específica, mantendo os mapas sincronizados.  @param action A ação de jogo.  @param key A tecla a ser associada.  @private */
  private setKeyForAction(action: GameAction, key: string): void {
    this.keyMap.set(key, action);
    if (!this.actionMap.has(action)) {
      this.actionMap.set(action, []);
    }
    this.actionMap.get(action)!.push(key);
  }
}