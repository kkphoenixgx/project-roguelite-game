import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import Molor from '../../domain/ObjectModule/Entities/NPCs/Molor';
import Attributes from '../../domain/ObjectModule/Entities/Attributes';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';

describe('Regressão: Pureza de Clean Architecture em CognitiveNPC (Zero setTimeout e Paridade de Framerate)', () => {
  it('1. Código de produção de CognitiveNPC.ts não deve conter setTimeout ou clearTimeout do host', () => {
    const npcFilePath = path.resolve(__dirname, '../../domain/ObjectModule/Entities/NPCs/CognitiveNPC.ts');
    const content = fs.readFileSync(npcFilePath, 'utf-8');
    const codeLines = content
      .split('\n')
      .filter((line) => {
        const trimmed = line.trim();
        return !trimmed.startsWith('//') && !trimmed.startsWith('*') && !trimmed.startsWith('/*');
      })
      .join('\n');

    expect(codeLines).not.toMatch(/\bsetTimeout\s*\(/);
    expect(codeLines).not.toMatch(/\bclearTimeout\s*\(/);
  });

  it('2. Timeout de diálogo de CognitiveNPC deve manter paridade exata entre 60Hz e 240Hz via safeDeltaTime', () => {
    const runDialogueTimeoutAtHz = (hz: number) => {
      const eventManager = new EventHandler();
      const attrs = new Attributes(8, 1, 10, 10, 10, 10, 10, 10);
      const npc = new Molor(501, { x: 100, y: 100 }, attrs, eventManager);
      vi.spyOn(npc as any, 'notificarBDI').mockResolvedValue(true);

      let fallbackTriggeredAtTick = -1;
      eventManager.on('npcDialog', () => {
        if (fallbackTriggeredAtTick === -1) {
          fallbackTriggeredAtTick = currentTick;
        }
      });

      npc.receiveMessage('Fale-me sobre o abismo.');

      const dt = 1 / hz;
      const totalSeconds = 5;
      const totalTicks = totalSeconds * hz;
      let currentTick = 0;

      for (let i = 1; i <= totalTicks; i++) {
        currentTick = i;
        npc.update(dt);
      }

      return fallbackTriggeredAtTick / hz;
    };

    const elapsed60Hz = runDialogueTimeoutAtHz(60);
    const elapsed240Hz = runDialogueTimeoutAtHz(240);

    // Ambos devem disparar o fallback exatamente em ~4.0 segundos (tolerância de 1 frame)
    expect(Math.abs(elapsed60Hz - 4.0)).toBeLessThanOrEqual(1 / 60 + 0.001);
    expect(Math.abs(elapsed240Hz - 4.0)).toBeLessThanOrEqual(1 / 240 + 0.001);
  });
});
