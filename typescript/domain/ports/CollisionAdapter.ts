import type { ICollisionService } from "./ICollisionService";

export class CollisionAdapter implements ICollisionService {
    private worker: Worker | null = null;
    private isChecking: boolean = false;
    private currentCallback: ((result: Int32Array) => void) | null = null;
    private unloadListener: (() => void) | null = null;

    constructor() {
        this.worker = new Worker(new URL('../ObjectModule/Collision.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (event: MessageEvent<Int32Array>) => {
            this.isChecking = false;
            if (this.currentCallback) this.currentCallback(event.data);
        };

        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            this.unloadListener = () => this.destroy();
            window.addEventListener('beforeunload', this.unloadListener);
        }
    }

    public checkCollisions(hitboxData: Float32Array, bufferLength: number, worldBounds: { x: number, y: number, width: number, height: number }, callback: (result: Int32Array) => void): void {
        if (!this.worker || this.isChecking) { callback(new Int32Array(0)); return; }
        this.isChecking = true;
        this.currentCallback = callback;
        this.worker.postMessage({ hitboxData, bufferLength, worldBounds });
    }

    /**
     * Desaloca o Web Worker dedicado de colisão e desvincula os listeners de ciclo de vida.
     */
    public destroy(): void {
        if (this.unloadListener && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('beforeunload', this.unloadListener);
            this.unloadListener = null;
        }
        if (this.worker) {
            try {
                this.worker.terminate();
            } catch {}
            this.worker = null;
        }
        this.isChecking = false;
        this.currentCallback = null;
    }
}
