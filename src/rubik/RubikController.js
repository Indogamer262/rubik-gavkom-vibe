import * as THREE from 'three';

export class RubikController {
    /**
     * Manages pickup, placement, throw physics, and play-inspect orientation for RubiksCube.
     * @param {import('./RubiksCube.js').RubiksCube} rubik
     * @param {THREE.Scene} scene
     * @param {THREE.Camera} camera
     */
    constructor(rubik, scene, camera) {
        this.rubik = rubik;
        this.scene = scene;
        this.camera = camera;

        this.state = 'placed'; // 'placed' | 'held' | 'playing' | 'thrown'
        this.velocity = new THREE.Vector3();
        this.angularVelocity = new THREE.Vector3();
        this.halfSize = rubik.size * 0.5;

        // Held / Playing camera-local target transforms
        this.heldOffset = new THREE.Vector3(0.24, -0.17, -0.44);
        this.playOffset = new THREE.Vector3(0, 0.045, -0.53);
        this.holdBobTime = 0;

        // Inspect orientation euler for smooth orbiting in play mode
        this.inspectEuler = new THREE.Euler(0.38, -0.55, 0, 'YXZ');
        this.savedWorldTransform = null;
        this.deskHome = new THREE.Vector3(1.02, 0.76 + 0.16 + this.halfSize, -1.78);
    }

    setDeskHome(vec3) {
        this.deskHome.copy(vec3);
    }

    placeAt(position, rotationY = 0) {
        if (this.rubik.root.parent !== this.scene) {
            this.scene.add(this.rubik.root);
        }
        this.rubik.root.position.copy(position);
        this.rubik.root.rotation.set(0, rotationY, 0);
        this.rubik.root.scale.setScalar(1);
        this.rubik.cubeGroup.rotation.set(0, 0, 0);
        this.velocity.set(0, 0, 0);
        this.angularVelocity.set(0, 0, 0);
        this.state = 'placed';
    }

    resetToDesk() {
        this.placeAt(this.deskHome, 0.25);
    }

    pickUp() {
        if (this.state === 'held' || this.state === 'playing') return;
        this.state = 'held';
        this.velocity.set(0, 0, 0);
        this.angularVelocity.set(0, 0, 0);
        if (this.rubik.root.parent !== this.camera) {
            this.camera.add(this.rubik.root);
        }
        this.rubik.root.position.copy(this.heldOffset);
        this.rubik.root.rotation.set(0, 0, 0);
        this.rubik.root.scale.setScalar(0.78);
        this.rubik.cubeGroup.rotation.set(0.25, -0.5, 0.08);
    }

    enterPlayMode() {
        if (this.state === 'placed' || this.state === 'thrown') {
            // Remember where it was placed if user opened play directly from desk/table
            this.savedWorldTransform = {
                position: this.rubik.root.position.clone(),
                rotation: this.rubik.root.rotation.clone(),
                wasWorld: true,
            };
        } else {
            this.savedWorldTransform = { wasWorld: false };
        }

        if (this.rubik.root.parent !== this.camera) {
            this.camera.add(this.rubik.root);
        }
        this.rubik.root.position.copy(this.playOffset);
        this.rubik.root.rotation.set(0, 0, 0);
        this.rubik.root.scale.setScalar(1.0);
        this.rubik.cubeGroup.rotation.copy(this.inspectEuler);
        this.state = 'playing';
    }

    exitPlayMode() {
        if (this.state !== 'playing') return;
        if (this.savedWorldTransform && this.savedWorldTransform.wasWorld) {
            this.scene.add(this.rubik.root);
            this.rubik.root.position.copy(this.savedWorldTransform.position);
            this.rubik.root.rotation.copy(this.savedWorldTransform.rotation);
            this.rubik.root.scale.setScalar(1);
            this.rubik.cubeGroup.rotation.set(0, 0, 0);
            this.state = 'placed';
        } else {
            this.pickUp();
        }
        this.savedWorldTransform = null;
    }

    orbitInspect(dx, dy) {
        if (this.state !== 'playing') return;
        this.inspectEuler.y += dx * 0.008;
        this.inspectEuler.x = Math.max(-1.35, Math.min(1.35, this.inspectEuler.x + dy * 0.008));
        this.rubik.cubeGroup.rotation.copy(this.inspectEuler);
    }

    throwCube(throwSpeed = 8.2) {
        if (this.state !== 'held' && this.state !== 'playing') return;

        this.camera.updateMatrixWorld(true);
        const startPos = new THREE.Vector3();
        const forward = new THREE.Vector3();
        this.camera.getWorldPosition(startPos);
        this.camera.getWorldDirection(forward);

        // Spawn slightly ahead of eye so it never clips immediately behind camera
        startPos.addScaledVector(forward, 0.55);
        startPos.y -= 0.08;

        this.scene.add(this.rubik.root);
        this.rubik.root.position.copy(startPos);
        this.rubik.root.rotation.set(0, 0, 0);
        this.rubik.root.scale.setScalar(1);

        this.velocity.copy(forward).multiplyScalar(throwSpeed);
        this.velocity.y += 2.1;

        this.angularVelocity.set(
            (Math.random() - 0.5) * 10 + 4,
            (Math.random() - 0.5) * 10,
            (Math.random() - 0.5) * 8
        );
        this.state = 'thrown';
    }

    /**
     * @param {number} dt
     * @param {Array<{min: THREE.Vector3, max: THREE.Vector3}>} colliders
     * @param {function(number, number): number} getFloorHeightAt
     * @param {boolean} isMovingPlayer
     */
    update(dt, colliders, getFloorHeightAt, isMovingPlayer = false) {
        this.rubik.update(dt);

        if (this.state === 'held') {
            if (isMovingPlayer) this.holdBobTime += dt * 7;
            const bobY = isMovingPlayer ? Math.sin(this.holdBobTime) * 0.007 : Math.sin(performance.now() * 0.002) * 0.0025;
            const bobX = isMovingPlayer ? Math.cos(this.holdBobTime * 0.5) * 0.005 : 0;
            this.rubik.root.position.set(
                this.heldOffset.x + bobX,
                this.heldOffset.y + bobY,
                this.heldOffset.z
            );
            return;
        }

        if (this.state !== 'thrown') return;

        // Substepped projectile & AABB bounce physics
        const steps = 3;
        const subDt = Math.min(dt, 0.05) / steps;
        const gravity = -12.5;
        const r = this.halfSize;

        for (let s = 0; s < steps; s++) {
            this.velocity.y += gravity * subDt;
            const pos = this.rubik.root.position;
            pos.addScaledVector(this.velocity, subDt);

            this.rubik.cubeGroup.rotation.x += this.angularVelocity.x * subDt;
            this.rubik.cubeGroup.rotation.y += this.angularVelocity.y * subDt;
            this.rubik.cubeGroup.rotation.z += this.angularVelocity.z * subDt;

            // Ground / floor height check
            const floorY = getFloorHeightAt(pos.x, pos.z) + r;
            if (pos.y < floorY) {
                pos.y = floorY;
                if (this.velocity.y < -0.6) {
                    this.velocity.y = -this.velocity.y * 0.42;
                } else {
                    this.velocity.y = 0;
                }
                this.velocity.x *= 0.78;
                this.velocity.z *= 0.78;
                this.angularVelocity.multiplyScalar(0.72);
            }

            // Box colliders (walls, desk, coffee table, closed door, exterior houses)
            for (const box of colliders) {
                const cx = Math.max(box.min.x, Math.min(pos.x, box.max.x));
                const cy = Math.max(box.min.y, Math.min(pos.y, box.max.y));
                const cz = Math.max(box.min.z, Math.min(pos.z, box.max.z));

                const dx = pos.x - cx;
                const dy = pos.y - cy;
                const dz = pos.z - cz;
                const distSq = dx * dx + dy * dy + dz * dz;

                if (distSq < r * r) {
                    const dist = Math.sqrt(distSq);
                    let nx = 0;
                    let ny = 1;
                    let nz = 0;
                    if (dist > 1e-5) {
                        nx = dx / dist;
                        ny = dy / dist;
                        nz = dz / dist;
                    } else {
                        // Inside box fallback: push out along shallowest axis
                        const penX = Math.min(Math.abs(pos.x - box.min.x), Math.abs(box.max.x - pos.x));
                        const penY = Math.min(Math.abs(pos.y - box.min.y), Math.abs(box.max.y - pos.y));
                        const penZ = Math.min(Math.abs(pos.z - box.min.z), Math.abs(box.max.z - pos.z));
                        if (penY <= penX && penY <= penZ) ny = pos.y > (box.min.y + box.max.y) * 0.5 ? 1 : -1;
                        else if (penX <= penZ) {
                            nx = pos.x > (box.min.x + box.max.x) * 0.5 ? 1 : -1;
                            ny = 0;
                        } else {
                            nz = pos.z > (box.min.z + box.max.z) * 0.5 ? 1 : -1;
                            ny = 0;
                        }
                    }

                    const overlap = r - dist;
                    pos.x += nx * overlap;
                    pos.y += ny * overlap;
                    pos.z += nz * overlap;

                    const vn = this.velocity.x * nx + this.velocity.y * ny + this.velocity.z * nz;
                    if (vn < 0) {
                        const restitution = ny > 0.7 ? 0.38 : 0.52;
                        this.velocity.x -= (1 + restitution) * vn * nx;
                        this.velocity.y -= (1 + restitution) * vn * ny;
                        this.velocity.z -= (1 + restitution) * vn * nz;
                        // Tangential damping
                        this.velocity.x *= 0.85;
                        this.velocity.z *= 0.85;
                        this.angularVelocity.multiplyScalar(0.75);
                    }
                }
            }
        }

        // Check if settled
        const speedSq = this.velocity.lengthSq();
        if (speedSq < 0.04 && Math.abs(this.velocity.y) < 0.15) {
            // Check whether resting near ground or on top of a table collider
            const pos = this.rubik.root.position;
            const floorY = getFloorHeightAt(pos.x, pos.z) + r;
            let supported = Math.abs(pos.y - floorY) < 0.03;
            if (!supported) {
                for (const box of colliders) {
                    if (
                        pos.x >= box.min.x - r &&
                        pos.x <= box.max.x + r &&
                        pos.z >= box.min.z - r &&
                        pos.z <= box.max.z + r &&
                        Math.abs(pos.y - (box.max.y + r)) < 0.04
                    ) {
                        supported = true;
                        pos.y = box.max.y + r;
                        break;
                    }
                }
            }
            if (supported) {
                this.velocity.set(0, 0, 0);
                this.angularVelocity.set(0, 0, 0);
                // Settle cube upright neatly onto surface
                this.rubik.cubeGroup.rotation.set(0, this.rubik.cubeGroup.rotation.y, 0);
                this.state = 'placed';
            }
        }
    }
}
