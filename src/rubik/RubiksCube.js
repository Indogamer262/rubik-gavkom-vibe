import * as THREE from 'three';

const FACE_DEFS = [
    { key: 'px', axis: 'x', sign: 1, normal: new THREE.Vector3(1, 0, 0), color: 0xd92626 },  // Red (+X)
    { key: 'nx', axis: 'x', sign: -1, normal: new THREE.Vector3(-1, 0, 0), color: 0xf97316 }, // Orange (-X)
    { key: 'py', axis: 'y', sign: 1, normal: new THREE.Vector3(0, 1, 0), color: 0xf8fafc },  // White (+Y)
    { key: 'ny', axis: 'y', sign: -1, normal: new THREE.Vector3(0, -1, 0), color: 0xfacc15 }, // Yellow (-Y)
    { key: 'pz', axis: 'z', sign: 1, normal: new THREE.Vector3(0, 0, 1), color: 0x2563eb },  // Blue (+Z)
    { key: 'nz', axis: 'z', sign: -1, normal: new THREE.Vector3(0, 0, -1), color: 0x16a34a }, // Green (-Z)
];

const LOCAL_DIRS = [
    { key: 'px', vec: new THREE.Vector3(1, 0, 0) },
    { key: 'nx', vec: new THREE.Vector3(-1, 0, 0) },
    { key: 'py', vec: new THREE.Vector3(0, 1, 0) },
    { key: 'ny', vec: new THREE.Vector3(0, -1, 0) },
    { key: 'pz', vec: new THREE.Vector3(0, 0, 1) },
    { key: 'nz', vec: new THREE.Vector3(0, 0, -1) },
];

const NOTATION_MAP = {
    R: { axis: 'x', layer: 1, dir: -1 },
    "R'": { axis: 'x', layer: 1, dir: 1 },
    L: { axis: 'x', layer: -1, dir: 1 },
    "L'": { axis: 'x', layer: -1, dir: -1 },
    U: { axis: 'y', layer: 1, dir: -1 },
    "U'": { axis: 'y', layer: 1, dir: 1 },
    D: { axis: 'y', layer: -1, dir: 1 },
    "D'": { axis: 'y', layer: -1, dir: -1 },
    F: { axis: 'z', layer: 1, dir: -1 },
    "F'": { axis: 'z', layer: 1, dir: 1 },
    B: { axis: 'z', layer: -1, dir: 1 },
    "B'": { axis: 'z', layer: -1, dir: -1 },
};

const ALL_MOVES = Object.keys(NOTATION_MAP);

function snapUnitVector(v) {
    const ax = Math.abs(v.x);
    const ay = Math.abs(v.y);
    const az = Math.abs(v.z);
    if (ax >= ay && ax >= az) return new THREE.Vector3(Math.sign(v.x) || 1, 0, 0);
    if (ay >= ax && ay >= az) return new THREE.Vector3(0, Math.sign(v.y) || 1, 0);
    return new THREE.Vector3(0, 0, Math.sign(v.z) || 1);
}

function snapOrthoQuaternion(q) {
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
    const e = m.elements;
    const bx = snapUnitVector(new THREE.Vector3(e[0], e[1], e[2]));
    const by = snapUnitVector(new THREE.Vector3(e[4], e[5], e[6]));
    const bz = new THREE.Vector3().crossVectors(bx, by).normalize();
    const snapped = new THREE.Matrix4().makeBasis(bx, by, bz);
    return new THREE.Quaternion().setFromRotationMatrix(snapped);
}

export class RubiksCube {
    /**
     * @param {object} [opts]
     * @param {number} [opts.size=0.195] Total cube side length in meters
     * @param {function} [opts.onMove] Called with (moveCount, isSolved, wasUserMove)
     * @param {function} [opts.onSolved] Called when transitioning to solved after moves
     */
    constructor(opts = {}) {
        this.size = opts.size ?? 0.195;
        this.step = this.size / 3;
        this.cubieSize = this.step * 0.94;
        this.stickerSize = this.cubieSize * 0.83;
        this.stickerDepth = 0.0024;

        this.onMove = opts.onMove || null;
        this.onSolved = opts.onSolved || null;

        this.root = new THREE.Group();
        this.root.name = 'RubiksCubeRoot';

        // Inner orientation group (rotated freely during inspect mode without disturbing world placement)
        this.cubeGroup = new THREE.Group();
        this.cubeGroup.name = 'RubiksCubeBody';
        this.root.add(this.cubeGroup);

        this.pivot = new THREE.Group();
        this.cubeGroup.add(this.pivot);

        this.cubies = [];
        this.hitTargets = [];
        this.moveQueue = [];
        this.activeMove = null;
        this.moveCount = 0;
        this.hasScrambledOrMoved = false;

        this._buildGeometryAndCubies();
    }

    _buildGeometryAndCubies() {
        const bodyGeo = new THREE.BoxGeometry(this.cubieSize, this.cubieSize, this.cubieSize);
        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0x181a1f,
            roughness: 0.42,
            metalness: 0.06,
        });

        const stickerGeo = new THREE.BoxGeometry(this.stickerSize, this.stickerSize, this.stickerDepth);
        const stickerMats = {};
        for (const def of FACE_DEFS) {
            stickerMats[def.key] = new THREE.MeshStandardMaterial({
                color: def.color,
                roughness: 0.22,
                metalness: 0.04,
            });
        }

        this._sharedGeos = [bodyGeo, stickerGeo];
        this._sharedMats = [bodyMat, ...Object.values(stickerMats)];

        const halfStickerOffset = this.cubieSize * 0.5 + this.stickerDepth * 0.4;

        for (let gx = -1; gx <= 1; gx++) {
            for (let gy = -1; gy <= 1; gy++) {
                for (let gz = -1; gz <= 1; gz++) {
                    const cubie = new THREE.Mesh(bodyGeo, bodyMat);
                    cubie.position.set(gx * this.step, gy * this.step, gz * this.step);
                    cubie.castShadow = true;
                    cubie.receiveShadow = true;

                    const stickers = {};
                    for (const def of FACE_DEFS) {
                        const coord = def.axis === 'x' ? gx : def.axis === 'y' ? gy : gz;
                        if (coord === def.sign) {
                            stickers[def.key] = def.key;
                            const sticker = new THREE.Mesh(stickerGeo, stickerMats[def.key]);
                            sticker.position.copy(def.normal).multiplyScalar(halfStickerOffset);
                            sticker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), def.normal);
                            sticker.userData.cubie = cubie;
                            sticker.userData.interactiveType = 'rubik';
                            cubie.add(sticker);
                            this.hitTargets.push(sticker);
                        } else {
                            stickers[def.key] = null;
                        }
                    }

                    cubie.userData.isCubie = true;
                    cubie.userData.cubie = cubie;
                    cubie.userData.interactiveType = 'rubik';
                    cubie.userData.grid = { x: gx, y: gy, z: gz };
                    cubie.userData.stickers = stickers;

                    this.cubeGroup.add(cubie);
                    this.cubies.push(cubie);
                    this.hitTargets.push(cubie);
                }
            }
        }
    }

    isAnimating() {
        return this.activeMove !== null || this.moveQueue.length > 0;
    }

    enqueueMove(axis, layer, dir, duration = 0.16, isUserMove = true) {
        this.moveQueue.push({ axis, layer, dir, duration, isUserMove });
    }

    applyNotation(notation, duration = 0.16, isUserMove = true) {
        const def = NOTATION_MAP[notation];
        if (!def) return false;
        this.enqueueMove(def.axis, def.layer, def.dir, duration, isUserMove);
        return true;
    }

    scramble(steps = 16) {
        this.finishPendingMoves();
        const axes = ['x', 'y', 'z'];
        let lastAxis = null;
        for (let i = 0; i < steps; i++) {
            const choices = axes.filter((a) => a !== lastAxis);
            const axis = choices[Math.floor(Math.random() * choices.length)];
            lastAxis = axis;
            const layer = [-1, 0, 1][Math.floor(Math.random() * 3)];
            const dir = Math.random() < 0.5 ? 1 : -1;
            this.enqueueMove(axis, layer, dir, 0.055, false);
        }
        this.moveCount = 0;
        this.hasScrambledOrMoved = true;
    }

    resetSolved() {
        this.moveQueue.length = 0;
        this.activeMove = null;
        this.pivot.rotation.set(0, 0, 0);

        let idx = 0;
        for (let gx = -1; gx <= 1; gx++) {
            for (let gy = -1; gy <= 1; gy++) {
                for (let gz = -1; gz <= 1; gz++) {
                    const cubie = this.cubies[idx++];
                    this.cubeGroup.attach(cubie);
                    cubie.position.set(gx * this.step, gy * this.step, gz * this.step);
                    cubie.quaternion.identity();
                    cubie.userData.grid = { x: gx, y: gy, z: gz };
                }
            }
        }
        this.moveCount = 0;
        this.hasScrambledOrMoved = false;
        if (this.onMove) this.onMove(0, true, false);
    }

    finishPendingMoves() {
        while (this.activeMove || this.moveQueue.length > 0) {
            if (!this.activeMove) this._startNextMove();
            if (this.activeMove) {
                this._completeActiveMove();
            }
        }
    }

    update(dt) {
        if (!this.activeMove && this.moveQueue.length > 0) {
            this._startNextMove();
        }
        if (!this.activeMove) return;

        this.activeMove.elapsed += dt;
        const t = Math.min(1, this.activeMove.elapsed / this.activeMove.duration);
        const eased = 1 - Math.pow(1 - t, 3);
        this.pivot.rotation[this.activeMove.axis] = this.activeMove.targetAngle * eased;

        if (t >= 1) {
            this._completeActiveMove();
        }
    }

    _startNextMove() {
        const next = this.moveQueue.shift();
        if (!next) return;
        this.pivot.rotation.set(0, 0, 0);
        this.cubeGroup.updateMatrixWorld(true);
        this.pivot.updateMatrixWorld(true);

        const sliceCubies = this.cubies.filter((c) => c.userData.grid[next.axis] === next.layer);
        for (const c of sliceCubies) {
            this.pivot.attach(c);
        }

        this.activeMove = {
            ...next,
            sliceCubies,
            targetAngle: next.dir * (Math.PI / 2),
            elapsed: 0,
        };
    }

    _completeActiveMove() {
        const m = this.activeMove;
        if (!m) return;
        this.pivot.rotation[m.axis] = m.targetAngle;
        this.pivot.updateMatrixWorld(true);
        this.cubeGroup.updateMatrixWorld(true);

        for (const c of m.sliceCubies) {
            this.cubeGroup.attach(c);
            const gx = Math.max(-1, Math.min(1, Math.round(c.position.x / this.step)));
            const gy = Math.max(-1, Math.min(1, Math.round(c.position.y / this.step)));
            const gz = Math.max(-1, Math.min(1, Math.round(c.position.z / this.step)));
            c.position.set(gx * this.step, gy * this.step, gz * this.step);
            c.quaternion.copy(snapOrthoQuaternion(c.quaternion));
            c.userData.grid = { x: gx, y: gy, z: gz };
        }

        this.pivot.rotation.set(0, 0, 0);
        this.activeMove = null;

        if (m.isUserMove) {
            this.moveCount += 1;
            this.hasScrambledOrMoved = true;
        }

        const solved = this.isSolved();
        if (this.onMove) this.onMove(this.moveCount, solved, m.isUserMove);
        if (solved && m.isUserMove && this.hasScrambledOrMoved && this.onSolved) {
            this.hasScrambledOrMoved = false;
            this.onSolved(this.moveCount);
        }
    }

    isSolved() {
        const vTmp = new THREE.Vector3();
        for (const face of FACE_DEFS) {
            const faceCubies = this.cubies.filter((c) => c.userData.grid[face.axis] === face.sign);
            let expectedColor = null;
            for (const c of faceCubies) {
                let matchedColor = null;
                for (const ld of LOCAL_DIRS) {
                    const stickerKey = c.userData.stickers[ld.key];
                    if (!stickerKey) continue;
                    vTmp.copy(ld.vec).applyQuaternion(c.quaternion);
                    if (vTmp.dot(face.normal) > 0.85) {
                        matchedColor = stickerKey;
                        break;
                    }
                }
                if (!matchedColor) return false;
                if (expectedColor === null) expectedColor = matchedColor;
                else if (matchedColor !== expectedColor) return false;
            }
        }
        return true;
    }

    /**
     * Given a raycast hit on a sticker/cubie and a 2D screen drag vector (dx, dy in px),
     * determines the matching 3x3 slice move { axis, layer, dir }.
     */
    computeDragMove(hit, camera, dx, dy, viewportWidth, viewportHeight) {
        if (!hit || !hit.face) return null;
        const cubie = hit.object?.userData?.cubie;
        if (!cubie) return null;

        this.cubeGroup.updateMatrixWorld(true);
        const cubeWorldQuat = new THREE.Quaternion();
        this.cubeGroup.getWorldQuaternion(cubeWorldQuat);
        const invCubeWorldQuat = cubeWorldQuat.clone().invert();

        // Hit face normal in world space -> cubeGroup local space
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
        const worldNormal = hit.face.normal.clone().applyMatrix3(normalMatrix).normalize();
        const localNormal = snapUnitVector(worldNormal.clone().applyQuaternion(invCubeWorldQuat));

        // Build two orthogonal tangent axes in cubeGroup local space
        const candidates = [
            new THREE.Vector3(1, 0, 0),
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(0, 0, 1),
        ].filter((a) => Math.abs(a.dot(localNormal)) < 0.1);

        const toScreen = (worldPos) => {
            const p = worldPos.clone().project(camera);
            return new THREE.Vector2(
                (p.x * 0.5 + 0.5) * viewportWidth,
                (-p.y * 0.5 + 0.5) * viewportHeight
            );
        };

        const originScreen = toScreen(hit.point);
        const dragVec = new THREE.Vector2(dx, dy).normalize();

        let bestAxis = null;
        let bestDot = 0;
        let bestSign = 1;

        for (const cand of candidates) {
            const worldDir = cand.clone().applyQuaternion(cubeWorldQuat).normalize();
            const endScreen = toScreen(hit.point.clone().addScaledVector(worldDir, 0.08));
            const screenAxis = endScreen.sub(originScreen);
            if (screenAxis.lengthSq() < 1e-6) continue;
            screenAxis.normalize();
            const d = dragVec.dot(screenAxis);
            if (Math.abs(d) > bestDot) {
                bestDot = Math.abs(d);
                bestAxis = cand;
                bestSign = d >= 0 ? 1 : -1;
            }
        }

        if (!bestAxis || bestDot < 0.2) return null;

        const moveDir = bestAxis.clone().multiplyScalar(bestSign);
        const rotVec = new THREE.Vector3().crossVectors(localNormal, moveDir);
        const snappedRot = snapUnitVector(rotVec);

        let axis = 'x';
        let dir = 1;
        if (Math.abs(snappedRot.x) > 0.5) {
            axis = 'x';
            dir = Math.sign(snappedRot.x);
        } else if (Math.abs(snappedRot.y) > 0.5) {
            axis = 'y';
            dir = Math.sign(snappedRot.y);
        } else {
            axis = 'z';
            dir = Math.sign(snappedRot.z);
        }

        const layer = cubie.userData.grid[axis];
        return { axis, layer, dir };
    }

    static getAllNotationMoves() {
        return ALL_MOVES;
    }
}
