import * as THREE from 'three';
import { RubiksCube } from './rubik/RubiksCube.js';
import { RubikController } from './rubik/RubikController.js';
import { VictusLaptop } from './laptop/VictusLaptop.js';
import { RoomBuilder } from './world/RoomBuilder.js';
import { OutdoorWorld } from './world/OutdoorWorld.js';
import { PlayerController } from './player/PlayerController.js';

// Scene & Renderer
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.05, 250);
scene.add(camera);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
document.body.appendChild(renderer.domElement);

// Outdoor Sun & Ambient Lighting
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x6b8e4e, 0.38);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff5e4, 1.75);
sunLight.position.set(22, 34, 24);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 110;
sunLight.shadow.camera.left = -35;
sunLight.shadow.camera.right = 35;
sunLight.shadow.camera.top = 35;
sunLight.shadow.camera.bottom = -35;
sunLight.shadow.bias = -0.0008;
scene.add(sunLight);

// World & Interactive Entities
const room = new RoomBuilder(scene);
const outdoor = new OutdoorWorld(scene);
const laptop = new VictusLaptop();
laptop.group.position.set(1.86, room.floorY + 0.764, -2.22);
laptop.group.rotation.y = -0.24;
scene.add(laptop.group);

const rubik = new RubiksCube({
    size: 0.195,
    onMove: (moves, _solved, wasUserMove) => {
        if (wasUserMove) {
            laptop.startIfIdle();
            laptop.setMoves(moves);
        }
    },
    onSolved: (moves) => {
        laptop.markSolved(moves);
        showToast(`Rubik Selesai dalam ${laptop.formatTime(laptop.elapsedMs)} (${moves} langkah)!`);
    },
});

const rubikCtrl = new RubikController(rubik, scene, camera);
rubikCtrl.setDeskHome(new THREE.Vector3(1.06, room.floorY + 0.764 + rubik.size * 0.5, -2.14));
rubikCtrl.resetToDesk();

const player = new PlayerController(camera, renderer.domElement);

// Surface height function for player & thrown Rubik
function getFloorHeightAt(x, z) {
    if (x >= -3.8 && x <= 3.8 && z >= -3.2 && z <= 4.45) {
        return room.floorY;
    }
    if (x >= -0.05 && x <= 2.35 && z > 4.45 && z <= 4.95) {
        return 0.08;
    }
    if ((z >= 10.5 && z <= 12.3) || (z >= 18.7 && z <= 20.5)) {
        return 0.05;
    }
    return 0.0;
}

// DOM HUD references
const crosshairEl = document.getElementById('crosshair');
const promptEl = document.getElementById('prompt-pill');
const hudLocEl = document.getElementById('hud-location');
const hudRubikEl = document.getElementById('hud-rubik-state');
const hudStopEl = document.getElementById('hud-stopwatch');
const hudLightEl = document.getElementById('hud-light');
const heldBarEl = document.getElementById('held-bar');
const rubikPanelEl = document.getElementById('rubik-panel');
const menuOverlayEl = document.getElementById('menu-overlay');
const startBtnEl = document.getElementById('start-btn');
const loadingBadgeEl = document.getElementById('loading-badge');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2600);
}

// Load external 3D assets asynchronously without blocking spawn
let assetsPending = 2;
function markAssetDone() {
    assetsPending -= 1;
    if (assetsPending <= 0) {
        loadingBadgeEl.classList.add('hidden');
    }
}

laptop
    .load()
    .then(() => markAssetDone())
    .catch((err) => {
        console.error('Gagal memuat model HP Victus:', err);
        markAssetDone();
    });

outdoor
    .loadPoolHouse((pct) => {
        loadingBadgeEl.textContent = `Memuat Pool House... ${Math.round(pct * 100)}%`;
    })
    .then(() => {
        showToast('Lingkungan & Pool House siap dijelajahi!');
        markAssetDone();
    })
    .catch((err) => {
        console.error('Gagal memuat Pool House:', err);
        markAssetDone();
    });

// Raycasting & Interaction State
const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);
let currentTarget = null; // { type, hit, placeZone?, distance }

function enterRubikPlayMode() {
    rubikCtrl.enterPlayMode();
    player.setMovementDisabled(true);
    player.exitLock();
    crosshairEl.classList.add('hidden');
    promptEl.classList.add('hidden');
    heldBarEl.classList.add('hidden');
    rubikPanelEl.classList.remove('hidden');
    menuOverlayEl.classList.add('hidden');
}

function exitRubikPlayMode(relockPointer = true) {
    if (rubikCtrl.state !== 'playing') return;
    rubikCtrl.exitPlayMode();
    rubikPanelEl.classList.add('hidden');
    crosshairEl.classList.remove('hidden');
    player.setMovementDisabled(false);
    if (relockPointer) {
        player.requestLock();
    } else {
        menuOverlayEl.classList.remove('hidden');
    }
}

player.onPointerLockChange = (locked) => {
    if (locked) {
        menuOverlayEl.classList.add('hidden');
    } else if (rubikCtrl.state !== 'playing') {
        menuOverlayEl.classList.remove('hidden');
    }
};

startBtnEl.addEventListener('click', () => {
    player.requestLock();
});

// Rubik Play Mode Pointer Drag (Direct face turn + Right/Background Orbit)
let pointerDrag = null; // { mode: 'turn'|'orbit', startX, startY, lastX, lastY, hit, triggered }
const pointerNDC = new THREE.Vector2();

renderer.domElement.addEventListener('contextmenu', (e) => {
    if (rubikCtrl.state === 'playing') e.preventDefault();
});

renderer.domElement.addEventListener('pointerdown', (e) => {
    if (rubikCtrl.state === 'playing') {
        pointerNDC.set(
            (e.clientX / window.innerWidth) * 2 - 1,
            -(e.clientY / window.innerHeight) * 2 + 1
        );
        raycaster.setFromCamera(pointerNDC, camera);
        const hits = raycaster.intersectObjects(rubik.hitTargets, false);

        if (e.button === 0 && hits.length > 0) {
            pointerDrag = {
                mode: 'turn',
                startX: e.clientX,
                startY: e.clientY,
                lastX: e.clientX,
                lastY: e.clientY,
                hit: hits[0],
                triggered: false,
            };
        } else {
            pointerDrag = {
                mode: 'orbit',
                startX: e.clientX,
                startY: e.clientY,
                lastX: e.clientX,
                lastY: e.clientY,
            };
        }
        return;
    }

    // In normal FPS mode: left-click interacts when pointer is already locked
    if (player.pointerLocked && e.button === 0) {
        triggerPrimaryInteract();
    } else if (!player.pointerLocked && menuOverlayEl.classList.contains('hidden')) {
        player.requestLock();
    }
});

window.addEventListener('pointermove', (e) => {
    if (!pointerDrag || rubikCtrl.state !== 'playing') return;

    if (pointerDrag.mode === 'orbit') {
        const dx = e.clientX - pointerDrag.lastX;
        const dy = e.clientY - pointerDrag.lastY;
        pointerDrag.lastX = e.clientX;
        pointerDrag.lastY = e.clientY;
        rubikCtrl.orbitInspect(dx, dy);
        return;
    }

    if (pointerDrag.mode === 'turn' && !pointerDrag.triggered) {
        const totalDx = e.clientX - pointerDrag.startX;
        const totalDy = e.clientY - pointerDrag.startY;
        if (Math.hypot(totalDx, totalDy) >= 14) {
            const move = rubik.computeDragMove(
                pointerDrag.hit,
                camera,
                totalDx,
                totalDy,
                window.innerWidth,
                window.innerHeight
            );
            if (move) {
                rubik.enqueueMove(move.axis, move.layer, move.dir, 0.16, true);
                pointerDrag.triggered = true;
            }
        }
    }
});

window.addEventListener('pointerup', () => {
    pointerDrag = null;
});

// Rubik Play Mode UI Buttons
document.getElementById('rubik-move-buttons').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-move]');
    if (!btn) return;
    rubik.applyNotation(btn.dataset.move, 0.16, true);
});
document.getElementById('btn-scramble').addEventListener('click', () => {
    rubik.scramble(18);
    laptop.reset();
    showToast('Rubik diacak! Putar sisi untuk mulai stopwatch.');
});
document.getElementById('btn-reset-rubik').addEventListener('click', () => {
    rubik.resetSolved();
    laptop.reset();
    showToast('Rubik dikembalikan ke posisi solved.');
});
document.getElementById('btn-reset-timer').addEventListener('click', () => {
    laptop.reset();
});
document.getElementById('btn-throw-from-play').addEventListener('click', () => {
    rubikPanelEl.classList.add('hidden');
    crosshairEl.classList.remove('hidden');
    player.setMovementDisabled(false);
    rubikCtrl.throwCube(8.4);
    player.requestLock();
});
document.getElementById('btn-exit-play').addEventListener('click', () => {
    exitRubikPlayMode(true);
});

// Surface placement helper
function findPlaceTarget() {
    raycaster.setFromCamera(centerNDC, camera);
    const surfaceMeshes = [...room.group.children, ...outdoor.group.children];
    const hits = raycaster.intersectObjects(surfaceMeshes, true);
    for (const h of hits) {
        if (h.distance > 3.6) break;
        const p = h.point;
        // Check named place zones (Desk / Coffee Table)
        for (const z of room.placeZones) {
            if (
                p.x >= z.minX - 0.1 &&
                p.x <= z.maxX + 0.1 &&
                p.z >= z.minZ - 0.1 &&
                p.z <= z.maxZ + 0.1 &&
                Math.abs(p.y - z.topY) < 0.14
            ) {
                const cx = Math.max(z.minX, Math.min(z.maxX, p.x));
                const cz = Math.max(z.minZ, Math.min(z.maxZ, p.z));
                return {
                    label: z.name,
                    pos: new THREE.Vector3(cx, z.topY + rubik.size * 0.5, cz),
                };
            }
        }
        // Any upward-facing floor/ground/porch surface
        if (h.face) {
            const nMat = new THREE.Matrix3().getNormalMatrix(h.object.matrixWorld);
            const wn = h.face.normal.clone().applyMatrix3(nMat).normalize();
            if (wn.y > 0.78) {
                return {
                    label: p.z < 4.5 && Math.abs(p.x) < 3.8 ? 'Lantai' : 'Tanah',
                    pos: new THREE.Vector3(p.x, p.y + rubik.size * 0.5, p.z),
                };
            }
        }
    }
    return null;
}

function triggerPrimaryInteract() {
    if (rubikCtrl.state === 'playing') return;

    // 1. Prioritize direct target interaction
    if (currentTarget) {
        const t = currentTarget.type;
        if (t === 'rubik' && (rubikCtrl.state === 'placed' || rubikCtrl.state === 'thrown')) {
            rubikCtrl.pickUp();
            showToast('Rubik diambil! [R] Mainkan • [Q] Lempar • [E] Letakkan');
            return;
        }
        if (t === 'light_switch') {
            const isOn = room.toggleLight();
            showToast(isOn ? 'Lampu atap dinyalakan' : 'Lampu atap dimatikan');
            return;
        }
        if (t === 'exit_door') {
            const open = room.toggleDoor();
            showToast(open ? 'Pintu dibuka — silakan keluar rumah!' : 'Pintu ditutup');
            return;
        }
        if (t === 'locked_door') {
            room.triggerLockedDoorRattle();
            showToast('Pintu terkunci (hanya ruangan ini & area luar yang dapat diakses)');
            return;
        }
        if (t === 'static_house_door') {
            showToast('Rumah tetangga ini hanya pajangan statis.');
            return;
        }
        if (t === 'laptop') {
            laptop.toggleStartPause();
            return;
        }
    }

    // 2. If holding Rubik and not clicking switch/door/laptop, place it down
    if (rubikCtrl.state === 'held') {
        const place = findPlaceTarget();
        if (place) {
            rubikCtrl.placeAt(place.pos, player.yaw);
            showToast(`Rubik diletakkan di ${place.label}`);
        } else {
            const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
            const px = player.position.x + fwd.x * 0.85;
            const pz = player.position.z + fwd.z * 0.85;
            const py = getFloorHeightAt(px, pz) + rubik.size * 0.5;
            rubikCtrl.placeAt(new THREE.Vector3(px, py, pz), player.yaw);
            showToast('Rubik diletakkan di lantai');
        }
    }
}

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
    if (rubikCtrl.state === 'playing') {
        if (e.code === 'Escape' || e.code === 'Tab') {
            e.preventDefault();
            exitRubikPlayMode(e.code === 'Tab');
            return;
        }
        if (e.code === 'KeyQ') {
            rubikPanelEl.classList.add('hidden');
            crosshairEl.classList.remove('hidden');
            player.setMovementDisabled(false);
            rubikCtrl.throwCube(8.4);
            player.requestLock();
            return;
        }
        if (e.code === 'KeyX') {
            rubik.scramble(18);
            laptop.reset();
            return;
        }
        if (e.code === 'KeyC') {
            laptop.reset();
            return;
        }
        const keyMap = { KeyU: 'U', KeyD: 'D', KeyL: 'L', KeyR: 'R', KeyF: 'F', KeyB: 'B' };
        const base = keyMap[e.code];
        if (base) {
            const moveStr = e.shiftKey ? `${base}'` : base;
            rubik.applyNotation(moveStr, 0.16, true);
        }
        return;
    }

    if (!player.pointerLocked) return;

    if (e.code === 'KeyE') {
        triggerPrimaryInteract();
    } else if (e.code === 'KeyR') {
        if (rubikCtrl.state === 'held' || currentTarget?.type === 'rubik') {
            enterRubikPlayMode();
        }
    } else if (e.code === 'KeyQ') {
        if (rubikCtrl.state === 'held') {
            rubikCtrl.throwCube(8.4);
            showToast('Rubik dilempar!');
        }
    } else if (e.code === 'KeyC') {
        if (currentTarget?.type === 'laptop') {
            laptop.reset();
            showToast('Stopwatch di-reset');
        }
    } else if (e.code === 'KeyX') {
        if (rubikCtrl.state === 'held' || currentTarget?.type === 'rubik') {
            rubik.scramble(18);
            laptop.reset();
            showToast('Rubik diacak!');
        }
    }
});

// Raycast scan & HUD updates
function updateInteractionTarget() {
    if (rubikCtrl.state === 'playing' || !player.pointerLocked) {
        currentTarget = null;
        promptEl.classList.add('hidden');
        crosshairEl.classList.remove('active');
        return;
    }

    raycaster.setFromCamera(centerNDC, camera);
    const targets = [
        ...room.hitTargets,
        ...laptop.hitTargets,
        ...outdoor.hitTargets,
    ];
    if (rubikCtrl.state === 'placed' || rubikCtrl.state === 'thrown') {
        targets.push(...rubik.hitTargets);
    }

    const hits = raycaster.intersectObjects(targets, false);
    currentTarget = null;
    for (const h of hits) {
        if (h.distance <= 3.6 && h.object.userData.interactiveType) {
            currentTarget = {
                type: h.object.userData.interactiveType,
                hit: h,
                distance: h.distance,
            };
            break;
        }
    }

    let promptText = '';
    if (currentTarget) {
        switch (currentTarget.type) {
            case 'rubik':
                promptText = '[E / Klik] Ambil Rubik  •  [R] Mainkan Langsung  •  [X] Acak';
                break;
            case 'laptop':
                promptText = '[E / Klik] Start / Pause Stopwatch  •  [C] Reset Stopwatch';
                break;
            case 'light_switch':
                promptText = room.lightOn ? '[E / Klik] Matikan Lampu Atap' : '[E / Klik] Nyalakan Lampu Atap';
                break;
            case 'exit_door':
                promptText = room.doorOpen ? '[E / Klik] Tutup Pintu Keluar' : '[E / Klik] Buka Pintu Keluar';
                break;
            case 'locked_door':
                promptText = 'Pintu Terkunci (Hanya 1 ruangan yang dapat diakses)';
                break;
            case 'static_house_door':
                promptText = 'Rumah Tetangga (Pajangan Statis)';
                break;
        }
    } else if (rubikCtrl.state === 'held') {
        const place = findPlaceTarget();
        if (place) {
            promptText = `[E / Klik] Letakkan di ${place.label}  •  [R] Mainkan  •  [Q] Lempar`;
        }
    }

    if (promptText) {
        promptEl.textContent = promptText;
        promptEl.classList.remove('hidden');
        crosshairEl.classList.add('active');
    } else {
        promptEl.classList.add('hidden');
        crosshairEl.classList.remove('active');
    }
}

function updateHudStatus() {
    const px = player.position.x;
    const pz = player.position.z;
    const inside = Math.abs(px) < 3.7 && pz > -3.1 && pz < 3.1;
    hudLocEl.textContent = inside ? 'Dalam Ruangan' : 'Area Luar (Open World)';

    const stateLabels = {
        placed: 'Diletakkan',
        held: 'Dipegang',
        playing: 'Mode Bermain',
        thrown: 'Melayang / Jatuh',
    };
    hudRubikEl.textContent = stateLabels[rubikCtrl.state] || rubikCtrl.state;
    hudStopEl.textContent = laptop.formatTime(laptop.elapsedMs);

    hudLightEl.textContent = room.lightOn ? 'MENYALA' : 'MATI';
    hudLightEl.className = room.lightOn ? 'status-val good' : 'status-val';

    if (rubikCtrl.state === 'held' && player.pointerLocked) {
        heldBarEl.classList.remove('hidden');
    } else {
        heldBarEl.classList.add('hidden');
    }
}

// Resize handling
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Temporary visual inspection hook
const inspectMode = new URLSearchParams(window.location.search).get('inspect');
if (inspectMode) {
    menuOverlayEl.classList.add('hidden');
}

// Main Animation Loop
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    const allColliders = [...room.colliders, ...outdoor.colliders];

    if (inspectMode) {
        laptop.elapsedMs = 12345;
        laptop._redrawScreen();
        if (inspectMode === 'desk') {
            camera.position.set(1.42, 1.52, -1.15);
            camera.lookAt(1.46, 1.04, -2.22);
        } else if (inspectMode === 'room') {
            camera.position.set(2.4, 1.95, 2.55);
            camera.lookAt(-1.2, 1.0, -1.5);
        } else if (inspectMode === 'dark') {
            if (room.lightOn) room.toggleLight();
            room.update(1.0);
            camera.position.set(0.2, 1.7, 2.3);
            camera.lookAt(1.4, 1.0, -2.0);
        } else if (inspectMode === 'outside') {
            if (!room.doorOpen) room.toggleDoor();
            room.update(1.0);
            camera.position.set(-14, 4.5, 14);
            camera.lookAt(4, 2.0, 42);
        } else if (inspectMode === 'play') {
            if (rubikCtrl.state !== 'playing') {
                rubik.scramble(8);
                rubik.finishPendingMoves();
                enterRubikPlayMode();
            }
        } else if (inspectMode === 'door') {
            if (!room.doorOpen) room.toggleDoor();
            room.update(1.0);
            camera.position.set(0.1, 1.55, 0.2);
            camera.lookAt(1.3, 1.35, 3.2);
        } else if (inspectMode === 'outside_house') {
            if (!room.doorOpen) room.toggleDoor();
            room.update(1.0);
            camera.position.set(9.0, 3.6, 15.0);
            camera.lookAt(0.0, 1.8, 1.0);
        }
    } else {
        player.update(dt, allColliders, getFloorHeightAt, outdoor.worldBounds);
    }
    room.update(dt);
    laptop.update(dt);
    rubikCtrl.update(dt, allColliders, getFloorHeightAt, player.isMoving);

    updateInteractionTarget();
    updateHudStatus();

    renderer.render(scene, camera);
}

animate();
