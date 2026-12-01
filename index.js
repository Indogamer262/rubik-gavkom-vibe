// 2472008 - Christian Anthony Hermawan

// USER
import * as THREE from "three";
import { WireframeGeometry } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";

const scene = new THREE.Scene();

// satuan asumsikan dalam meters
const cam = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
);
cam.position.z = 3;

const renderer = new THREE.WebGLRenderer();
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

// ===============================================
// 3D Drawing goes here
// ===============================================
// load texture
const loader = new THREE.TextureLoader();
const side1Tex = loader.load('dadu/1.png');
const side2Tex = loader.load('dadu/2.png');
const side3Tex = loader.load('dadu/3.png');
const side4Tex = loader.load('dadu/4.png');
const side5Tex = loader.load('dadu/5.png');
const side6Tex = loader.load('dadu/6.png');

// material for each vertexes
const side1Mat = new THREE.MeshLambertMaterial({ map: side1Tex, color: 0x32ff32 });
const side2Mat = new THREE.MeshLambertMaterial({ map: side2Tex, color: 0x32ff32 });
const side3Mat = new THREE.MeshLambertMaterial({ map: side3Tex, color: 0x32ff32 });
const side4Mat = new THREE.MeshLambertMaterial({ map: side4Tex, color: 0x32ff32 });
const side5Mat = new THREE.MeshLambertMaterial({ map: side5Tex, color: 0x32ff32 });
const side6Mat = new THREE.MeshLambertMaterial({ map: side6Tex, color: 0x32ff22 });

// geometry dadu & combine dadu material with correct order
// OTHER - https://threejs.org/docs/#BoxGeometry
const geometry = new THREE.BoxGeometry()
// AI FIX - urutkan tektur dadu sesuai dengan soal nomor 2 pada Praktikum 10.pdf agar sisi depan dan belakangnya berjumlah 7 --> Urutan sisi BoxGeometry adalah [+x, -x, +y, -y, +z, -z] (pasangan berhadapan: index 0↔1, 2↔3, 4↔5).
const materials = [side1Mat, side6Mat, side2Mat, side5Mat, side3Mat, side4Mat];

// create mesh and add to scene
// OTHER - https://threejs.org/docs/#BoxGeometry
const box = new THREE.Mesh(geometry, materials);
scene.add(box);

// lighting configuration for lambert material
// USER
const ambientLight = new THREE.AmbientLight(0xffffff, 0.1); // params: color, intensity

const pointLight1 = new THREE.PointLight(0xffffff, 5, 5); // params: color, intensity, distance
pointLight1.position.set(1.5, 1.5, 2);

const pointLight2 = new THREE.PointLight(0xffffff, 5, 5); // params: color, intensity, distance
pointLight2.position.set(-1.5, -1.5, -2);

// AI FIX - sepertinya masih ada yang kurang atau ada kesalahan karena di scene masih blank hitam saja --> Penyebab layar masih hitam adalah ambientLight dan pointLight sudah dibuat di baris 54 tetapi belum ditambahkan ke scene
scene.add(ambientLight);
scene.add(pointLight1);
scene.add(pointLight2);

// orbit controls
// USER
const controls = new OrbitControls(cam, renderer.domElement)

// Animasikan untuk berputar terhadap sumbu Y
function animate() {
    box.rotation.y += 0.005;
    box.rotation.z += 0.005;

    // for the orbit control
    controls.update();

    renderer.render(scene, cam);
    requestAnimationFrame(animate);
}
animate();

// rengder it
renderer.render(scene, cam);
