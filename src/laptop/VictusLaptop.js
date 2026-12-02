import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

export class VictusLaptop {
    constructor() {
        this.group = new THREE.Group();
        this.group.name = 'VictusLaptop';

        this.scaleRoot = new THREE.Group();
        const scale = 0.0115; // 35.06 cm -> ~0.40 m wide on desk
        this.scaleRoot.scale.setScalar(scale);
        this.scaleRoot.position.set(-2.764 * scale, 0, 0);
        this.group.add(this.scaleRoot);

        // Stopwatch state
        this.running = false;
        this.solved = false;
        this.elapsedMs = 0;
        this.bestMs = null;
        this.moves = 0;
        this._lastDrawTime = 0;

        this.hitTargets = [];
        this._initStopwatchScreen();
        this._buildPlaceholderBase();
    }

    _initStopwatchScreen() {
        this.canvas = document.createElement('canvas');
        this.canvas.width = 1024;
        this.canvas.height = 576;
        this.ctx = this.canvas.getContext('2d');

        this.screenTexture = new THREE.CanvasTexture(this.canvas);
        this.screenTexture.colorSpace = THREE.SRGBColorSpace;
        this.screenTexture.anisotropy = 4;

        // Exact coordinates from Laptops.fbx lid inner bezel (in FBX cm units)
        const screenGeo = new THREE.PlaneGeometry(31.8, 16.5);
        const screenMat = new THREE.MeshStandardMaterial({
            map: this.screenTexture,
            emissiveMap: this.screenTexture,
            emissive: new THREE.Color(0xffffff),
            emissiveIntensity: 0.95,
            roughness: 0.75,
            metalness: 0.0,
        });

        this.screenMesh = new THREE.Mesh(screenGeo, screenMat);
        // Positioned slightly proud along lid normal (0, 0.2615, 0.9652) to avoid z-fighting
        this.screenMesh.position.set(2.764, 15.05, -14.12);
        this.screenMesh.rotation.x = -Math.atan2(4.624, 17.064);
        this.screenMesh.userData.interactiveType = 'laptop';
        this.scaleRoot.add(this.screenMesh);
        this.hitTargets.push(this.screenMesh);

        // Subtle cyan screen glow onto desk
        this.screenGlow = new THREE.PointLight(0x38bdf8, 0.45, 1.4, 2);
        this.screenGlow.position.set(2.764, 15.5, -8.5);
        this.scaleRoot.add(this.screenGlow);

        this._redrawScreen();
    }

    _buildPlaceholderBase() {
        // Minimal dark backing silhouette shown only during the instant FBX is loading
        const mat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
        this._placeholder = new THREE.Mesh(new THREE.BoxGeometry(34.5, 1.6, 23.0), mat);
        this._placeholder.position.set(2.76, 0.8, 0.1);
        this.scaleRoot.add(this._placeholder);
    }

    async load() {
        const texLoader = new THREE.TextureLoader();
        const loadTex = (url, isColor = false) =>
            new Promise((resolve, reject) => {
                texLoader.load(
                    url,
                    (tex) => {
                        if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
                        resolve(tex);
                    },
                    undefined,
                    reject
                );
            });

        const [diffMap, metalMap, roughMap, normalMap, aoMap] = await Promise.all([
            loadTex('/models/hp-victus/textures/texture_diff.png', true),
            loadTex('/models/hp-victus/textures/texture_metal.png', false),
            loadTex('/models/hp-victus/textures/texture_rough.png', false),
            loadTex('/models/hp-victus/textures/texture_normal.png', false),
            loadTex('/models/hp-victus/textures/texture_occlusion.png', false),
        ]);

        const laptopMat = new THREE.MeshStandardMaterial({
            map: diffMap,
            metalnessMap: metalMap,
            metalness: 0.85,
            roughnessMap: roughMap,
            roughness: 0.85,
            normalMap,
            aoMap,
            aoMapIntensity: 0.8,
        });

        const fbxLoader = new FBXLoader();
        const fbx = await fbxLoader.loadAsync('/models/hp-victus/source/Laptops.fbx');

        fbx.traverse((child) => {
            if (child.isMesh) {
                if (child.geometry.attributes.uv && !child.geometry.attributes.uv1) {
                    child.geometry.setAttribute('uv1', child.geometry.attributes.uv);
                }
                child.material = laptopMat;
                child.castShadow = true;
                child.receiveShadow = true;
                child.userData.interactiveType = 'laptop';
                this.hitTargets.push(child);
            }
        });

        if (this._placeholder) {
            this.scaleRoot.remove(this._placeholder);
            this._placeholder.geometry.dispose();
            this._placeholder.material.dispose();
            this._placeholder = null;
        }

        this.scaleRoot.add(fbx);
    }

    toggleStartPause() {
        if (this.solved) {
            this.reset();
            this.running = true;
        } else {
            this.running = !this.running;
        }
        this._redrawScreen();
    }

    startIfIdle() {
        if (!this.running && !this.solved && this.elapsedMs === 0) {
            this.running = true;
            this._redrawScreen();
        }
    }

    markSolved(moves) {
        this.moves = moves;
        this.running = false;
        this.solved = true;
        if (this.elapsedMs > 50 && (this.bestMs === null || this.elapsedMs < this.bestMs)) {
            this.bestMs = this.elapsedMs;
        }
        this._redrawScreen();
    }

    setMoves(moves) {
        this.moves = moves;
        this._redrawScreen();
    }

    reset() {
        this.running = false;
        this.solved = false;
        this.elapsedMs = 0;
        this.moves = 0;
        this._redrawScreen();
    }

    formatTime(ms) {
        const totalCentis = Math.floor(ms / 10);
        const cs = totalCentis % 100;
        const totalSec = Math.floor(totalCentis / 100);
        const sec = totalSec % 60;
        const min = Math.floor(totalSec / 60);
        return (
            String(min).padStart(2, '0') +
            ':' +
            String(sec).padStart(2, '0') +
            '.' +
            String(cs).padStart(2, '0')
        );
    }

    update(dt) {
        if (this.running) {
            this.elapsedMs += dt * 1000;
            const now = performance.now();
            if (now - this._lastDrawTime >= 33) {
                this._lastDrawTime = now;
                this._redrawScreen();
            }
        }
    }

    _redrawScreen() {
        const ctx = this.ctx;
        const W = this.canvas.width;
        const H = this.canvas.height;

        // Background gradient
        const grad = ctx.createLinearGradient(0, 0, W, H);
        grad.addColorStop(0, '#090d16');
        grad.addColorStop(0.55, '#0f172a');
        grad.addColorStop(1, '#09111f');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Subtle Victus diagonal accent lines
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
        ctx.lineWidth = 2;
        for (let i = -200; i < W + 200; i += 64) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i - 220, H);
            ctx.stroke();
        }

        // Top Victus header bar
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(0, 0, W, 86);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(0, 84, W, 3);

        // Victus V logo badge
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(48, 26);
        ctx.lineTo(72, 62);
        ctx.lineTo(96, 26);
        ctx.stroke();

        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 30px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('VICTUS // RUBIK STOPWATCH', 118, 54);

        // Status pill
        let statusText = 'READY';
        let statusColor = '#94a3b8';
        let statusBg = 'rgba(148, 163, 184, 0.18)';
        if (this.solved) {
            statusText = 'SOLVED!';
            statusColor = '#4ade80';
            statusBg = 'rgba(74, 222, 128, 0.2)';
        } else if (this.running) {
            statusText = 'RUNNING';
            statusColor = '#38bdf8';
            statusBg = 'rgba(56, 189, 248, 0.2)';
        } else if (this.elapsedMs > 0) {
            statusText = 'PAUSED';
            statusColor = '#fbbf24';
            statusBg = 'rgba(251, 191, 36, 0.2)';
        }

        ctx.fillStyle = statusBg;
        ctx.beginPath();
        ctx.roundRect(W - 230, 20, 190, 46, 10);
        ctx.fill();
        ctx.fillStyle = statusColor;
        ctx.font = 'bold 24px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(statusText, W - 135, 51);

        // Main timer box
        ctx.fillStyle = 'rgba(2, 6, 23, 0.65)';
        ctx.strokeStyle = this.solved ? '#4ade80' : this.running ? '#38bdf8' : '#334155';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(64, 128, W - 128, 260, 22);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = this.solved ? '#86efac' : '#f8fafc';
        ctx.font = 'bold 148px ui-monospace, "Cascadia Mono", "Consolas", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(this.formatTime(this.elapsedMs), W / 2, 304);

        // Metrics row
        ctx.font = '600 28px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'left';
        ctx.fillText(`MOVES: ${this.moves}`, 78, 452);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#cbd5e1';
        const bestLabel = this.bestMs !== null ? this.formatTime(this.bestMs) : '--:--.--';
        ctx.fillText(`BEST: ${bestLabel}`, W - 78, 452);

        // Bottom controls hint bar
        ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
        ctx.fillRect(0, H - 70, W, 70);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '600 24px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('[E / Klik] Start / Pause Stopwatch     •     [C] Reset Timer', W / 2, H - 27);

        this.screenTexture.needsUpdate = true;
    }
}
