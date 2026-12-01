# Notas para fazer quando volto a programar o jogo

## ⚠️ Erros de Produção (Prioridade Alta)
- [x] Tá abrindo console nos processos do Ollama (suprimir janelas de terminal/cmd no spawn dos sidecars).
- [ ] Morreu e reiniciou carrega infinito por causa do Ollama, ollama precisa funcionar (timeout rigoroso e fallback offline resiliente).
- [ ] Jogo tá demorando para fechar (otimizar o graceful shutdown, desalocar workers e fechar processos filhos sem travar).
- [ ] O touchpad às vezes trava e não dá tiro de verdade com a arma (mitigar perda de eventos de pointer/mouseup/touchend no gateway de input).
- [ ] NPC não responde... Parece que deu F no Ollama/Panteão (circuit breaker e fallback cognitivo para continuar gameplay mesmo com backend IA off).
- [ ] FPS fica muito alto, aí o roll parece ficar muito maior do que deveria (clamp estrito de deltaTime na física de movimento e roll desacoplado de framerate excessivo).

## 🎮 Novos Requisitos de UX, Controles e Interface
- [ ] Menu de alterar os keybinds no pause e no main menu (redefinição de teclas in-game).
- [ ] Suporte a controle (Gamepad API completa com mapeamento de analógicos, botões de ação e gatilhos).
- [ ] Mago: trigger rápido em círculo (radial spell wheel / menu radial) para quem não tem numpad ou está jogando no controle.
- [ ] Opção de escala de GUI e FOV (zoom do viewport/câmera) nas configurações de vídeo do jogo.
- [ ] Redesign estilizado do menu select no ESC do jogo (substituir o dropdown padrão branco nativo por componente glassmorphism consistente com a paleta V2). 


[CRASH REPORT]
Context: Unhandled Promise Rejection
Message: Configuração visual não encontrada para o mapa: cemii
Stack:
GameMap@http://localhost:5173/typescript/adapters/web/components/renderModule/scene/Map.ts:123:22
@http://localhost:5173/typescript/adapters/web/components/GameAdapter.ts:493:31

[CRASH REPORT]
Context: Unhandled Promise Rejection
Message: Configuração visual não encontrada para o mapa: alun
Stack:
GameMap@http://localhost:5173/typescript/adapters/web/components/renderModule/scene/Map.ts:123:22
@http://localhost:5173/typescript/adapters/web/components/GameAdapter.ts:493:31
