---
name: qemu-game-tester
description: >-
  Especialista em testes autônomos de jogos compilados no QEMU/KVM.
  Permite que agentes inteligentes entrem na VM Windows, observem a tela (screenshots/VLM),
  enviem inputs físicos (teclado, mouse, touchpad), executem scripts complexos de ações (macros),
  validem física, diálogos com IA, ausência de consoles pretos e meçam estabilidade e performance no executável real (.exe).
---

# Skill: qemu-game-tester

Esta skill capacita o agente a atuar como um **Playtester Autônomo Humano-Símile** dentro da VM Windows do QEMU.

## 1. Ferramenta Principal de Automação: `qemu_execute_script`

Para testar como uma pessoa real sem gargalo de múltiplos turnos, utilize a ferramenta **`qemu_execute_script`**.
Ela aceita uma lista de passos encadeados e executa na ordem exata com temporização física no Windows:

```json
{
  "steps": [
    { "action": "click", "x": 640, "y": 420, "button": "left" },
    { "action": "wait", "durationMs": 1000 },
    { "action": "keyDown", "key": "w" },
    { "action": "wait", "durationMs": 1500 },
    { "action": "keyUp", "key": "w" },
    { "action": "touchpadTap", "x": 700, "y": 350 },
    { "action": "key", "key": "shift" },
    { "action": "wait", "durationMs": 350 },
    { "action": "screenshot", "tag": "apos_o_roll" },
    { "action": "eval", "code": "window.__GAME_DOMAIN__.player.coordinates" }
  ]
}
```

### Ações Suportadas nos Passos do Script:
- `click`: Clica em coordenada `(x, y)` com botão `left`, `right` ou `middle`.
- `touchpadTap`: Tap instantâneo de touchpad (`pointerdown` + `pointerup` no mesmo frame).
- `mouseMove`: Move o cursor do mouse para `(x, y)`.
- `drag`: Arrasta o mouse de `(fromX, fromY)` para `(toX, toY)` durante `durationMs`.
- `key`: Aperta e solta a tecla rapidamente.
- `keyDown`: Segura a tecla pressionada (ex: segurar `w` ou `d` para andar).
- `keyUp`: Solta a tecla que estava sendo segurada.
- `wait`: Pausa a execução por `durationMs` (espera real do relógio).
- `screenshot`: Tira foto da tela da VM neste ponto e salva com a `tag`.
- `eval`: Executa código JS na WebView2 e devolve o resultado na timeline do teste.
- `log`: Adiciona um marcador no relatório de execução.

## 2. Validação dos 6 Problemas Críticos do Executável

1. **Janela preta do Ollama:** Chame `qemu_check_windows_processes` e assert que `rogueConsoleWindows === 0`.
2. **Loading infinito:** Monitore `loadingScreenVisible` e `warmedUpSession` via `qemu_get_state`.
3. **Demora para fechar:** Use `qemu_test_shutdown` e assert encerramento em menos de 2s.
4. **Touchpad travando:** Use `qemu_execute_script` com `touchpadTap` e valide o cooldown de ataque.
5. **NPC travado:** Caminhe com `keyDown: "w"`, interaja com `key: "e"` e avalie `dialogueOpen`.
6. **Roll explodindo em alto FPS:** Pressione `key: "shift"` e confira o deslocamento físico limitado em ~54px.
