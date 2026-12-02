import * as THREE from 'three';

export class PlayerController {
    /**
     * First-person walking & mouse-look controller with circle-vs-AABB sliding collision.
     * @param {THREE.PerspectiveCamera} camera
     * @param {HTMLElement} domElement
     */
    constructor(camera, domElement) {
        this.camera = camera;
        this.domElement = domElement;

        this.position = new THREE.Vector3(-0.25, 0.16, 1.15); // Feet position
        this.velocity = new THREE.Vector3();
        this.yaw = -0.42;
        this.pitch = -0.06;

        this.radius = 0.34;
        this.height = 1.72;
        this.eyeHeight = 1.56;
        this.walkSpeed = 3.4;
        this.sprintSpeed = 5.6;
        this.jumpSpeed = 4.6;
        this.gravity = -13.5;
        this.stepHeight = 0.24;

        this.onGround = true;
        this.pointerLocked = false;
        this.movementDisabled = false;
        this.isMoving = false;

        this.keys = new Set();
        this.onPointerLockChange = null;

        this._bindEvents();
        this._syncCamera();
    }

    _bindEvents() {
        this._onMouseMove = (e) => {
            if (!this.pointerLocked || this.movementDisabled) return;
            const sens = 0.0021;
            this.yaw -= e.movementX * sens;
            this.pitch -= e.movementY * sens;
            const limit = Math.PI * 0.47;
            this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
        };

        this._onKeyDown = (e) => {
            this.keys.add(e.code);
        };

        this._onKeyUp = (e) => {
            this.keys.delete(e.code);
        };

        this._onLockChange = () => {
            this.pointerLocked = document.pointerLockElement === this.domElement;
            if (!this.pointerLocked) {
                this.keys.clear();
            }
            if (this.onPointerLockChange) {
                this.onPointerLockChange(this.pointerLocked);
            }
        };

        document.addEventListener('mousemove', this._onMouseMove);
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
        document.addEventListener('pointerlockchange', this._onLockChange);
    }

    requestLock() {
        if (document.pointerLockElement !== this.domElement) {
            this.domElement.requestPointerLock?.();
        }
    }

    exitLock() {
        if (document.pointerLockElement) {
            document.exitPointerLock?.();
        }
    }

    setMovementDisabled(disabled) {
        this.movementDisabled = disabled;
        if (disabled) this.keys.clear();
    }

    _syncCamera() {
        this.camera.position.set(
            this.position.x,
            this.position.y + this.eyeHeight,
            this.position.z
        );
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.y = this.yaw;
        this.camera.rotation.x = this.pitch;
        this.camera.rotation.z = 0;
    }

    update(dt, colliders, getFloorHeightAt, worldBounds) {
        const clampedDt = Math.min(dt, 0.05);

        if (!this.movementDisabled && this.pointerLocked) {
            const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
            const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

            const moveDir = new THREE.Vector3();
            if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveDir.add(forward);
            if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveDir.sub(forward);
            if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveDir.add(right);
            if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveDir.sub(right);

            this.isMoving = moveDir.lengthSq() > 0.001;
            if (this.isMoving) {
                moveDir.normalize();
                const speed =
                    this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
                        ? this.sprintSpeed
                        : this.walkSpeed;
                this.velocity.x = moveDir.x * speed;
                this.velocity.z = moveDir.z * speed;
            } else {
                this.velocity.x = 0;
                this.velocity.z = 0;
            }

            if (this.keys.has('Space') && this.onGround) {
                this.velocity.y = this.jumpSpeed;
                this.onGround = false;
            }
        } else {
            this.velocity.x = 0;
            this.velocity.z = 0;
            this.isMoving = false;
        }

        // Gravity & vertical integration
        this.velocity.y += this.gravity * clampedDt;

        // Apply horizontal step with circle-vs-AABB resolution
        this.position.x += this.velocity.x * clampedDt;
        this.position.z += this.velocity.z * clampedDt;
        this._resolveHorizontalCollisions(colliders);

        // Apply vertical step
        this.position.y += this.velocity.y * clampedDt;
        const floorY = getFloorHeightAt(this.position.x, this.position.z);
        if (this.position.y <= floorY) {
            this.position.y = floorY;
            this.velocity.y = 0;
            this.onGround = true;
        } else {
            this.onGround = false;
        }

        // Keep inside outdoor perimeter bounds
        if (worldBounds) {
            const pad = this.radius + 0.25;
            this.position.x = Math.max(worldBounds.minX + pad, Math.min(worldBounds.maxX - pad, this.position.x));
            this.position.z = Math.max(worldBounds.minZ + pad, Math.min(worldBounds.maxZ - pad, this.position.z));
        }

        this._syncCamera();
    }

    _resolveHorizontalCollisions(colliders) {
        const feetY = this.position.y;
        const headY = feetY + this.height;
        const r = this.radius;

        for (let pass = 0; pass < 2; pass++) {
            for (const box of colliders) {
                // Skip colliders completely above head or below steppable height
                if (box.min.y >= headY - 0.05) continue;
                if (box.max.y <= feetY + this.stepHeight) continue;

                const cx = Math.max(box.min.x, Math.min(this.position.x, box.max.x));
                const cz = Math.max(box.min.z, Math.min(this.position.z, box.max.z));
                const dx = this.position.x - cx;
                const dz = this.position.z - cz;
                const distSq = dx * dx + dz * dz;

                if (distSq < r * r) {
                    const dist = Math.sqrt(distSq);
                    if (dist > 1e-5) {
                        const push = r - dist;
                        this.position.x += (dx / dist) * push;
                        this.position.z += (dz / dist) * push;
                    } else {
                        // Fallback when center is inside AABB
                        const left = Math.abs(this.position.x - box.min.x);
                        const right = Math.abs(box.max.x - this.position.x);
                        const back = Math.abs(this.position.z - box.min.z);
                        const front = Math.abs(box.max.z - this.position.z);
                        const m = Math.min(left, right, back, front);
                        if (m === left) this.position.x = box.min.x - r;
                        else if (m === right) this.position.x = box.max.x + r;
                        else if (m === back) this.position.z = box.min.z - r;
                        else this.position.z = box.max.z + r;
                    }
                }
            }
        }
    }
}
