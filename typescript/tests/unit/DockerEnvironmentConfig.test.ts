import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Unit Test: Configuração e Integridade do Ambiente Docker para Testes', () => {
    const rootDir = process.cwd();

    it('deve conter o Dockerfile multi-stage com compilação da build de produção', () => {
        const dockerfilePath = path.join(rootDir, 'docker', 'Dockerfile');
        expect(fs.existsSync(dockerfilePath)).toBe(true);

        const dockerfile = fs.readFileSync(dockerfilePath, 'utf-8');
        expect(dockerfile).toContain('FROM node:22-bookworm-slim AS builder');
        expect(dockerfile).toContain('RUN npx vite build');
        expect(dockerfile).toContain('FROM debian:bookworm-slim AS runner');
        expect(dockerfile).toContain('COPY --from=builder /app/dist /var/www/game/dist');
        expect(dockerfile).toContain('EXPOSE 8080 6080 9222');
        expect(dockerfile).toContain('xvfb');
        expect(dockerfile).toContain('fluxbox');
        expect(dockerfile).toContain('chromium');
        expect(dockerfile).toContain('novnc');
    });

    it('deve conter configuração Nginx adequada para SPA e health check na porta 8080', () => {
        const nginxConfPath = path.join(rootDir, 'docker', 'nginx.conf');
        expect(fs.existsSync(nginxConfPath)).toBe(true);

        const nginxConf = fs.readFileSync(nginxConfPath, 'utf-8');
        expect(nginxConf).toContain('listen 8080 default_server;');
        expect(nginxConf).toContain('root /var/www/game/dist;');
        expect(nginxConf).toContain('try_files $uri $uri/ /index.html;');
        expect(nginxConf).toContain('location /healthz');
        expect(nginxConf).toContain('listen 9222 default_server;');
        expect(nginxConf).toContain('proxy_pass http://127.0.0.1:9223;');
    });

    it('deve conter entrypoint.sh executável com inicialização de Xvfb, noVNC e Chromium com CDP', () => {
        const entrypointPath = path.join(rootDir, 'docker', 'entrypoint.sh');
        expect(fs.existsSync(entrypointPath)).toBe(true);

        const entrypoint = fs.readFileSync(entrypointPath, 'utf-8');
        expect(entrypoint).toContain('Xvfb');
        expect(entrypoint).toContain('fluxbox &');
        expect(entrypoint).toContain('x11vnc');
        expect(entrypoint).toContain('websockify');
        expect(entrypoint).toContain('--remote-debugging-port=9223');
        expect(entrypoint).toContain('--remote-debugging-address=0.0.0.0');
        expect(entrypoint).toContain('--remote-allow-origins=*');
    });

    it('deve conter docker-compose.yml mapeando as portas 8080, 6080 e 9222 com shm_size de 1gb', () => {
        const composePath = path.join(rootDir, 'docker', 'docker-compose.yml');
        expect(fs.existsSync(composePath)).toBe(true);

        const compose = fs.readFileSync(composePath, 'utf-8');
        expect(compose).toContain('"8080:8080"');
        expect(compose).toContain('"6080:6080"');
        expect(compose).toContain('"9222:9222"');
        expect(compose).toContain('shm_size: "1gb"');
    });

    it('deve conter scripts/ai-game-tester.js válido com lógica de conexão CDP', () => {
        const scriptPath = path.join(rootDir, 'scripts', 'ai-game-tester.js');
        expect(fs.existsSync(scriptPath)).toBe(true);

        const scriptContent = fs.readFileSync(scriptPath, 'utf-8');
        expect(scriptContent).toContain('SimpleCdpClient');
        expect(scriptContent).toContain('waitForCdp');
        expect(scriptContent).toContain('Runtime.evaluate');
        expect(scriptContent).toContain('Page.captureScreenshot');
        expect(scriptContent).toContain('Input.dispatchKeyEvent');
    });
});
