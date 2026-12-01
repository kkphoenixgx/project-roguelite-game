import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Regression Test: Blindagem do Ambiente Docker e Testabilidade com IA', () => {
    const rootDir = process.cwd();

    it('deve assegurar que package.json preserva os scripts de build, preview e comandos docker', () => {
        const pkgPath = path.join(rootDir, 'package.json');
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

        expect(pkg.scripts).toBeDefined();
        // Preserva compilação do build de produção
        expect(pkg.scripts.build).toBe('vite build');
        expect(pkg.scripts.preview).toBe('vite preview');

        // Preserva scripts de orquestração docker para automação
        expect(pkg.scripts['docker:build']).toBeDefined();
        expect(pkg.scripts['docker:run']).toBeDefined();
        expect(pkg.scripts['docker:stop']).toBeDefined();
        expect(pkg.scripts['docker:compose:up']).toBeDefined();
        expect(pkg.scripts['docker:compose:down']).toBeDefined();
        expect(pkg.scripts['docker:test:ai']).toBeDefined();
    });

    it('deve assegurar que .dockerignore ignora pastas pesadas evitando builds lentas e vazamento', () => {
        const dockerignorePath = path.join(rootDir, '.dockerignore');
        expect(fs.existsSync(dockerignorePath)).toBe(true);

        const content = fs.readFileSync(dockerignorePath, 'utf-8');
        expect(content).toContain('node_modules');
        expect(content).toContain('.git');
        expect(content).toContain('src-tauri/target');
    });

    it('deve assegurar que o entrypoint do container não desative flags essenciais de aceleração software', () => {
        const entrypointPath = path.join(rootDir, 'docker', 'entrypoint.sh');
        const content = fs.readFileSync(entrypointPath, 'utf-8');

        // Flags críticas para Chromium não falhar em containers headless
        expect(content).toContain('--no-sandbox');
        expect(content).toContain('--disable-dev-shm-usage');
        expect(content).toContain('--enable-webgl');
        expect(content).toContain('--ignore-gpu-blocklist');
        expect(content).toContain('--use-gl=angle');
        expect(content).toContain('--use-angle=swiftshader');
    });

    it('deve garantir que a documentação completa de suporte a Windows, Mac e Linux esteja presente', () => {
        const docPath = path.join(rootDir, 'docs', 'DOCKER_AI_TESTING.md');
        expect(fs.existsSync(docPath)).toBe(true);

        const docContent = fs.readFileSync(docPath, 'utf-8');
        expect(docContent).toContain('Windows');
        expect(docContent).toContain('macOS');
        expect(docContent).toContain('Linux');
        expect(docContent).toContain('BUILDADA');
        expect(docContent).toContain('8080');
        expect(docContent).toContain('6080');
        expect(docContent).toContain('9222');
    });
});
