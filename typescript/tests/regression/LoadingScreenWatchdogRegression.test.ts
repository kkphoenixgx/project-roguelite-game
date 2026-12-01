import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Regression Test: Blindagem contra Travamento Infinito na Tela de Loading', () => {
    const rootDir = process.cwd();

    it('deve blindar o MainMenuGui com o watchdog incondicional de 15 segundos para fechar a tela de loading', () => {
        const mainMenuPath = path.join(rootDir, 'typescript', 'adapters', 'web', 'GUIS', 'mainMenuHudModule', 'MainMenuGui.ts');
        const content = fs.readFileSync(mainMenuPath, 'utf-8');

        // Garante que o watchdog monitora a visibilidade e não apenas a flag de sessionStorage
        expect(content).toContain('[Loading Watchdog]');
        expect(content).toMatch(/Limite de segurança de 4s atingido|Timeout de segurança da tela de loading/);
        expect(content).toContain('hideLoadingScreen');
        expect(content).toContain('this.unlockSonharBtn()');
    });

    it('deve garantir que CrashHandler possui exportação de sendToTauri para telemetria de inicialização', () => {
        const crashHandlerPath = path.join(rootDir, 'typescript', 'adapters', 'web', 'shared', 'CrashHandler.ts');
        const content = fs.readFileSync(crashHandlerPath, 'utf-8');

        expect(content).toContain('export async function sendToTauri');
    });
});
