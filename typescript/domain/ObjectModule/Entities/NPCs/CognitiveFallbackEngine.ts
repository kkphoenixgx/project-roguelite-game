/**
 * @file CognitiveFallbackEngine.ts
 * Motor determinístico de fallback cognitivo para entidades e NPCs.
 * Fornece diálogos heurísticos ricos e movimentações de idle/patrulha quando os serviços
 * de IA generativa (Ollama) ou a engine BDI (Panteão) estiverem indisponíveis.
 */

export interface FallbackContext {
  hpPercent?: number;
  hasEnemiesNearby?: boolean;
}

export class CognitiveFallbackEngine {
  private static readonly MOLOR_APPROACH = [
    "Saudações, jovem mago. A Academia permanece sob constante vigília.",
    "Aproxime-se com calma. O éter nesta câmara reage a pensamentos precipitados.",
    "Os ventos mágicos estão agitados hoje. O que deseja consultar na Diretoria?"
  ];

  private static readonly MOLOR_MAGIC = [
    "A disciplina mágica exige paciência. Concentre sua mana antes de conjurar qualquer feitiço.",
    "Nenhum feitiço verdadeiro é conjurado sem intenção resoluta. Pratique seus fundamentos.",
    "O controle do éter não é uma dádiva, mas o fruto de mil noites de estudo silencioso."
  ];

  private static readonly MOLOR_DANGER = [
    "Mantenha a postura. As aberrações que cercam Vilgem não suportam uma mente focada.",
    "Se houver sombras nas redondezas, prepare suas barreiras arcanas e não hesite.",
    "A bravura sem discernimento arcano é apenas pressa para o túmulo. Fique atento."
  ];

  private static readonly MOLOR_LOCATION = [
    "Alvorada de Vilgem já foi o coração pulsante do conhecimento arcanum. Cabe a nós restaurá-la.",
    "A Academia resistiu às Eras do Silêncio e continuará de pé enquanto houver alunos dedicados."
  ];

  private static readonly MOLOR_DEFAULT = [
    "Minha atenção está dividida entre os pergaminhos da direção e as anomalias locais. Prossiga.",
    "Compreendo sua inquietude, mas nossos deveres nos chamam. Continue sua jornada.",
    "Que a luz do conhecimento guie seus passos nas trilhas perigosas além dos portões."
  ];

  private static readonly CANDELION_APPROACH = [
    "Mesmo sem trono de ouro, os ecos do meu reinado ainda ressoam sob a terra fria...",
    "Mais uma alma caminhando entre as lápides de Alvorada de Vilgem. O que busca, mortal?",
    "Ouço seus passos muito antes de sua sombra cruzar estas pedras antigas."
  ];

  private static readonly CANDELION_DANGER = [
    "A morte é apenas um longo descanso para aqueles que não têm mais nada a temer.",
    "Cuidado por onde pisa. Aqueles que caíram aqui nem sempre aceitam hóspedes gentis."
  ];

  private static readonly CANDELION_DEFAULT = [
    "As cinzas do passado guardam segredos que mentes jovens mal conseguem suportar.",
    "Minha coroa virou poeira, mas minha vontade permanece inquebrantável."
  ];

  private static readonly DEROCAR_APPROACH = [
    "Espere! Quase desestabilizou o vórtice de translocação dimensional!",
    "Minhas equações de teletransporte estão consumindo todo o meu foco no momento...",
    "Ah, é você. Preciso de concentração absoluta nas correntes de mana desta área."
  ];

  private static readonly DEROCAR_MAGIC = [
    "O teletransporte não é sobre correr rápido; é sobre dobrar a geometria do espaço!",
    "Se sentir um puxão gravitacional estranho, não se assuste: são apenas resíduos de éter."
  ];

  private static readonly DEROCAR_DEFAULT = [
    "Estou calibrando meus catalisadores mágicos. Fale comigo novamente em um instante.",
    "As anomalias de translocação aumentaram recentemente. Mantenha os olhos abertos."
  ];

  private static readonly GENERIC_APPROACH = [
    "Saudações, forasteiro. O dia hoje está pesado em Alvorada de Vilgem.",
    "Olá! Fico feliz em ver alguém amigável por estas paragens.",
    "Aproxime-se, que os ventos sejam brandos em seu caminho."
  ];

  private static readonly GENERIC_DANGER = [
    "Há criaturas espreitando nas sombras. Não abaixe a guarda!",
    "Ouvi ruídos estranhos vindos da vegetação... Fique sempre preparado para lutar."
  ];

  private static readonly GENERIC_MAGIC = [
    "A magia por aqui parece instável ultimamente. Use seus poderes com sabedoria.",
    "Dizem que os velhos pergaminhos guardam segredos capazes de virar o rumo desta batalha."
  ];

  private static readonly GENERIC_DEFAULT = [
    "O tempo corre ligeiro e os perigos não descansam. Cuide-se lá fora.",
    "Estou apenas refletindo sobre os acontecimentos recentes... Boa sorte em sua jornada.",
    "Continue firme. Cada passo nesta terra é uma vitória contra a escuridão."
  ];

  /**
   * Produz uma fala contextual para o NPC com base na persona, contexto e mensagem do jogador.
   */
  public getDialogueFallback(
    npcName: string,
    agentName: string,
    objectId: string,
    playerMessage: string,
    context?: FallbackContext
  ): string {
    const normalized = (playerMessage || '').toLowerCase().trim();
    const id = (agentName || objectId || '').toLowerCase();

    const isApproach = normalized === '[aproximou-se para conversar]' ||
      normalized.includes('olá') || normalized.includes('ola') ||
      normalized.includes('oi') || normalized.includes('bom dia') ||
      normalized.includes('boa tarde') || normalized.includes('boa noite');

    const isMagic = normalized.includes('magia') || normalized.includes('feitiço') ||
      normalized.includes('feitico') || normalized.includes('mana') ||
      normalized.includes('grimório') || normalized.includes('grimorio') ||
      normalized.includes('aprender') || normalized.includes('treino');

    const isDanger = normalized.includes('perigo') || normalized.includes('inimigo') ||
      normalized.includes('monstro') || normalized.includes('combate') ||
      normalized.includes('ajuda') || normalized.includes('socorro') ||
      Boolean(context?.hasEnemiesNearby);

    const isLocation = normalized.includes('academia') || normalized.includes('vilgem') ||
      normalized.includes('castelo') || normalized.includes('portal') ||
      normalized.includes('cidade') || normalized.includes('lugar');

    if (id.includes('molor')) {
      if (isApproach) return this.pickRandom(CognitiveFallbackEngine.MOLOR_APPROACH);
      if (isMagic) return this.pickRandom(CognitiveFallbackEngine.MOLOR_MAGIC);
      if (isDanger) return this.pickRandom(CognitiveFallbackEngine.MOLOR_DANGER);
      if (isLocation) return this.pickRandom(CognitiveFallbackEngine.MOLOR_LOCATION);
      return this.pickRandom(CognitiveFallbackEngine.MOLOR_DEFAULT);
    }

    if (id.includes('candelion')) {
      if (isApproach) return this.pickRandom(CognitiveFallbackEngine.CANDELION_APPROACH);
      if (isDanger) return this.pickRandom(CognitiveFallbackEngine.CANDELION_DANGER);
      return this.pickRandom(CognitiveFallbackEngine.CANDELION_DEFAULT);
    }

    if (id.includes('derocar')) {
      if (isApproach) return this.pickRandom(CognitiveFallbackEngine.DEROCAR_APPROACH);
      if (isMagic) return this.pickRandom(CognitiveFallbackEngine.DEROCAR_MAGIC);
      return this.pickRandom(CognitiveFallbackEngine.DEROCAR_DEFAULT);
    }

    // Fallback genérico para demais NPCs
    if (isApproach) return this.pickRandom(CognitiveFallbackEngine.GENERIC_APPROACH);
    if (isDanger) return this.pickRandom(CognitiveFallbackEngine.GENERIC_DANGER);
    if (isMagic) return this.pickRandom(CognitiveFallbackEngine.GENERIC_MAGIC);
    return this.pickRandom(CognitiveFallbackEngine.GENERIC_DEFAULT);
  }

  /**
   * Calcula um destino aleatório de patrulha casual próximo ao ponto inicial para manter o NPC vivo fisicamente.
   */
  public getFallbackIdleMovement(
    currentCoords: { x: number; y: number },
    anchorCoords: { x: number; y: number },
    maxRadius: number = 50
  ): { x: number; y: number } {
    const angle = Math.random() * Math.PI * 2;
    const distance = 15 + Math.random() * (maxRadius - 15);
    return {
      x: anchorCoords.x + Math.cos(angle) * distance,
      y: anchorCoords.y + Math.sin(angle) * distance
    };
  }

  private pickRandom(list: string[]): string {
    const idx = Math.floor(Math.random() * list.length);
    return list[idx] ?? (list[0] ?? '');
  }
}
