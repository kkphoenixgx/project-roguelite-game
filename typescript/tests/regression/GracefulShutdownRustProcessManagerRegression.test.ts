import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Regressão: Arquitetura de Graceful Shutdown e Gerenciamento de Processos Rust', () => {
    const rootDir = process.cwd();

    it('deve garantir que process_manager.rs implementa registro de subprocessos filhos e encerramento sem travamento', () => {
        const pmPath = path.resolve(rootDir, 'src-tauri/src/process_manager.rs');
        expect(fs.existsSync(pmPath)).toBe(true);

        const pmContent = fs.readFileSync(pmPath, 'utf-8');

        // Registro de processo filho do tipo CommandChild
        expect(pmContent).toContain('pub fn register_child(');
        expect(pmContent).toContain('child.pid()');

        // Função de kill direto sem subprocessos lentos
        expect(pmContent).toContain('pub fn kill_all_children()');
        expect(pmContent).toContain('child.kill()');

        // No Windows, encerra a árvore do processo com flags que suprimem terminal (CREATE_NO_WINDOW)
        expect(pmContent).toContain('0x08000000');
        expect(pmContent).toContain('taskkill');
        expect(pmContent).toContain('/T');
    });

    it('deve garantir que ollama_manager e panteao_manager registram seus sidecars no process_manager', () => {
        const ollamaManagerPath = path.resolve(rootDir, 'src-tauri/src/ollama_manager.rs');
        const panteaoManagerPath = path.resolve(rootDir, 'src-tauri/src/panteao_manager.rs');

        const ollamaContent = fs.readFileSync(ollamaManagerPath, 'utf-8');
        const panteaoContent = fs.readFileSync(panteaoManagerPath, 'utf-8');

        expect(ollamaContent).toContain('crate::process_manager::register_child("ollama", child)');
        expect(panteaoContent).toContain('crate::process_manager::register_child("panteao-engine", child)');
    });

    it('deve garantir que cleanup_zombie_processes em lib.rs usa process_manager e chamadas assíncronas (spawn) sem bloquear com output()', () => {
        const libPath = path.resolve(rootDir, 'src-tauri/src/lib.rs');
        const libContent = fs.readFileSync(libPath, 'utf-8');

        expect(libContent).toContain('pub mod process_manager;');
        expect(libContent).toContain('process_manager::kill_all_children();');

        // Não deve bloquear a thread principal usando .output() em taskkill ou killall
        const cleanupBlock = libContent.slice(
            libContent.indexOf('fn cleanup_zombie_processes()'),
            libContent.indexOf('fn is_no_gpu()')
        );
        expect(cleanupBlock).not.toContain('.output()');
        expect(cleanupBlock).toContain('.spawn()');
        // Suprime janela de console no Windows
        expect(cleanupBlock).toContain('0x08000000');
    });

    it('deve garantir que exit_game encerra processos e possui fallback de encerramento rápido para evitar congelamento', () => {
        const libPath = path.resolve(rootDir, 'src-tauri/src/lib.rs');
        const libContent = fs.readFileSync(libPath, 'utf-8');

        const exitBlock = libContent.slice(
            libContent.indexOf('fn exit_game('),
            libContent.indexOf('fn ensure_linux_desktop_icon()') !== -1 
                ? libContent.indexOf('fn ensure_linux_desktop_icon()') 
                : libContent.indexOf('pub fn run()')
        );

        expect(exitBlock).toContain('cleanup_zombie_processes();');
        expect(exitBlock).toContain('app.exit(0);');
        expect(exitBlock).toContain('std::process::exit(0);');
    });

    it('deve garantir que o ciclo de eventos do Tauri aciona cleanup_zombie_processes e fallback exit(0) em ExitRequested, Exit e CloseRequested', () => {
        const libPath = path.resolve(rootDir, 'src-tauri/src/lib.rs');
        const libContent = fs.readFileSync(libPath, 'utf-8');

        const runBlock = libContent.slice(libContent.indexOf('.run(|_app_handle, event|'));
        expect(runBlock).toMatch(/ExitRequested[\s\S]*?cleanup_zombie_processes[\s\S]*?std::process::exit\(0\)/);
        expect(runBlock).toMatch(/CloseRequested[\s\S]*?cleanup_zombie_processes[\s\S]*?std::process::exit\(0\)/);
    });

    it('deve garantir que rungame.xml do Windows Task Scheduler tem <Hidden>true</Hidden> e aponta para app.exe diretamente', () => {
        const xmlPath = path.resolve(rootDir, 'dist/tools/rungame.xml');
        expect(fs.existsSync(xmlPath)).toBe(true);

        const xmlContent = fs.readFileSync(xmlPath, 'utf-8');
        expect(xmlContent).toContain('<Hidden>true</Hidden>');
        expect(xmlContent).not.toContain('<Hidden>false</Hidden>');
        expect(xmlContent).toContain('app.exe');
        expect(xmlContent).not.toContain('launch.bat');
    });

    it('deve garantir que fetch_url_html em ollama_manager.rs executa curl_cmd com creation_flags(0x08000000) em todas as plataformas', () => {
        const ollamaManagerPath = path.resolve(rootDir, 'src-tauri/src/ollama_manager.rs');
        const ollamaContent = fs.readFileSync(ollamaManagerPath, 'utf-8');

        const fetchBlock = ollamaContent.slice(
            ollamaContent.indexOf('fn fetch_url_html('),
            ollamaContent.indexOf('let client = reqwest::blocking::Client::builder()')
        );

        expect(fetchBlock).toContain('curl_cmd.creation_flags(0x08000000)');
        expect(fetchBlock).not.toContain('#[cfg(not(target_os = "windows"))]');
    });
});
