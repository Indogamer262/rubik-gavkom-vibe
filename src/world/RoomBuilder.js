import * as THREE from 'three';

function createWoodTexture(baseHex = '#9a6b43', grainHex = '#7c512d', plankRows = 6) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);

    const rowH = 512 / plankRows;
    for (let r = 0; r < plankRows; r++) {
        const y0 = r * rowH;
        ctx.fillStyle = r % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
        ctx.fillRect(0, y0, 512, rowH);

        ctx.strokeStyle = grainHex;
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 2;
        for (let i = 0; i < 14; i++) {
            const gy = y0 + (i / 14) * rowH + Math.random() * 4;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.bezierCurveTo(170, gy + (Math.random() - 0.5) * 6, 340, gy + (Math.random() - 0.5) * 6, 512, gy);
            ctx.stroke();
        }
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = '#3b2413';
        ctx.fillRect(0, y0, 512, 2);
        const seamX = ((r * 173 + 90) % 420) + 40;
        ctx.fillRect(seamX, y0, 2, rowH);
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

function createRugTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d8d2c7';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = '#b8afa2';
    ctx.lineWidth = 3;
    for (let i = 0; i < 512; i += 8) {
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
    }
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 18;
    ctx.strokeRect(24, 24, 464, 464);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 5;
    ctx.strokeRect(48, 48, 416, 416);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

export class RoomBuilder {
    constructor(scene) {
        this.scene = scene;
        this.group = new THREE.Group();
        this.group.name = 'AccessibleHouseRoom';
        this.scene.add(this.group);

        this.floorY = 0.16;
        this.roomW = 7.2;
        this.roomD = 6.0;
        this.roomH = 3.1;

        this.colliders = []; // Static AABBs: { min: Vector3, max: Vector3, tag?: string }
        this.placeZones = []; // { name, minX, maxX, minZ, maxZ, topY }
        this.hitTargets = []; // Interactive meshes

        // Door state
        this.doorOpen = false;
        this.doorProgress = 0; // 0 = closed, 1 = open
        this.doorClosedCollider = null;
        this.doorOpenCollider = null;

        // Locked door rattle animation
        this.lockedDoorRattle = 0;

        // Light state
        this.lightOn = true;
        this.lightIntensityTarget = 16;

        this._buildStructure();
        this._buildExitDoor();
        this._buildLockedDoor();
        this._buildCeilingLightAndSwitch();
        this._buildDesk();
        this._buildCornerSofaAndCoffeeTable();
        this._buildDecor();
    }

    _addBoxCollider(minX, minY, minZ, maxX, maxY, maxZ, tag = 'static') {
        const col = {
            min: new THREE.Vector3(minX, minY, minZ),
            max: new THREE.Vector3(maxX, maxY, maxZ),
            tag,
        };
        this.colliders.push(col);
        return col;
    }

    _makeBox(w, h, d, mat, x, y, z, shadow = true) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(x, y, z);
        mesh.castShadow = shadow;
        mesh.receiveShadow = shadow;
        this.group.add(mesh);
        return mesh;
    }

    _buildStructure() {
        const floorTex = createWoodTexture('#b08256', '#7b522c', 8);
        floorTex.repeat.set(3, 3);
        const floorMat = new THREE.MeshStandardMaterial({
            map: floorTex,
            roughness: 0.58,
            metalness: 0.04,
        });

        const wallInMat = new THREE.MeshStandardMaterial({ color: 0xeee9df, roughness: 0.88 });
        const wallOutMat = new THREE.MeshStandardMaterial({ color: 0xe2dcd0, roughness: 0.85 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
        const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.9 });
        const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 });
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.35 });
        const glassMat = new THREE.MeshPhysicalMaterial({
            color: 0xdbeafe,
            transparent: true,
            opacity: 0.25,
            roughness: 0.08,
            metalness: 0.1,
            reflectivity: 0.8,
        });

        const fy = this.floorY; // 0.16
        const wallH = this.roomH; // 3.1
        const wallThick = 0.18;
        const wallTop = fy + wallH;

        // House foundation & front porch deck (Z: -3.2 .. +4.45)
        this._makeBox(7.6, fy, 7.65, concreteMat, 0, fy * 0.5, 0.625, true);
        // Porch entry step at Z: +4.45 .. +4.95
        this._makeBox(2.4, 0.08, 0.5, concreteMat, 1.15, 0.04, 4.7, true);

        // Interior hardwood floor
        this._makeBox(this.roomW, 0.016, this.roomD, floorMat, 0, fy - 0.004, 0, true);

        // Ceiling slab + Modern exterior overhang roof
        this._makeBox(7.56, 0.14, 6.36, ceilingMat, 0, wallTop + 0.07, 0, true);
        // Modern pitched/cantilevered roof covering house + front porch
        this._makeBox(8.2, 0.22, 8.2, roofMat, 0, wallTop + 0.24, 0.65, true);
        this._makeBox(7.9, 0.12, 7.9, wallOutMat, 0, wallTop + 0.38, 0.65, true);

        // Porch pillars
        this._makeBox(0.18, wallH + 0.16, 0.18, frameMat, -3.55, fy + wallH * 0.5, 4.25, true);
        this._makeBox(0.18, wallH + 0.16, 0.18, frameMat, 3.55, fy + wallH * 0.5, 4.25, true);
        this._addBoxCollider(-3.66, 0, 4.14, -3.44, wallTop, 4.36);
        this._addBoxCollider(3.44, 0, 4.14, 3.66, wallTop, 4.36);

        // Ceiling collider
        this._addBoxCollider(-3.8, wallTop, -3.2, 3.8, wallTop + 0.5, 3.2);

        // BACK WALL (Z = -3.09)
        this._makeBox(7.56, wallH, wallThick, wallInMat, 0, fy + wallH * 0.5, -3.09);
        this._makeBox(7.58, 0.1, 0.02, trimMat, 0, fy + 0.05, -2.99, false);
        this._addBoxCollider(-3.78, 0, -3.18, 3.78, wallTop, -3.0);

        // RIGHT WALL (X = +3.69) with Locked Door frame at Z: -1.7 .. -0.75
        // Right wall solid segments
        this._makeBox(wallThick, wallH, 1.48, wallInMat, 3.69, fy + wallH * 0.5, -2.44); // -3.18 .. -1.70
        this._makeBox(wallThick, wallH, 3.93, wallInMat, 3.69, fy + wallH * 0.5, 1.215); // -0.75 .. +3.18
        this._makeBox(wallThick, wallH - 2.15, 0.95, wallInMat, 3.69, fy + 2.15 + (wallH - 2.15) * 0.5, -1.225); // header
        this._addBoxCollider(3.6, 0, -3.18, 3.78, wallTop, 3.18);

        // LEFT WALL (X = -3.69) with Side Window at Z: -1.45 .. +0.85, Y: fy+0.9 .. fy+2.35
        this._makeBox(wallThick, wallH, 1.73, wallInMat, -3.69, fy + wallH * 0.5, -2.315); // -3.18 .. -1.45
        this._makeBox(wallThick, wallH, 2.33, wallInMat, -3.69, fy + wallH * 0.5, 2.015);  // +0.85 .. +3.18
        this._makeBox(wallThick, 0.9, 2.3, wallInMat, -3.69, fy + 0.45, -0.3);
        this._makeBox(wallThick, wallH - 2.35, 2.3, wallInMat, -3.69, fy + 2.35 + (wallH - 2.35) * 0.5, -0.3);
        // Side window frame & glass
        this._makeBox(0.06, 1.45, 0.06, frameMat, -3.69, fy + 1.625, -1.42, false);
        this._makeBox(0.06, 1.45, 0.06, frameMat, -3.69, fy + 1.625, 0.82, false);
        this._makeBox(0.06, 0.06, 2.3, frameMat, -3.69, fy + 0.93, -0.3, false);
        this._makeBox(0.06, 0.06, 2.3, frameMat, -3.69, fy + 2.32, -0.3, false);
        const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1.38, 2.22), glassMat);
        sideGlass.position.set(-3.69, fy + 1.625, -0.3);
        this.group.add(sideGlass);
        this._addBoxCollider(-3.78, 0, -3.18, -3.6, wallTop, 3.18);

        // FRONT WALL (Z = +3.09)
        // Left-most pier: -3.78 .. -3.05 (w = 0.73)
        this._makeBox(0.73, wallH, wallThick, wallOutMat, -3.415, fy + wallH * 0.5, 3.09);
        this._addBoxCollider(-3.78, 0, 3.0, -3.05, wallTop, 3.18);

        // Picture window section: -3.05 .. -0.85 (w = 2.20, Y: fy+0.88 .. fy+2.38)
        this._makeBox(2.2, 0.88, wallThick, wallOutMat, -1.95, fy + 0.44, 3.09);
        this._makeBox(2.2, wallH - 2.38, wallThick, wallOutMat, -1.95, fy + 2.38 + (wallH - 2.38) * 0.5, 3.09);
        this._makeBox(0.06, 1.5, 0.06, frameMat, -3.02, fy + 1.63, 3.09, false);
        this._makeBox(0.06, 1.5, 0.06, frameMat, -0.88, fy + 1.63, 3.09, false);
        this._makeBox(2.2, 0.06, 0.06, frameMat, -1.95, fy + 0.91, 3.09, false);
        this._makeBox(2.2, 0.06, 0.06, frameMat, -1.95, fy + 2.35, 3.09, false);
        const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.4, 0.02), glassMat);
        frontGlass.position.set(-1.95, fy + 1.63, 3.09);
        this.group.add(frontGlass);
        this._addBoxCollider(-3.05, 0, 3.0, -0.85, wallTop, 3.18);

        // Middle pier between window and exit door: -0.85 .. +0.60 (w = 1.45)
        this._makeBox(1.45, wallH, wallThick, wallOutMat, -0.125, fy + wallH * 0.5, 3.09);
        this._addBoxCollider(-0.85, 0, 3.0, 0.6, wallTop, 3.18);

        // Header above exit door: +0.60 .. +1.70 (w = 1.10, above Y = fy+2.20)
        this._makeBox(1.1, wallH - 2.2, wallThick, wallOutMat, 1.15, fy + 2.2 + (wallH - 2.2) * 0.5, 3.09);
        this._addBoxCollider(0.6, fy + 2.2, 3.0, 1.7, wallTop, 3.18);

        // Right pier of front wall: +1.70 .. +3.78 (w = 2.08)
        this._makeBox(2.08, wallH, wallThick, wallOutMat, 2.74, fy + wallH * 0.5, 3.09);
        this._addBoxCollider(1.7, 0, 3.0, 3.78, wallTop, 3.18);
    }

    _buildExitDoor() {
        const fy = this.floorY;
        const jambMat = new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.65 });
        const doorTex = createWoodTexture('#7c4a28', '#522f17', 4);
        const doorMat = new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.52, metalness: 0.05 });
        const handleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.85 });

        // Door frame around X: +0.60 .. +1.70, Z = +3.09
        this._makeBox(0.05, 2.2, 0.22, jambMat, 0.625, fy + 1.1, 3.09);
        this._makeBox(0.05, 2.2, 0.22, jambMat, 1.675, fy + 1.1, 3.09);
        this._makeBox(1.1, 0.05, 0.22, jambMat, 1.15, fy + 2.18, 3.09);

        // Hinge pivot on left jamb (X = +0.65, Z = +3.09)
        this.doorPivot = new THREE.Group();
        this.doorPivot.position.set(0.65, fy, 3.09);
        this.group.add(this.doorPivot);

        const leafW = 1.0;
        const leafH = 2.14;
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, 0.055), doorMat);
        leaf.position.set(leafW * 0.5, leafH * 0.5 + 0.005, 0);
        leaf.castShadow = true;
        leaf.receiveShadow = true;
        leaf.userData.interactiveType = 'exit_door';
        this.doorPivot.add(leaf);
        this.hitTargets.push(leaf);

        // Decorative inset panels & small glass window
        const panelMat = new THREE.MeshStandardMaterial({ color: 0x5f371d, roughness: 0.58 });
        const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.07), panelMat);
        p1.position.set(leafW * 0.5, 0.55, 0);
        p1.userData.interactiveType = 'exit_door';
        this.doorPivot.add(p1);
        this.hitTargets.push(p1);

        const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.72, 0.07), panelMat);
        p2.position.set(leafW * 0.5, 1.48, 0);
        p2.userData.interactiveType = 'exit_door';
        this.doorPivot.add(p2);
        this.hitTargets.push(p2);

        // Lever handles on both sides
        const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.14), handleMat);
        h1.position.set(0.88, 1.02, 0);
        h1.userData.interactiveType = 'exit_door';
        this.doorPivot.add(h1);
        this.hitTargets.push(h1);

        // Dynamic colliders for closed & open states
        this.doorClosedCollider = this._addBoxCollider(0.6, fy, 3.02, 1.7, fy + 2.2, 3.16, 'door_closed');
        this.doorOpenCollider = this._addBoxCollider(0.58, fy, 3.09, 0.72, fy + 2.2, 4.12, 'door_open');
        // Initially closed -> move open collider out of play
        this.doorOpenCollider.min.set(999, 999, 999);
        this.doorOpenCollider.max.set(999, 999, 999);
    }

    _buildLockedDoor() {
        const fy = this.floorY;
        const jambMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
        const doorTex = createWoodTexture('#5c4738', '#3e2d22', 3);
        const doorMat = new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.6 });
        const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.8 });

        // Mounted flush inside right wall at X = +3.59, Z = -1.225
        this._makeBox(0.08, 2.16, 0.98, jambMat, 3.59, fy + 1.08, -1.225);

        this.lockedDoorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 0.88), doorMat);
        this.lockedDoorMesh.position.set(3.56, fy + 1.05, -1.225);
        this.lockedDoorMesh.castShadow = true;
        this.lockedDoorMesh.receiveShadow = true;
        this.lockedDoorMesh.userData.interactiveType = 'locked_door';
        this.group.add(this.lockedDoorMesh);
        this.hitTargets.push(this.lockedDoorMesh);

        this.lockedKnob = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 14), brassMat);
        this.lockedKnob.position.set(3.51, fy + 1.02, -0.88);
        this.lockedKnob.userData.interactiveType = 'locked_door';
        this.group.add(this.lockedKnob);
        this.hitTargets.push(this.lockedKnob);
    }

    _buildCeilingLightAndSwitch() {
        const fy = this.floorY;
        const ceilingY = fy + this.roomH;

        // Ceiling fixture at center (0, ceilingY, -0.1)
        const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.6 });
        this._makeBox(0.28, 0.04, 0.28, canopyMat, 0, ceilingY - 0.02, -0.1, false);

        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.18, 12), canopyMat);
        rod.position.set(0, ceilingY - 0.11, -0.1);
        this.group.add(rod);

        this.lampShadeMat = new THREE.MeshStandardMaterial({
            color: 0xfffbeb,
            emissive: new THREE.Color(0xffe8b0),
            emissiveIntensity: 1.25,
            roughness: 0.3,
        });
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.14, 24), this.lampShadeMat);
        shade.position.set(0, ceilingY - 0.24, -0.1);
        this.group.add(shade);

        // Main ceiling PointLight (shadows) + soft bounce fill
        this.ceilingLight = new THREE.PointLight(0xfff0d4, 16, 13, 1.5);
        this.ceilingLight.position.set(0, ceilingY - 0.34, -0.1);
        this.ceilingLight.castShadow = true;
        this.ceilingLight.shadow.mapSize.set(1024, 1024);
        this.ceilingLight.shadow.bias = -0.002;
        this.group.add(this.ceilingLight);

        this.ceilingFill = new THREE.PointLight(0xfff7ed, 3.5, 10, 1.8);
        this.ceilingFill.position.set(0, fy + 1.4, 0);
        this.group.add(this.ceilingFill);

        // Wall Light Switch inside next to front exit door (X = +1.96, Y = fy+1.26, Z = +2.99)
        const plateMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.02), plateMat);
        plate.position.set(1.96, fy + 1.26, 2.99);
        plate.userData.interactiveType = 'light_switch';
        this.group.add(plate);
        this.hitTargets.push(plate);

        this.switchPivot = new THREE.Group();
        this.switchPivot.position.set(1.96, fy + 1.26, 2.978);
        this.switchPivot.rotation.x = 0.25;
        this.group.add(this.switchPivot);

        const rockerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
        const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.068, 0.022), rockerMat);
        rocker.userData.interactiveType = 'light_switch';
        this.switchPivot.add(rocker);
        this.hitTargets.push(rocker);

        // Tiny glowing LED dot so player can find the switch even in the dark
        this.switchLedMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 8), this.switchLedMat);
        led.position.set(1.96, fy + 1.315, 2.978);
        led.userData.interactiveType = 'light_switch';
        this.group.add(led);
        this.hitTargets.push(led);
    }

    _buildDesk() {
        const fy = this.floorY;
        const deskTex = createWoodTexture('#8a5a36', '#613c20', 5);
        const topMat = new THREE.MeshStandardMaterial({ map: deskTex, roughness: 0.48 });
        const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.55 });
        const matMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });

        // Desk centered at X = +1.45, Z = -2.25, width = 1.9, depth = 0.86, top at fy + 0.76 = 0.92
        const dx = 1.45;
        const dz = -2.25;
        const dw = 1.9;
        const dd = 0.86;
        const topY = fy + 0.76;

        this._makeBox(dw, 0.045, dd, topMat, dx, topY - 0.0225, dz, true);
        // Legs
        const lx = dw * 0.5 - 0.08;
        const lz = dd * 0.5 - 0.08;
        const legH = 0.715;
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                this._makeBox(0.055, legH, 0.055, legMat, dx + sx * lx, fy + legH * 0.5, dz + sz * lz, true);
            }
        }
        // Desk mat
        this._makeBox(1.12, 0.004, 0.5, matMat, dx + 0.02, topY + 0.002, dz + 0.06, false);

        // Office chair tucked in front of desk (non-blocking visual)
        const chairSeat = this._makeBox(0.5, 0.07, 0.48, matMat, dx - 0.05, fy + 0.46, dz + 0.72, true);
        chairSeat.rotation.y = 0.18;
        const chairBack = this._makeBox(0.48, 0.5, 0.06, matMat, dx - 0.01, fy + 0.74, dz + 0.95, true);
        chairBack.rotation.y = 0.18;
        this._makeBox(0.06, 0.36, 0.06, legMat, dx - 0.05, fy + 0.25, dz + 0.72, true);
        this._makeBox(0.46, 0.04, 0.46, legMat, dx - 0.05, fy + 0.04, dz + 0.72, true);

        // Desk collider & PlaceZone
        this._addBoxCollider(dx - dw * 0.5, fy, dz - dd * 0.5, dx + dw * 0.5, topY, dz + dd * 0.5, 'desk');
        this._addBoxCollider(dx - 0.35, fy, dz + 0.44, dx + 0.28, fy + 0.95, dz + 1.02, 'chair');

        this.deskPlaceZone = {
            name: 'Meja Kerja',
            minX: dx - dw * 0.5 + 0.08,
            maxX: dx + 0.02, // left side clear of laptop
            minZ: dz - dd * 0.5 + 0.08,
            maxZ: dz + dd * 0.5 - 0.08,
            topY: topY + 0.004,
        };
        this.placeZones.push(this.deskPlaceZone);
    }

    _buildCornerSofaAndCoffeeTable() {
        const fy = this.floorY;

        // Woven rug under sofa & coffee table
        const rugMat = new THREE.MeshStandardMaterial({ map: createRugTexture(), roughness: 0.92 });
        this._makeBox(2.8, 0.012, 3.0, rugMat, -2.05, fy + 0.006, -1.35, false);

        const fabricMat = new THREE.MeshStandardMaterial({ color: 0x3f4e5e, roughness: 0.88 });
        const cushionMat = new THREE.MeshStandardMaterial({ color: 0x4b5c6e, roughness: 0.85 });
        const baseWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a3121, roughness: 0.6 });

        // L-shaped Sofa in back-left corner:
        // Back wing: X: -3.52 .. -1.08 (w=2.44), Z: -2.92 .. -2.02 (d=0.90)
        this._makeBox(2.44, 0.14, 0.9, baseWoodMat, -2.3, fy + 0.12, -2.47, true);
        // Seat cushions along back wing (3 cushions)
        for (let i = 0; i < 3; i++) {
            this._makeBox(0.79, 0.2, 0.78, cushionMat, -3.1 + i * 0.81, fy + 0.29, -2.42, true);
        }
        // Backrest along back wall
        this._makeBox(2.44, 0.68, 0.22, fabricMat, -2.3, fy + 0.54, -2.81, true);
        // Back pillows
        for (let i = 0; i < 3; i++) {
            const bk = this._makeBox(0.75, 0.38, 0.16, cushionMat, -3.08 + i * 0.8, fy + 0.58, -2.63, true);
            bk.rotation.x = -0.14;
        }
        // Right end armrest of back wing
        this._makeBox(0.18, 0.5, 0.9, fabricMat, -1.17, fy + 0.39, -2.47, true);

        // Left wing (L return): X: -3.52 .. -2.62 (w=0.90), Z: -2.02 .. -0.34 (d=1.68)
        this._makeBox(0.9, 0.14, 1.68, baseWoodMat, -3.07, fy + 0.12, -1.18, true);
        // Seat cushions along left wing (2 cushions)
        this._makeBox(0.76, 0.2, 0.78, cushionMat, -3.03, fy + 0.29, -1.61, true);
        this._makeBox(0.76, 0.2, 0.76, cushionMat, -3.03, fy + 0.29, -0.81, true);
        // Backrest along left wall
        this._makeBox(0.22, 0.68, 1.68, fabricMat, -3.41, fy + 0.54, -1.18, true);
        for (let i = 0; i < 2; i++) {
            const bk = this._makeBox(0.16, 0.38, 0.74, cushionMat, -3.23, fy + 0.58, -1.6 + i * 0.79, true);
            bk.rotation.z = 0.14;
        }
        // Front end armrest of left wing
        this._makeBox(0.9, 0.5, 0.18, fabricMat, -3.07, fy + 0.39, -0.43, true);

        // Throw accent pillows
        const pYellow = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.85 });
        const pTerra = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.85 });
        const p1 = this._makeBox(0.34, 0.32, 0.12, pYellow, -3.12, fy + 0.55, -2.45, true);
        p1.rotation.set(-0.2, 0.65, 0.1);
        const p2 = this._makeBox(0.32, 0.3, 0.12, pTerra, -1.42, fy + 0.54, -2.44, true);
        p2.rotation.set(-0.2, -0.4, -0.15);

        // Sofa colliders (back wing + left wing)
        this._addBoxCollider(-3.54, fy, -2.94, -1.06, fy + 0.9, -2.0, 'sofa_back');
        this._addBoxCollider(-3.54, fy, -2.02, -2.6, fy + 0.9, -0.32, 'sofa_side');

        // Low Coffee Table (Meja Pendek) in front of the L-sofa: X = -1.72, Z = -1.12
        const cx = -1.72;
        const cz = -1.12;
        const cw = 0.96;
        const cd = 0.62;
        const cTopY = fy + 0.42;

        const coffeeTopMat = new THREE.MeshStandardMaterial({
            map: createWoodTexture('#a16d43', '#754b27', 4),
            roughness: 0.42,
        });
        const steelMat = new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.4, metalness: 0.6 });

        this._makeBox(cw, 0.04, cd, coffeeTopMat, cx, cTopY - 0.02, cz, true);
        this._makeBox(cw - 0.08, 0.02, cd - 0.08, coffeeTopMat, cx, fy + 0.15, cz, true);
        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                this._makeBox(0.035, 0.4, 0.035, steelMat, cx + sx * (cw * 0.5 - 0.05), fy + 0.2, cz + sz * (cd * 0.5 - 0.05), true);
            }
        }
        // Decorative coffee table book & mug on right corner
        const bookMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.65 });
        const mugMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
        const book = this._makeBox(0.22, 0.032, 0.16, bookMat, cx + 0.26, cTopY + 0.016, cz - 0.12, true);
        book.rotation.y = 0.22;
        const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.085, 16), mugMat);
        mug.position.set(cx + 0.24, cTopY + 0.0425, cz + 0.14);
        mug.castShadow = true;
        this.group.add(mug);

        this._addBoxCollider(cx - cw * 0.5, fy, cz - cd * 0.5, cx + cw * 0.5, cTopY, cz + cd * 0.5, 'coffee_table');
        this.placeZones.push({
            name: 'Meja Pendek Sofa',
            minX: cx - cw * 0.5 + 0.08,
            maxX: cx + 0.12,
            minZ: cz - cd * 0.5 + 0.08,
            maxZ: cz + cd * 0.5 - 0.08,
            topY: cTopY,
        });
    }

    _buildDecor() {
        const fy = this.floorY;

        // Wall art above sofa
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
        const artMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.7 });
        this._makeBox(0.92, 0.66, 0.03, frameMat, -2.25, fy + 1.82, -2.99, false);
        this._makeBox(0.82, 0.56, 0.035, artMat, -2.25, fy + 1.82, -2.985, false);
        const accentMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.6 });
        this._makeBox(0.28, 0.28, 0.04, accentMat, -2.4, fy + 1.88, -2.98, false);
        const accentMat2 = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.6 });
        this._makeBox(0.24, 0.34, 0.04, accentMat2, -2.06, fy + 1.76, -2.98, false);

        // Potted corner plant beside desk (X = +3.18, Z = -2.55)
        const potMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.7 });
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.75 });
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.38, 16), potMat);
        pot.position.set(3.15, fy + 0.19, -2.58);
        pot.castShadow = true;
        this.group.add(pot);

        for (let i = 0; i < 5; i++) {
            const ang = (i / 5) * Math.PI * 2;
            const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), leafMat);
            leaf.scale.set(0.7, 1.5, 0.45);
            leaf.position.set(3.15 + Math.cos(ang) * 0.14, fy + 0.58 + (i % 2) * 0.12, -2.58 + Math.sin(ang) * 0.14);
            leaf.rotation.set(Math.sin(ang) * 0.4, ang, Math.cos(ang) * 0.4);
            leaf.castShadow = true;
            this.group.add(leaf);
        }
        this._addBoxCollider(2.9, fy, -2.85, 3.4, fy + 0.9, -2.35, 'plant');
    }

    toggleDoor() {
        this.doorOpen = !this.doorOpen;
        return this.doorOpen;
    }

    triggerLockedDoorRattle() {
        this.lockedDoorRattle = 0.4;
    }

    toggleLight() {
        this.lightOn = !this.lightOn;
        this.lightIntensityTarget = this.lightOn ? 16 : 0;
        this.lampShadeMat.emissiveIntensity = this.lightOn ? 1.25 : 0.0;
        this.switchPivot.rotation.x = this.lightOn ? 0.25 : -0.25;
        this.switchLedMat.color.setHex(this.lightOn ? 0x4ade80 : 0xf59e0b);
        return this.lightOn;
    }

    update(dt) {
        // Smooth door swing animation
        const target = this.doorOpen ? 1 : 0;
        if (Math.abs(this.doorProgress - target) > 0.001) {
            const speed = 3.6;
            if (this.doorProgress < target) {
                this.doorProgress = Math.min(1, this.doorProgress + dt * speed);
            } else {
                this.doorProgress = Math.max(0, this.doorProgress - dt * speed);
            }
            const eased = 1 - Math.pow(1 - this.doorProgress, 2);
            // Swing outward onto porch (-95 degrees)
            this.doorPivot.rotation.y = -eased * (Math.PI * 0.53);

            if (this.doorProgress > 0.65) {
                this.doorClosedCollider.min.set(999, 999, 999);
                this.doorClosedCollider.max.set(999, 999, 999);
                this.doorOpenCollider.min.set(0.56, this.floorY, 3.09);
                this.doorOpenCollider.max.set(0.74, this.floorY + 2.2, 4.1);
            } else {
                this.doorClosedCollider.min.set(0.6, this.floorY, 3.02);
                this.doorClosedCollider.max.set(1.7, this.floorY + 2.2, 3.16);
                this.doorOpenCollider.min.set(999, 999, 999);
                this.doorOpenCollider.max.set(999, 999, 999);
            }
        }

        // Smooth ceiling light dimming
        this.ceilingLight.intensity += (this.lightIntensityTarget - this.ceilingLight.intensity) * Math.min(1, dt * 12);
        const fillTarget = this.lightOn ? 3.5 : 0;
        this.ceilingFill.intensity += (fillTarget - this.ceilingFill.intensity) * Math.min(1, dt * 12);

        // Locked door rattle
        if (this.lockedDoorRattle > 0) {
            this.lockedDoorRattle = Math.max(0, this.lockedDoorRattle - dt);
            const shake = Math.sin(this.lockedDoorRattle * 45) * 0.008 * (this.lockedDoorRattle / 0.4);
            this.lockedDoorMesh.position.x = 3.56 + shake;
            this.lockedKnob.position.x = 3.51 + shake;
        } else {
            this.lockedDoorMesh.position.x = 3.56;
            this.lockedKnob.position.x = 3.51;
        }
    }
}
