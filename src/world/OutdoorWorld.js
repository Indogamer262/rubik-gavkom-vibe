import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

function createGrassTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#5c8d4a';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(36, 36);
    return tex;
}

function createRoadTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 512, 256);

    for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        ctx.fillRect(Math.random() * 512, Math.random() * 256, 2, 2);
    }
    // Dashed center yellow line
    ctx.fillStyle = '#facc15';
    ctx.fillRect(40, 123, 180, 10);
    ctx.fillRect(290, 123, 180, 10);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(16, 1);
    return tex;
}

export class OutdoorWorld {
    constructor(scene) {
        this.scene = scene;
        this.group = new THREE.Group();
        this.group.name = 'OutdoorWorld';
        this.scene.add(this.group);

        this.colliders = [];
        this.hitTargets = [];
        this.poolHouseLoaded = false;

        this.worldBounds = {
            minX: -58,
            maxX: 58,
            minZ: -20,
            maxZ: 82,
        };

        this._buildSkyAndGround();
        this._buildStreetAndPaths();
        this._buildNeighborHouses();
        this._buildTreesAndStreetlamps();
        this._buildPerimeterFences();
    }

    _addCollider(minX, minY, minZ, maxX, maxY, maxZ, tag = 'exterior') {
        this.colliders.push({
            min: new THREE.Vector3(minX, minY, minZ),
            max: new THREE.Vector3(maxX, maxY, maxZ),
            tag,
        });
    }

    _buildSkyAndGround() {
        this.scene.background = new THREE.Color(0x9bd2f5);
        this.scene.fog = new THREE.FogExp2(0xc9e6fa, 0.0065);

        // Ground lawn
        const grassMat = new THREE.MeshStandardMaterial({
            map: createGrassTexture(),
            roughness: 0.95,
        });
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), grassMat);
        ground.rotation.x = -Math.PI * 0.5;
        ground.receiveShadow = true;
        this.group.add(ground);

        // Simple puffy decorative clouds high in the sky
        const cloudMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0xf1f5f9,
            emissiveIntensity: 0.65,
            roughness: 0.95,
        });
        const cloudCoords = [
            [-28, 28, 35, 1.3],
            [18, 32, 48, 1.6],
            [42, 26, -10, 1.1],
            [-40, 30, -25, 1.4],
            [0, 34, 70, 1.5],
        ];
        for (const [cx, cy, cz, sc] of cloudCoords) {
            const cg = new THREE.Group();
            for (let i = 0; i < 4; i++) {
                const puff = new THREE.Mesh(new THREE.SphereGeometry(2.4 + (i % 2) * 0.8, 12, 10), cloudMat);
                puff.position.set((i - 1.5) * 2.2, (i % 2) * 0.6, (i % 3 - 1) * 0.8);
                puff.scale.set(1.3, 0.65, 1.0);
                cg.add(puff);
            }
            cg.position.set(cx, cy, cz);
            cg.scale.setScalar(sc);
            this.group.add(cg);
        }
    }

    _buildStreetAndPaths() {
        const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.88 });
        const roadMat = new THREE.MeshStandardMaterial({ map: createRoadTexture(), roughness: 0.88 });

        // Walkway from our front porch steps (Z = 4.95 .. 10.6) at X = +1.15
        const path = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.02, 5.7), concreteMat);
        path.position.set(1.15, 0.01, 7.75);
        path.receiveShadow = true;
        this.group.add(path);

        // Sidewalks on both sides of the street
        const swNorth = new THREE.Mesh(new THREE.BoxGeometry(128, 0.05, 1.8), concreteMat);
        swNorth.position.set(0, 0.025, 11.4);
        swNorth.receiveShadow = true;
        this.group.add(swNorth);

        const swSouth = new THREE.Mesh(new THREE.BoxGeometry(128, 0.05, 1.8), concreteMat);
        swSouth.position.set(0, 0.025, 19.6);
        swSouth.receiveShadow = true;
        this.group.add(swSouth);

        // Asphalt street (Z = 12.3 .. 18.7)
        const road = new THREE.Mesh(new THREE.BoxGeometry(128, 0.018, 6.4), roadMat);
        road.position.set(0, 0.009, 15.5);
        road.receiveShadow = true;
        this.group.add(road);
    }

    _buildNeighborHouses() {
        const specs = [
            { x: -17.5, z: -1.5, rotY: 0, wall: 0xf4e8d1, roof: 0xb45309, accent: 0x78350f, w: 8.0, d: 6.4 },
            { x: 17.5, z: -1.5, rotY: 0, wall: 0xdbeafe, roof: 0x1e3a8a, accent: 0x334155, w: 8.4, d: 6.2 },
            { x: -33.0, z: -1.0, rotY: 0, wall: 0xdcfce7, roof: 0x166534, accent: 0x3f6212, w: 7.6, d: 6.0 },
            { x: 33.0, z: -1.0, rotY: 0, wall: 0xfde68a, roof: 0x991b1b, accent: 0x451a03, w: 7.8, d: 6.4 },
        ];

        for (const s of specs) {
            this._createStaticDisplayHouse(s);
        }
    }

    _createStaticDisplayHouse({ x, z, rotY, wall, roof, accent, w, d }) {
        const hg = new THREE.Group();
        hg.position.set(x, 0, z);
        hg.rotation.y = rotY;
        this.group.add(hg);

        const wallMat = new THREE.MeshStandardMaterial({ color: wall, roughness: 0.85 });
        const roofMat = new THREE.MeshStandardMaterial({ color: roof, roughness: 0.72 });
        const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.65 });
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 });
        const winMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.15, metalness: 0.3 });

        const wallH = 3.2;

        // Concrete plinth
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.2, d + 0.8), baseMat);
        plinth.position.set(0, 0.1, 0.2);
        plinth.castShadow = true;
        plinth.receiveShadow = true;
        hg.add(plinth);

        // Main house body
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
        body.position.set(0, 0.2 + wallH * 0.5, 0);
        body.castShadow = true;
        body.receiveShadow = true;
        hg.add(body);

        // Pitched hip/pyramid-style roof using 4-sided cone rotated 45 deg
        const roofMesh = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.2, 4), roofMat);
        roofMesh.rotation.y = Math.PI * 0.25;
        roofMesh.scale.set(1.02, 1, d / w);
        roofMesh.position.set(0, 0.2 + wallH + 1.05, 0);
        roofMesh.castShadow = true;
        roofMesh.receiveShadow = true;
        hg.add(roofMesh);

        // Chimney
        const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.5, 0.6), accentMat);
        chimney.position.set(w * 0.25, 0.2 + wallH + 1.2, -d * 0.15);
        chimney.castShadow = true;
        hg.add(chimney);

        // Static non-accessible front door
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.15, 0.1), accentMat);
        door.position.set(0, 0.2 + 1.075, d * 0.5 + 0.02);
        door.userData.interactiveType = 'static_house_door';
        hg.add(door);
        this.hitTargets.push(door);

        // Decorative front windows
        for (const sx of [-1, 1]) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.15, 0.08), winMat);
            win.position.set(sx * (w * 0.28), 0.2 + 1.65, d * 0.5 + 0.02);
            hg.add(win);
        }

        // Front driveway/walkway to street sidewalk
        const drive = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.02, 10.5 - (z + d * 0.5)), baseMat);
        drive.position.set(0, 0.01, d * 0.5 + (10.5 - (z + d * 0.5)) * 0.5);
        drive.receiveShadow = true;
        hg.add(drive);

        // Static house bounding collider
        const pad = 0.25;
        this._addCollider(x - w * 0.5 - pad, 0, z - d * 0.5 - pad, x + w * 0.5 + pad, 4.5, z + d * 0.5 + 0.45, 'static_house');
    }

    _buildTreesAndStreetlamps() {
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
        const leaf1Mat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.82 });
        const leaf2Mat = new THREE.MeshStandardMaterial({ color: 0x388e3c, roughness: 0.82 });

        const treePositions = [
            [-7.2, 7.6],
            [7.2, 7.6],
            [-23.0, 7.2],
            [23.0, 7.2],
            [-38.5, 7.5],
            [38.5, 7.5],
            [-9.5, -8.5],
            [9.5, -8.5],
            [-23.0, -9.0],
            [23.0, -9.0],
            [-40.0, -5.0],
            [40.0, -5.0],
            [-48.0, 22.0],
            [48.0, 22.0],
        ];

        treePositions.forEach(([tx, tz], idx) => {
            const tg = new THREE.Group();
            tg.position.set(tx, 0, tz);
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 2.0, 8), trunkMat);
            trunk.position.y = 1.0;
            trunk.castShadow = true;
            tg.add(trunk);

            const mat = idx % 2 === 0 ? leaf1Mat : leaf2Mat;
            if (idx % 3 === 0) {
                // Pine cone style
                const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.35, 2.3, 8), mat);
                c1.position.y = 2.6;
                c1.castShadow = true;
                tg.add(c1);
                const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.9, 8), mat);
                c2.position.y = 3.7;
                c2.castShadow = true;
                tg.add(c2);
            } else {
                // Rounded canopy style
                const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.25, 1), mat);
                crown.position.y = 2.9;
                crown.scale.set(1.1, 1.0, 1.1);
                crown.castShadow = true;
                tg.add(crown);
            }

            this.group.add(tg);
            this._addCollider(tx - 0.35, 0, tz - 0.35, tx + 0.35, 3.0, tz + 0.35, 'tree');
        });

        // Streetlamps along sidewalk
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.7 });
        const bulbMat = new THREE.MeshStandardMaterial({
            color: 0xfef08a,
            emissive: 0xfde047,
            emissiveIntensity: 0.7,
        });
        for (const lx of [-24, -8, 8, 24]) {
            for (const lz of [10.8, 20.1]) {
                const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.8, 8), poleMat);
                pole.position.set(lx, 1.9, lz);
                pole.castShadow = true;
                this.group.add(pole);

                const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), bulbMat);
                head.position.set(lx, 3.88, lz);
                this.group.add(head);

                this._addCollider(lx - 0.14, 0, lz - 0.14, lx + 0.14, 3.9, lz + 0.14, 'streetlamp');
            }
        }
    }

    _buildPerimeterFences() {
        const postMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.75 });
        const b = this.worldBounds;

        // Visual boundary rails around playable neighborhood
        const buildFenceRun = (x1, z1, x2, z2) => {
            const len = Math.hypot(x2 - x1, z2 - z1);
            const cx = (x1 + x2) * 0.5;
            const cz = (z1 + z2) * 0.5;
            const ang = Math.atan2(x2 - x1, z2 - z1);

            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, len), postMat);
            rail.position.set(cx, 0.85, cz);
            rail.rotation.y = ang;
            this.group.add(rail);

            const rail2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, len), postMat);
            rail2.position.set(cx, 0.4, cz);
            rail2.rotation.y = ang;
            this.group.add(rail2);

            const posts = Math.max(2, Math.floor(len / 4));
            for (let i = 0; i <= posts; i++) {
                const t = i / posts;
                const px = x1 + (x2 - x1) * t;
                const pz = z1 + (z2 - z1) * t;
                const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), postMat);
                p.position.set(px, 0.575, pz);
                p.castShadow = true;
                this.group.add(p);
            }
        };

        buildFenceRun(b.minX, b.minZ, b.maxX, b.minZ);
        buildFenceRun(b.minX, b.maxZ, b.maxX, b.maxZ);
        buildFenceRun(b.minX, b.minZ, b.minX, b.maxZ);
        buildFenceRun(b.maxX, b.minZ, b.maxX, b.maxZ);
    }

    async loadPoolHouse(onProgress) {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync('/models/pool-house.glb', (ev) => {
            if (onProgress && ev.total > 0) {
                onProgress(ev.loaded / ev.total);
            }
        });

        const model = gltf.scene;
        // Place the Modern Modular Pool House across the street as a grand static display property
        model.rotation.y = Math.PI * 0.5;
        model.position.set(0, 0.02, 48.8);

        model.traverse((obj) => {
            if (obj.isMesh) {
                obj.castShadow = false; // Keeps outdoor framerate high across 684k tris
                obj.receiveShadow = true;
                obj.userData.interactiveType = 'static_house_door';
                this.hitTargets.push(obj);
            }
        });

        this.group.add(model);
        this.poolHouseLoaded = true;

        // Compute clean static perimeter collider for the Pool House lot (after rotation: ~97m wide X, ~52m deep Z)
        const box = new THREE.Box3().setFromObject(model);
        this._addCollider(
            box.min.x + 1.5,
            0,
            box.min.z + 1.5,
            box.max.x - 1.5,
            6.5,
            box.max.z - 1.5,
            'pool_house_lot'
        );
    }
}
