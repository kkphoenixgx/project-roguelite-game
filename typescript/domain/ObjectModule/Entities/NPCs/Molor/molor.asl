llm_ctx(2048).
llm_timeout(600).
llm_stateless(true).
llm_temperature(0.7).
llm_max_tokens(80).
introduced(false).
state(idle).
afinidade(respeitosa).
last_npc_reply("Saudações, aprendiz. O que você busca aprender?").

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
  !molor_action(X);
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
  dialog("*(Organizando pensamentos arcanos...)*");
  .wait(incorporated);
  dialog("Saudações, aprendiz. O que você busca aprender?").

+player_spoke("[Aproximou-se para conversar]") : not athena_started & current_llm_model(M) <-
  -player_spoke("[Aproximou-se para conversar]");
  +athena_started;
  !start_athena_session(M).

+!start_athena_session(M) <-
  +session_active;
  addPersona("Você é Molor, Diretor sábio da Academia Mágica em um RPG de fantasia. Converse em português com dignidade arcana.");
  reflectPlans;

  ?llm_ctx(Ctx);
  ?llm_timeout(Timeout);
  ?llm_stateless(Stateless);
  -incorporated;
  dialog("*(Sintonizando essência mágica...)*");
  startThink(M, [keep_alive(-1), num_thread(4), timeout(Timeout), num_ctx(Ctx), stateless(Stateless)]);
  .wait(incorporated);
  athena_praxis_counter_collector(15, 2);
  athena_praxis_nap(10, 92.0);
  athena_logos(45000, [enemy_spotted(_), hp_critical], false);
  dialog("Saudações, aprendiz. O que você busca aprender?").

-!start_athena_session(M) <-
  -athena_started;
  dialog("*(O fluxo de mana foi severamente rompido...)*");
  speak("Minha conexão com a Teia Arcana foi interrompida bruscamente. O fluxo está obstruído.").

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
  dialog("*(Sintonizando memórias arcanas... Aguarde um instante.)*");
  .wait(incorporated);
  !chat_athena(M, Msg).

+!chat_athena(M, Msg) <-
  ?llm_ctx(Ctx);
  ?llm_timeout(Timeout);
  ?llm_temperature(Temp);
  ?llm_max_tokens(MaxTokens);
  ?llm_stateless(Stateless);
  syllabus("dialogo", "Você é Molor, Diretor sábio da Academia Mágica. Se o jogador pedir uma ação prevista nos seus planos (seguir, parar, curar, abrir/fechar portão, demonstrar magia, atacar, patrulhar) ou se você decidir recusar um pedido desrespeitoso (!recusar_pedido), invoque o plano correspondente passando sua fala sábia em português como argumento Fala entre aspas. Se for apenas conversa ou dúvida, responda diretamente em português em 1 ou 2 frases.", M, Msg, [stream(true), num_predict(MaxTokens), num_ctx(Ctx), temperature(Temp), timeout(Timeout), stateless(Stateless), memory_index(false), repeat_penalty(1.2), num_thread(4)]).

-!chat_athena(M, Msg) <-
  dialog("*(Fios da teia mental se embaraçam...)*");
  speak("A estática mágica impede minha clarividência. Reformule sua sentença, aprendiz.").

// --- PLANOS BDI EXECUTADOS POR INFERÊNCIA COGNITIVA DO ATHENA / PRAXIS ---
+!seguir_jogador(Fala) <-
  -+state(following);
  -+afinidade(aliado);
  -+last_npc_reply(Fala);
  follow_player;
  dialog(Fala);
  speak(Fala).

+!seguir_jogador <-
  !seguir_jogador("Com prazer, jovem axiomante. Mostre-me o caminho.").

+!parar_de_seguir(Fala) <-
  -+state(idle);
  -+last_npc_reply(Fala);
  stop;
  dialog(Fala);
  speak(Fala).

+!parar_de_seguir <-
  !parar_de_seguir("Permanecerei aqui meditando sobre os axiomas.").

+!curar_jogador(Fala) <-
  -+last_npc_reply(Fala);
  mcp_spell_aura("heal", "green");
  mcp_domain_heal(35);
  dialog(Fala);
  speak(Fala).

+!curar_jogador <-
  !curar_jogador("Que o fluxo primordial restaure a sua essência vital, aprendiz.").

+!abrir_portao(Fala) <-
  -+last_npc_reply(Fala);
  mcp_draw_rune("arcane", 400, 300, "gold");
  open_gate;
  dialog(Fala);
  speak(Fala).

+!abrir_portao <-
  !abrir_portao("Pelos selos da Academia, que os portões se abram!").

+!fechar_portao(Fala) <-
  -+last_npc_reply(Fala);
  close_gate;
  dialog(Fala);
  speak(Fala).

+!fechar_portao <-
  !fechar_portao("Os portões estão selados novamente.").

+!demonstrar_magia(Fala) <-
  -+last_npc_reply(Fala);
  mcp_draw_rune("arcane", 400, 300, "gold");
  mcp_spell_aura("wisdom", "blue");
  mcp_ambient_tint("rgba(255, 215, 0, 0.25)", 2000);
  dialog(Fala);
  speak(Fala).

+!demonstrar_magia <-
  !demonstrar_magia("Contemple a harmonia geométrica do éter puro!").

+!atacar_inimigos(Fala) <-
  -+state(attacking);
  -+last_npc_reply(Fala);
  mcp_domain_use_skill_on_target("m_t5_blackhole");
  attack;
  dialog(Fala);
  speak(Fala).

+!atacar_inimigos <-
  !atacar_inimigos("Criaturas das sombras, sucumbam perante o Eclipse Arcano!").

+!patrulhar_area(Fala) <-
  -+state(patrolling);
  -+last_npc_reply(Fala);
  patrol;
  dialog(Fala);
  speak(Fala).

+!patrulhar_area <-
  !patrulhar_area("Inspecionarei o perímetro em busca de anomalias arcanas.").

+!recusar_pedido(Fala) <-
  -+afinidade(baixa);
  -+last_npc_reply(Fala);
  dialog(Fala);
  speak(Fala).

+!recusar_pedido <-
  !recusar_pedido("A sabedoria arcana exige respeito e temperança, jovem aprendiz.").

+emotional_state(Humor) <-
  .print("Estado emocional de Molor atualizado pelo Praxis: ", Humor).

+falar_com_jogador(Texto) <-
  -+last_npc_reply(Texto);
  dialog(Texto);
  -falar_com_jogador(Texto).

+!falar_com_jogador(Texto) <-
  -+last_npc_reply(Texto);
  dialog(Texto).

+!clear_player_spoke <- .abolish(player_spoke(_)).

+player_distance(D) : state(following) & D > 60 <- 
  move_to("player")
.

+enemy_spotted(Id) : not game_paused(true) <- 
  mcp_domain_use_skill_on_target("m_t5_blackhole");
  attack
.

+player_distance(D) : D < 150 & introduced(false) & game_started <-
  -+introduced(true); 
  speak("Saudações. Sou Molor, Diretor da Academia Mágica.");
  .print("Molor se apresentou.")
.

+hp_percentage(HP) : HP < 25 & game_started <- 
  +hp_critical;
  speak("Sua essência vital está instável!")
.

+intend(follow_player) <- -intend(follow_player); !seguir_jogador.
+intend(attack)        <- -intend(attack);        !atacar_inimigos.
+intend(stop)          <- -intend(stop);          !parar_de_seguir.

// Rotina autônoma contextual: só usa feitiço destrutivo se houver inimigo avistado
+!molor_action(X) : X < 0.25 & not game_paused(true) <- patrol.
+!molor_action(X) : X >= 0.25 & X < 0.4 & not game_paused(true) <- 
  mcp_draw_rune("arcane", 400, 300, "gold");
  mcp_ambient_tint("rgba(255, 215, 0, 0.2)", 2000);
  speak("A magia flui através da disciplina e do estudo.").
+!molor_action(X) : X >= 0.4 & X < 0.55 & not game_paused(true) <- 
  mcp_spell_aura("wisdom", "blue");
  speak("Inspecionando as linhas de ley dos arredores..."); 
  patrol.
+!molor_action(X) : X >= 0.55 & enemy_spotted(_) & not game_paused(true) <- 
  mcp_draw_text("ECLIPSE ARCANO!", 400, 250, "purple", 30, 2000);
  mcp_flash_screen("white", 500);
  mcp_domain_use_skill_on_target("m_t5_blackhole");
  speak("Contemple o ápice da magia!").
+!molor_action(_) <- true.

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
