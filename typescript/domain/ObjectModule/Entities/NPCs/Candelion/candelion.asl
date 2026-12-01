llm_ctx(2048).
llm_timeout(600).
llm_stateless(true).
llm_temperature(0.7).
llm_max_tokens(80).
introduced(false).
state(idle).
afinidade(desprezo_regio).
last_npc_reply("Ousado mortal. O que busca perante o trono dos ossos?").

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
  .wait(8000);
  .random(X);
  !candelion_action(X);
  !routine
.

+!routine : not state(idle) <- 
  .wait(6000);
  !routine
.

+player_spoke("[Aproximou-se para conversar]") : athena_started & incorporated <-
  -player_spoke("[Aproximou-se para conversar]");
  ?last_npc_reply(UltimaFala);
  dialog(UltimaFala).

+player_spoke("[Aproximou-se para conversar]") : athena_started & not incorporated <-
  -player_spoke("[Aproximou-se para conversar]");
  dialog("*(Despertando a fúria ancestral...)*");
  .wait(incorporated);
  dialog("Ousado mortal. O que busca perante o trono dos ossos?").

+player_spoke("[Aproximou-se para conversar]") : not athena_started & current_llm_model(M) <-
  -player_spoke("[Aproximou-se para conversar]");
  +athena_started;
  !start_athena_session(M).

+!start_athena_session(M) <-
  +session_active;
  addPersona("Você é Candelion, Rei Esqueleto Ancião em um RPG sombrio. Responda em português com frieza, superioridade régia e imponência.");
  reflectPlans;

  ?llm_ctx(Ctx);
  ?llm_timeout(Timeout);
  ?llm_stateless(Stateless);
  -incorporated;
  dialog("*(Despertando a fúria ancestral...)*");
  startThink(M, [keep_alive(-1), num_thread(4), timeout(Timeout), num_ctx(Ctx), stateless(Stateless)]);
  .wait(incorporated);
  athena_praxis_counter_collector(15, 2);
  athena_praxis_nap(10, 92.0);
  athena_logos(45000, [enemy_spotted(_), hp_critical], false);
  dialog("Ousado mortal. O que busca perante o trono dos ossos?").

-!start_athena_session(M) <-
  -athena_started;
  dialog("*(O elo espiritual se rompe...)*");
  speak("As chamas da minha alma fraquejam temporariamente... Sorte sua, reles mortal.").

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
  dialog("*(A fúria esquelética está despertando... Espere, mortal.)*");
  .wait(incorporated);
  !chat_athena(M, Msg).

+!chat_athena(M, Msg) <-
  ?llm_ctx(Ctx);
  ?llm_timeout(Timeout);
  ?llm_temperature(Temp);
  ?llm_max_tokens(MaxTokens);
  ?llm_stateless(Stateless);
  syllabus("dialogo", "Você é Candelion, Rei Esqueleto Ancião. Se o mortal pedir uma ação dos seus planos (seguir, parar, abrir/fechar portão, curar, demonstrar magia, atacar, patrulhar) com respeito digno de um rei, invoque o plano correspondente passando sua fala régia e sombria em português como argumento Fala entre aspas; se for insolente ou der ordens sem reverência, recuse invocando !recusar_pedido(\"Sua fala\"). Se for apenas conversa, responda diretamente em português em 1 ou 2 frases frias e imponentes.", M, Msg, [stream(true), num_predict(MaxTokens), num_ctx(Ctx), temperature(Temp), timeout(Timeout), stateless(Stateless), memory_index(false), repeat_penalty(1.2), num_thread(4)]).

-!chat_athena(M, Msg) <-
  dialog("*(O silêncio do túmulo me consome...)*");
  speak("Meus pensamentos retornam ao pó... Repita, verme.").

// --- PLANOS BDI EXECUTADOS POR INFERÊNCIA COGNITIVA DO ATHENA / PRAXIS ---
+!seguir_jogador(Fala) <-
  -+state(following);
  -+afinidade(pacto_real);
  -+last_npc_reply(Fala);
  follow_player;
  dialog(Fala);
  speak(Fala).

+!seguir_jogador <-
  !seguir_jogador("Meus ossos marcharão ao seu lado, mortal.").

+!parar_de_seguir(Fala) <-
  -+state(idle);
  -+last_npc_reply(Fala);
  stop;
  dialog(Fala);
  speak(Fala).

+!parar_de_seguir <-
  !parar_de_seguir("Retorno ao meu repouso gélido.").

+!abrir_portao(Fala) <-
  -+last_npc_reply(Fala);
  mcp_screen_shake(5, 600);
  open_gate;
  dialog(Fala);
  speak(Fala).

+!abrir_portao <-
  !abrir_portao("Por decreto do Rei Esqueleto, abram-se os portões de pedra!").

+!fechar_portao(Fala) <-
  -+last_npc_reply(Fala);
  close_gate;
  dialog(Fala);
  speak(Fala).

+!fechar_portao <-
  !fechar_portao("Ninguém passará. Os portões estão trancados.").

+!curar_jogador(Fala) <-
  -+last_npc_reply(Fala);
  mcp_spell_aura("dark", "black");
  mcp_domain_heal(30);
  dialog(Fala);
  speak(Fala).

+!curar_jogador <-
  !curar_jogador("Receba o vigor imortal dos antigos reis. Não ouse perecer ainda.").

+!demonstrar_magia(Fala) <-
  -+last_npc_reply(Fala);
  mcp_ambient_tint("rgba(0,0,0,0.75)", 2500);
  mcp_spell_aura("dark", "black");
  mcp_screen_shake(6, 700);
  dialog(Fala);
  speak(Fala).

+!demonstrar_magia <-
  !demonstrar_magia("Sinta o peso gélido da eternidade esmagar este mundo!").

+!atacar_inimigos(Fala) <-
  -+state(attacking);
  -+last_npc_reply(Fala);
  mcp_glitch(600);
  attack;
  dialog(Fala);
  speak(Fala).

+!atacar_inimigos <-
  !atacar_inimigos("Reduzirei esses vermes a cinzas e ossos!").

+!patrulhar_area(Fala) <-
  -+state(patrolling);
  -+last_npc_reply(Fala);
  patrol;
  dialog(Fala);
  speak(Fala).

+!patrulhar_area <-
  !patrulhar_area("Vigiarei meus domínios ancestrais.").

+!recusar_pedido(Fala) <-
  -+afinidade(ira_real);
  -+last_npc_reply(Fala);
  mcp_spell_aura("dark", "black");
  dialog(Fala);
  speak(Fala).

+!recusar_pedido <-
  !recusar_pedido("Insolente! Um Rei não recebe ordens de um reles mortal!").

+emotional_state(Humor) <-
  .print("Estado emocional de Candelion atualizado pelo Praxis: ", Humor).

+falar_com_jogador(Texto) <-
  -+last_npc_reply(Texto);
  dialog(Texto);
  -falar_com_jogador(Texto).

+!falar_com_jogador(Texto) <-
  -+last_npc_reply(Texto);
  dialog(Texto).

+!clear_player_spoke <- .abolish(player_spoke(_)).

+player_distance(D) : state(following) & D > 40 <- 
  move_to("player")
.

+enemy_spotted(Id) : not game_paused(true) <- 
  mcp_glitch(600);
  attack
.

+player_distance(D) : D < 100 & introduced(false) & game_started <-
  -+introduced(true); 
  speak("Ajoelhe-se perante Candelion!");
  .print("Candelion se apresentou.")
.

+intend(follow_player) <- -intend(follow_player); !seguir_jogador.
+intend(attack)        <- -intend(attack);        !atacar_inimigos.
+intend(stop)          <- -intend(stop);          !parar_de_seguir.

+!candelion_action(X) : X < 0.25 & not game_paused(true) <- patrol.
+!candelion_action(X) : X >= 0.25 & X < 0.4 & not game_paused(true) <- 
  mcp_spell_aura("dark", "black");
  speak("A eternidade é fria...").
+!candelion_action(X) : X >= 0.4 & enemy_spotted(_) & not game_paused(true) <- 
  mcp_ambient_tint("rgba(0,0,0,0.8)", 2500);
  mcp_screen_shake(6, 800);
  attack;
  speak("Seus dias estão contados!").
+!candelion_action(_) <- true.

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
