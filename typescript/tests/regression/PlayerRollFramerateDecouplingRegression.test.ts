import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import Player from '../../domain/ObjectModule/Entities/Player/Player';
import Attributes from '../../domain/ObjectModule/Entities/Attributes';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';

describe('Regression Test: Blindagem contra Desalinhamento de Framerate no Roll (30Hz a 1000Hz)', () => {
  let eventManager: EventHandler;

  beforeEach(() => {
    eventManager = new EventHandler();
  });

  it('deve assegurar que o arquivo Player.ts possui 0 ocorrências de setTimeout', () => {
    const playerFile = path.resolve(process.cwd(), 'typescript/domain/ObjectModule/Entities/Player/Player.ts');
    const content = fs.readFileSync(playerFile, 'utf-8');

    expect(content.includes('setTimeout(')).toBe(false);
  });

  it('deve manter paridade estrita de deslocamento físico entre 30 FPS, 60 FPS, 144 FPS, 240 FPS e 1000 FPS', () => {
    const testCases = [
      { hz: 30, dt: 1 / 30, frames: 9 }, // 9 * 0.0333s = 0.30s
      { hz: 60, dt: 1 / 60, frames: 18 }, // 18 * 0.0166s = 0.30s
      { hz: 144, dt: 1 / 144, frames: 44 }, // 44 * 0.00694s ~= 0.30s
      { hz: 240, dt: 1 / 240, frames: 72 }, // 72 * 0.00416s = 0.30s
      { hz: 1000, dt: 1 / 1000, frames: 300 } // 300 * 0.001s = 0.30s
    ];

    const displacements: number[] = [];

    for (const tc of testCases) {
      const attributes = new Attributes(8, 1, 10, 10, 10, 10, 10, 10);
      const player = new Player(tc.hz, { x: 0, y: 0 }, attributes, eventManager);

      player.onRightAction();
      player.onShiftAction();

      for (let f = 0; f < tc.frames; f++) {
        player.update(tc.dt);
      }

      displacements.push(player.coordinates.x);
    }

    const baseDisplacement = displacements[1]!; // 60 FPS como base
    expect(baseDisplacement).toBeGreaterThan(45);

    for (let i = 0; i < testCases.length; i++) {
      const diff = Math.abs(displacements[i]! - baseDisplacement);
      expect(
        diff,
        `Divergência de deslocamento no roll entre 60Hz e ${testCases[i]!.hz}Hz: esperado < 2px, obtido delta de ${diff.toFixed(3)}px`
      ).toBeLessThan(2.0);
    }
  });
});
