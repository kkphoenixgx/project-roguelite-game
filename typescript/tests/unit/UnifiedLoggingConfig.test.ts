import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Unit Test: Governança do Sistema Unificado de Logs', () => {
    const rootDir = process.cwd();

    it('deve garantir que log_config.json possui logs de processo, stdout e stderr do Ollama ativados', () => {
        const configPath = path.join(rootDir, 'log_config.json');
        expect(fs.existsSync(configPath)).toBe(true);

        const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
        expect(config.show_ollama_process_logs).toBe(true);
        expect(config.show_ollama_stdout).toBe(true);
        expect(config.show_ollama_stderr).toBe(true);
        expect(config.enable_native_system_debug).toBe(true);
    });

    it('deve garantir que o backend Rust em lib.rs configura múltiplos destinos de log na pasta do jogo (exe_dir, Folder, Stdout)', () => {
        const libRsPath = path.join(rootDir, 'src-tauri', 'src', 'lib.rs');
        const content = fs.readFileSync(libRsPath, 'utf-8');

        expect(content).toContain('tauri_plugin_log::TargetKind::Stdout');
        expect(content).toContain('tauri_plugin_log::TargetKind::Folder');
        expect(content).toContain('exe_dir');
        expect(content).toContain('game.log');
    });

    it('deve garantir que o Logger frontend encaminha mensagens de inicialização para o backend Tauri', () => {
        const loggerPath = path.join(rootDir, 'typescript', 'adapters', 'web', 'shared', 'Logger.ts');
        const content = fs.readFileSync(loggerPath, 'utf-8');

        expect(content).toContain('sendToTauri');
        expect(content).toContain('sendToTauri(channel,');
    });
});
