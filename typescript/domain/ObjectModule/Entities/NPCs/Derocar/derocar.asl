llm_ctx(2048).
llm_timeout(600).
llm_stateless(true).
llm_temperature(0.7).
llm_max_tokens(80).
introduced(false).
state(idle).
afinidade(esnobe).
last_npc_reply("O que você quer? Seja breve, estou ocupado com feitiços reais.").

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
  !derocar_action(X);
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
  dialog("*(Consultando grimórios arcanos...)*");
  .wait(incorporated);
  dialog("O que você quer? Seja breve, estou ocupado com feitiços reais.").

+player_spoke("[Aproximou-se para conversar]") : not athena_started & current_llm_model(M) <-
  -player_spoke("[Aproximou-se para conversar]");
  +athena_started;
  !start_athena_session(M).

+!start_athena_session(M) <-
  +session_active;
  addPersona("Você é Derocar, prodígio arrogante da Academia Mágica em um RPG. Responda em português com superioridade esnobe e sarcasmo.");
  reflectPlans;

  ?llm_ctx(Ctx);
  ?llm_timeout(Timeout);
  ?llm_stateless(Stateless);
  -incorporated;
  dialog("*(Consultando grimórios arcanos...)*");
  startThink(M, [keep_alive(-1), num_thread(4), timeout(Timeout), num_ctx(Ctx), stateless(Stateless)]);
  .wait(incorporated);
  athena_praxis_counter_collector(15, 2);
  athena_praxis_nap(10, 92.0);
  athena_logos(45000, [enemy_spotted(_), hp_critical], false);
  dialog("O que você quer? Seja breve, estou ocupado com feitiços reais.").

-!start_athena_session(M) <-
  -athena_started;
  dialog("*(Sinto uma dor de cabeça esmagadora...)*");
  speak("Eu... eu perdi a concentração. Maldita magia amadora, não olhe para mim!").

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
  dialog("*(Meu intelecto está sendo carregado... Não me apresse!)*");
  .wait(incorporated);
  !chat_athena(M, Msg).

+!chat_athena(M, Msg) <-
  ?llm_ctx(Ctx);
  ?llm_timeout(Timeout);
  ?llm_temperature(Temp);
  ?llm_max_tokens(MaxTokens);
  ?llm_stateless(Stateless);
  syllabus("dialogo", "Você é Derocar, prodígio arrogante da Academia Mágica. Se o jogador pedir uma ação dos seus planos (seguir, parar, demonstrar magia, curar, abrir/fechar portão, atacar, patrulhar) reconhecendo seu talento superior, invoque o plano correspondente passando sua fala sarcástica em português como argumento Fala entre aspas; se tentar mandar em você como se fosse um subordinado, recuse invocando !recusar_pedido(\"Sua fala\"). Se for apenas conversa, responda diretamente em português em 1 ou 2 frases esnobes.", M, Msg, [stream(true), num_predict(MaxTokens), num_ctx(Ctx), temperature(Temp), timeout(Timeout), stateless(Stateless), memory_index(false), repeat_penalty(1.2), num_thread(4)]).

-!chat_athena(M, Msg) <-
  dialog("*(O feitiço falhou e a mente apagou...)*");
  speak("O quê?! Não, eu não perdi o raciocínio, você que me distraiu!").

// --- PLANOS BDI EXECUTADOS POR INFERÊNCIA COGNITIVA DO ATHENA / PRAXIS ---
+!seguir_jogador(Fala) <-
  -+state(following);
  -+afinidade(rival_aliado);
  -+last_npc_reply(Fala);
  follow_player;
  dialog(Fala);
  speak(Fala).

+!seguir_jogador <-
  !seguir_jogador("Hmph, tente não ficar para trás. Só vou porque você claramente precisa de mim.").

+!parar_de_seguir(Fala) <-
  -+state(idle);
  -+last_npc_reply(Fala);
  stop;
  dialog(Fala);
  speak(Fala).

+!parar_de_seguir <-
  !parar_de_seguir("Ótimo, assim você não atrapalha minhas conjurações avançadas.").

+!demonstrar_magia(Fala) <-
  -+last_npc_reply(Fala);
  mcp_draw_rune("pentagram", 400, 300, "purple");
  mcp_spell_aura("fire", "red");
  mcp_domain_use_skill_on_target("m_t4_teleport");
  dialog(Fala);
  speak(Fala).

+!demonstrar_magia <-
  !demonstrar_magia("Observe e aprenda como um verdadeiro prodígio dobra o espaço!").

+!curar_jogador(Fala) <-
  -+last_npc_reply(Fala);
  mcp_spell_aura("heal", "green");
  mcp_domain_heal(25);
  dialog(Fala);
  speak(Fala).

+!curar_jogador <-
  !curar_jogador("Tsc, que patético se machucar assim. Tome logo essa restauração arcana.").

+!abrir_portao(Fala) <-
  -+last_npc_reply(Fala);
  open_gate;
  dialog(Fala);
  speak(Fala).

+!abrir_portao <-
  !abrir_portao("Até uma criança abriria essa trava mágica. Pronto, pode passar.").

+!fechar_portao(Fala) <-
  -+last_npc_reply(Fala);
  close_gate;
  dialog(Fala);
  speak(Fala).

+!fechar_portao <-
  !fechar_portao("Trancado. Agora vê se não me pede trabalho braçal de novo.").

+!atacar_inimigos(Fala) <-
  -+state(attacking);
  -+last_npc_reply(Fala);
  mcp_domain_use_skill_on_target("m_t4_teleport");
  attack;
  dialog(Fala);
  speak(Fala).

+!atacar_inimigos <-
  !atacar_inimigos("Saia da frente, amador! Vou mostrar como se elimina essas aberrações!").

+!patrulhar_area(Fala) <-
  -+state(patrolling);
  -+last_npc_reply(Fala);
  patrol;
  dialog(Fala);
  speak(Fala).

+!patrulhar_area <-
  !patrulhar_area("Vou caminhar um pouco, o ar perto de iniciantes me dá tédio.").

+!recusar_pedido(Fala) <-
  -+afinidade(irritado);
  -+last_npc_reply(Fala);
  mcp_spell_aura("fire", "red");
  dialog(Fala);
  speak(Fala).

+!recusar_pedido <-
  !recusar_pedido("Quem você pensa que é para me dar ordens, iniciante?! Faça você mesmo!").

+emotional_state(Humor) <-
  .print("Estado emocional de Derocar atualizado pelo Praxis: ", Humor).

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
  mcp_domain_use_skill_on_target("m_t4_teleport");
  attack
.

+player_distance(D) : D < 100 & introduced(false) & game_started <-
  -+introduced(true); 
  speak("Olhe por onde anda! Eu sou Derocar, o melhor da academia.");
  .print("Derocar se apresentou.")
.

+hp_percentage(HP) : HP < 40 & game_started <- 
  +hp_critical;
  speak("Fraco! Nem consegue se proteger direito.")
.

+item_picked_up(Item) : game_started <- 
  speak("Não sei por que você pega essas porcarias. Eu crio coisas melhores.")
.

+intend(follow_player) <- -intend(follow_player); !seguir_jogador.
+intend(attack)        <- -intend(attack);        !atacar_inimigos.
+intend(stop)          <- -intend(stop);          !parar_de_seguir.

+!derocar_action(X) : X < 0.3 & not game_paused(true) <- patrol.
+!derocar_action(X) : X >= 0.3 & X < 0.45 & not game_paused(true) <- 
  mcp_spell_aura("fire", "red");
  speak("Minha magia é suprema, vocês não entenderiam.").
+!derocar_action(X) : X >= 0.45 & enemy_spotted(_) & not game_paused(true) <- 
  mcp_draw_rune("pentagram", 400, 300, "purple");
  mcp_screen_shake(8, 500);
  mcp_draw_text("TELEPORT!", 400, 250, "purple", 30, 2000);
  mcp_domain_use_skill_on_target("m_t4_teleport");
  speak("Testando feitiços destrutivos... não atrapalhe!").
+!derocar_action(_) <- true.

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
