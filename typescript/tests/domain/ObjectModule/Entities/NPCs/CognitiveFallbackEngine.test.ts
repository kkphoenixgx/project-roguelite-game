import { describe, it, expect } from 'vitest';
import { CognitiveFallbackEngine } from '../../../../../domain/ObjectModule/Entities/NPCs/CognitiveFallbackEngine';

describe('CognitiveFallbackEngine Unit Tests', () => {
  const engine = new CognitiveFallbackEngine();

  it('deve gerar falas características de Molor em saudações e aproximação', () => {
    const speech = engine.getDialogueFallback('Diretor Molor', 'molor', 'molor', '[Aproximou-se para conversar]');
    expect(speech).toBeTruthy();
    expect(typeof speech).toBe('string');
    expect(speech.length).toBeGreaterThan(10);
  });

  it('deve gerar conselhos arcanos de Molor quando questionado sobre magia ou feitiços', () => {
    const speech = engine.getDialogueFallback('Diretor Molor', 'molor', 'molor', 'Pode me ensinar uma magia?');
    expect(speech).toMatch(/disciplina|mana|feitiço|éter|estudo/i);
  });

  it('deve orientar sobre combate quando questionado sobre perigos ou monstros', () => {
    const speech = engine.getDialogueFallback('Diretor Molor', 'molor', 'molor', 'Socorro, tem monstros perigosos aqui!');
    expect(speech).toMatch(/sombras|postura|barreiras|bravura|aberrações/i);
  });

  it('deve responder com a persona antiga de Candelion para o Rei Esqueleto', () => {
    const speech = engine.getDialogueFallback('Rei Esqueleto Candelion', 'candelion', 'candelion', 'Olá, quem é você?');
    expect(speech).toMatch(/reinado|terra|lápides|ossos|passos/i);
  });

  it('deve responder com o foco em translocação de Derocar', () => {
    const speech = engine.getDialogueFallback('Derocar', 'derocar', 'derocar', 'Olá amigo');
    expect(speech).toMatch(/translocação|teletransporte|mana|vórtice|equações/i);
  });

  it('deve gerar falas de fallback coerentes para NPCs genéricos', () => {
    const speech = engine.getDialogueFallback('Guarda da Cidade', 'guard_npc', 'guard', 'O que você faz aqui?');
    expect(speech).toBeTruthy();
    expect(typeof speech).toBe('string');
  });

  it('deve gerar coordenadas de patrulha casual próximas ao ponto de ancoragem', () => {
    const anchor = { x: 500, y: 500 };
    const current = { x: 510, y: 510 };
    const newDest = engine.getFallbackIdleMovement(current, anchor, 40);

    const dist = Math.hypot(newDest.x - anchor.x, newDest.y - anchor.y);
    expect(dist).toBeLessThanOrEqual(40);
    expect(dist).toBeGreaterThanOrEqual(15);
  });
});
