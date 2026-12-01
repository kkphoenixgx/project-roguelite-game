// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CollisionAdapter } from '../../domain/ports/CollisionAdapter';
import { AutoSaveService } from '../../domain/services/AutoSaveService';
import DomainFacade from '../../domain/DomainFacade';
import { EventHandler } from '../../domain/eventDispacher/eventDispacher';

describe('Unit Test: Graceful Shutdown & Desalocação de Workers', () => {
    let mockWorker: {
        postMessage: ReturnType<typeof vi.fn>;
        terminate: ReturnType<typeof vi.fn>;
        onmessage: any;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        mockWorker = {
            postMessage: vi.fn(),
            terminate: vi.fn(),
            onmessage: null
        };
        vi.stubGlobal('Worker', class MockWorker {
            postMessage = mockWorker.postMessage;
            terminate = mockWorker.terminate;
            onmessage = null;
        });
    });

    it('CollisionAdapter: destroy() deve desalocar o Web Worker chamando terminate() e remover o listener beforeunload', () => {
        const removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
        const adapter = new CollisionAdapter();

        expect(mockWorker.terminate).not.toHaveBeenCalled();

        adapter.destroy();

        expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
        expect(removeEventListenerSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function));

        // Chamadas subsequentes não devem crashar nem postar mensagens no worker morto
        const dummyCb = vi.fn();
        adapter.checkCollisions(new Float32Array(0), 0, { x: 0, y: 0, width: 100, height: 100 }, dummyCb);
        expect(mockWorker.postMessage).not.toHaveBeenCalled();
        expect(dummyCb).toHaveBeenCalledWith(expect.any(Int32Array));
    });

    it('CollisionAdapter: evento beforeunload deve acionar automaticamente destroy()', () => {
        const adapter = new CollisionAdapter();
        const destroySpy = vi.spyOn(adapter, 'destroy');

        window.dispatchEvent(new Event('beforeunload'));

        expect(destroySpy).toHaveBeenCalledTimes(1);
        expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
    });

    it('AutoSaveService: destroy() deve cancelar timers de debounce pendentes', async () => {
        const eventBus = new EventHandler();
        const mockRepo = { saveSlot: vi.fn().mockResolvedValue(undefined) };
        const mockLogger = { log: vi.fn() };
        const mockStateProvider = vi.fn().mockReturnValue({ playerState: {} });

        const autoSave = new AutoSaveService(
            eventBus,
            mockRepo as any,
            mockLogger as any,
            mockStateProvider,
            { debounceMs: 500 }
        );

        // Agenda save com debounce
        autoSave.scheduleAutoSave('test_debounce', false);
        expect((autoSave as any).debounceTimer).not.toBeNull();

        // Destrói antes do timer expirar
        autoSave.destroy();
        expect((autoSave as any).debounceTimer).toBeNull();
        expect((autoSave as any).pendingSaveReason).toBeNull();
    });

    it('DomainFacade: destroy() deve orquestrar a desalocação do CollisionService e AutoSaveService', () => {
        const eventBus = new EventHandler();
        const mockLogger = { log: vi.fn() };
        const collisionAdapter = new CollisionAdapter();
        const destroyWorkerSpy = vi.spyOn(collisionAdapter, 'destroy');

        const domain = new DomainFacade(
            { player: { id: 1, level: 1, initialPos: { x: 0, y: 0 } } },
            mockLogger as any,
            eventBus,
            collisionAdapter
        );

        const destroyAutoSaveSpy = vi.spyOn(domain.autoSaveService, 'destroy');

        domain.destroy();

        expect(destroyWorkerSpy).toHaveBeenCalledTimes(1);
        expect(destroyAutoSaveSpy).toHaveBeenCalledTimes(1);
        expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
    });
});
