llm_ctx(2048).
llm_timeout(600).
llm_stateless(true).
llm_temperature(0.7).
llm_max_tokens(80).
introduced(false).
state(idle).
afinidade(amigavel).
last_npc_reply("Oh, um visitante! Olá! Como posso te ajudar?").

// Sincroniza crença do modelo evitando duplicatas
+current_llm_model(NewM) : current_llm_model(OldM) & NewM \== OldM <-
  -current_llm_model(OldM).

// Configurações cognitivas do Athena BDI: filtra via include_plans apenas as capacidades deliberativas com fala
athena_config(action_guard, false).
athena_config(auto_reflexion, true).
athena_config(include_plans, ["seguir_jogador(Fala)", "parar_de_seguir(Fala)", "curar_jogador(Fala)", "abrir_portao(Fala)", "fechar_portao(Fala)", "demonstrar_magia(Fala)", "atacar_inimigos(Fala)", "patrulhar_area(Fala)", "recusar_pedido(Fala)"]).

!start.

+!start <- .wait(game_started); !routine.

+!routine : state(idle) <- 
  .wait(7000);
  .random(X);
  !molin_action(X);
  !routine
.

+!routine : not state(idle) <- 
  .wait(5000);
  !routine
.

+player_spoke("[Aproximou-se para conversar]") : athena_started & incorporated <-
  -player_spoke("[Aproximou-se para conversar]");
  ?last_npc_reply(UltimaFala);
  dialog(UltimaFala).

+player_spoke("[Aproximou-se para conversar]") : athena_started & not incorporated <-
  -player_spoke("[Aproximou-se para conversar]");
  dialog("*(Sincronizando com a floresta...)*");
  .wait(incorporated);
  dialog("Oh, um visitante! Olá! Como posso te ajudar?").

+player_spoke("[Aproximou-se para conversar]") : not athena_started & current_llm_model(M) <-
  -player_spoke("[Aproximou-se para conversar]");
  +athena_started;
  !start_athena_session(M).

+!start_athena_session(M) <-
  +session_active;
  addPersona("Você é Molin, criatura fofa, gentil e curandeira da floresta em um RPG. Responda com doçura e simpatia em português.");
  reflectPlans;

  ?llm_ctx(Ctx);
  ?llm_timeout(Timeout);
  ?llm_stateless(Stateless);
  -incorporated;
  dialog("*(Sincronizando com a floresta...)*");
  startThink(M, [keep_alive(-1), num_thread(4), timeout(Timeout), num_ctx(Ctx), stateless(Stateless)]);
  .wait(incorporated);
  athena_praxis_counter_collector(15, 2);
  athena_praxis_nap(10, 92.0);
  athena_logos(45000, [enemy_spotted(_), hp_critical], false);
  dialog("Oh, um visitante! Olá! Como posso te ajudar?").

-!start_athena_session(M) <-
  -athena_started;
  dialog("*(Zzz... Ronc... A ligação caiu...)*");
  speak("Ahhh, acho que bebi muita poção de inteligência de uma vez... Dói a cabeça.").

// Entrada da percepção de fala do jogador (pura cognição semântica BDI)
+player_spoke(Msg) : athena_started & incorporated & current_llm_model(M) <- 
  -player_spoke(Msg);
  !chat_athena(M, Msg).

+player_spoke(Msg) : not athena_started & current_llm_model(M) <-
  -player_spoke(Msg);
  +athena_started;
  !start_athena_session(M);
  !chat_athena(M, Msg).

+player_spoke(Msg) : athena_started & not incorporated & current_llm_model(M) <- 
  -player_spoke(Msg);
  dialog("*(Piscando os olhinhos enquanto a floresta me responde...)*");
  .wait(incorporated);
  !chat_athena(M, Msg).

+!chat_athena(M, Msg) <-
  ?llm_ctx(Ctx);
  ?llm_timeout(Timeout);
  ?llm_temperature(Temp);
  ?llm_max_tokens(MaxTokens);
  ?llm_stateless(Stateless);
  syllabus("dialogo", "Você é Molin, criatura fofa e curandeira da floresta. Se o jogador pedir uma ação prevista nos seus planos (seguir, parar, curar, abrir/fechar portão, demonstrar magia, atacar, patrulhar) ou se tratar você com maldade (!recusar_pedido), invoque o plano correspondente passando sua fala fofa em português como argumento Fala entre aspas. Se for apenas conversa ou carinho, responda diretamente em português com 1 frase fofa.", M, Msg, [stream(true), num_predict(MaxTokens), num_ctx(Ctx), temperature(Temp), timeout(Timeout), stateless(Stateless), memory_index(false), repeat_penalty(1.2), num_thread(4)]).

-!chat_athena(M, Msg) <-
  dialog("*(Zzz... O quê?)*");
  speak("Deu branco total, acho que vou tirar uma soneca aqui mesmo.").

// --- PLANOS BDI EXECUTADOS POR INFERÊNCIA COGNITIVA DO ATHENA / PRAXIS ---
+!seguir_jogador(Fala) <-
  -+state(following);
  -+afinidade(melhor_amigo);
  -+last_npc_reply(Fala);
  follow_player;
  dialog(Fala);
  speak(Fala).

+!seguir_jogador <-
  !seguir_jogador("Eba! Vou passear com você pela floresta!").

+!parar_de_seguir(Fala) <-
  -+state(idle);
  -+last_npc_reply(Fala);
  stop;
  dialog(Fala);
  speak(Fala).

+!parar_de_seguir <-
  !parar_de_seguir("Tudo bem, vou descansar aqui entre as plantinhas.").

+!curar_jogador(Fala) <-
  -+last_npc_reply(Fala);
  mcp_spell_aura("heal", "green");
  mcp_domain_heal(30);
  dialog(Fala);
  speak(Fala).

+!curar_jogador <-
  !curar_jogador("Aqui! As sementes luminosas da floresta vão curar seus machucados!").

+!abrir_portao(Fala) <-
  -+last_npc_reply(Fala);
  open_gate;
  dialog(Fala);
  speak(Fala).

+!abrir_portao <-
  !abrir_portao("Prontinho, empurrei o portão com minhas raízes!").

+!fechar_portao(Fala) <-
  -+last_npc_reply(Fala);
  close_gate;
  dialog(Fala);
  speak(Fala).

+!fechar_portao <-
  !fechar_portao("Fechei o portão para nenhum monstro entrar!").

+!demonstrar_magia(Fala) <-
  -+last_npc_reply(Fala);
  mcp_draw_rune("star", 400, 300, "green");
  mcp_spell_aura("heal", "green");
  dialog(Fala);
  speak(Fala).

+!demonstrar_magia <-
  !demonstrar_magia("Olhe como as estrelinhas da floresta brilham!").

+!atacar_inimigos(Fala) <-
  -+state(attacking);
  -+last_npc_reply(Fala);
  mcp_spell_aura("heal", "green");
  attack;
  dialog(Fala);
  speak(Fala).

+!atacar_inimigos <-
  !atacar_inimigos("Saiam de perto dos meus amigos e das minhas flores!").

+!patrulhar_area(Fala) <-
  -+state(patrolling);
  -+last_npc_reply(Fala);
  patrol;
  dialog(Fala);
  speak(Fala).

+!patrulhar_area <-
  !patrulhar_area("Vou dar uma voltinha para procurar frutinhas e flores!").

+!recusar_pedido(Fala) <-
  -+afinidade(assustada);
  -+last_npc_reply(Fala);
  dialog(Fala);
  speak(Fala).

+!recusar_pedido <-
  !recusar_pedido("Por que você está sendo malvado comigo? Assim eu fico com medo...").

+emotional_state(Humor) <-
  .print("Estado emocional de Molin atualizado pelo Praxis: ", Humor).

+falar_com_jogador(Texto) <-
  -+last_npc_reply(Texto);
  dialog(Texto);
  -falar_com_jogador(Texto).

+!falar_com_jogador(Texto) <-
  -+last_npc_reply(Texto);
  dialog(Texto).

+!clear_player_spoke <- .abolish(player_spoke(_)).

+player_distance(D) : state(following) & D > 30 <- 
  move_to("player")
.

+enemy_spotted(Id) : not game_paused(true) <- 
  mcp_spell_aura("heal", "green");
  attack
.

+player_distance(D) : D < 80 & introduced(false) & game_started <-
  -+introduced(true); 
  speak("Muuuu-ito prazer. Eu sou Molin.");
  .print("Molin se apresentou.")
.

+hp_percentage(HP) : HP < 20 & game_started <- 
  +hp_critical;
  mcp_spell_aura("heal", "green");
  mcp_domain_heal(15);
  speak("Você precisa de ervas curativas urgentes!")
.

+item_picked_up(Item) : game_started <- 
  speak("Que achado legal! Mas a grama ainda é mais gostosa.")
.

+intend(follow_player) <- -intend(follow_player); !seguir_jogador.
+intend(attack)        <- -intend(attack);        !atacar_inimigos.
+intend(stop)          <- -intend(stop);          !parar_de_seguir.

+!molin_action(X) : X < 0.3 & not game_paused(true) <- patrol.
+!molin_action(X) : X >= 0.3 & X < 0.45 & not game_paused(true) <- 
  mcp_draw_rune("star", 400, 300, "green");
  speak("Olha que flor bonita! Zzz...").
+!molin_action(X) : X >= 0.45 & X < 0.6 & not game_paused(true) <- 
  mcp_spell_aura("heal", "green");
  stop; 
  speak("Acho que vou tirar uma soneca aqui mesmo.").
+!molin_action(_) <- true.

+~game_paused(true) <-
  .abolish(game_paused(true));
  .abolish(~game_paused(true)).

+player_distance(D) : D > 150 & athena_started & session_active <- 
  -session_active;
  clear_session; 
  .print("O jogador se afastou. Memória episódica apagada para economizar tokens.")
.

+player_distance(D) : D <= 150 & athena_started & not session_active <-
  +session_active
.

+!update_settings(Ctx, Timeout, Stateless, Temp, MaxTokens) <-
  -+llm_ctx(Ctx);
  -+llm_timeout(Timeout);
  -+llm_stateless(Stateless);
  -+llm_temperature(Temp);
  -+llm_max_tokens(MaxTokens).

+!update_settings(Ctx, Timeout, Stateless) <-
  -+llm_ctx(Ctx);
  -+llm_timeout(Timeout);
  -+llm_stateless(Stateless).
