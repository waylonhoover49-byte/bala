import * as THREE from 'https://esm.sh/three@0.179.1';
import { OrbitControls } from 'https://esm.sh/three@0.179.1/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'https://esm.sh/three@0.179.1/examples/jsm/controls/TransformControls.js';
import { RGBELoader } from 'https://esm.sh/three@0.179.1/examples/jsm/loaders/RGBELoader.js';

const canvas = document.querySelector('#viewport');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b1020');

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
camera.position.set(5, 4, 7);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

const transform = new TransformControls(camera, renderer.domElement);
scene.add(transform);
transform.addEventListener('dragging-changed', (event) => {
  controls.enabled = !event.value;
});

const hemi = new THREE.HemisphereLight('#cfe7ff', '#27304b', 0.9);
scene.add(hemi);
const dir = new THREE.DirectionalLight('#fff8ef', 1.35);
dir.position.set(7, 12, 6);
scene.add(dir);

const grid = new THREE.GridHelper(80, 80, '#3f78d8', '#3a4154');
scene.add(grid);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(200, 200),
  new THREE.MeshStandardMaterial({ color: '#101521', roughness: 0.85, metalness: 0 })
);
ground.rotation.x = -Math.PI * 0.5;
ground.position.y = -0.001;
ground.receiveShadow = true;
scene.add(ground);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const editable = [];
let selected = null;

const timelineState = {
  duration: 6,
  fps: 30,
  t: 0,
  isPlaying: false,
  keyframes: new Map(),
};

const ui = {
  objectList: document.querySelector('#objectList'),
  selectionLabel: document.querySelector('#selectionLabel'),
  objName: document.querySelector('#objName'),
  objColor: document.querySelector('#objColor'),
  objRoughness: document.querySelector('#objRoughness'),
  objMetalness: document.querySelector('#objMetalness'),
  timelineInfo: document.querySelector('#timelineInfo'),
  scrub: document.querySelector('#scrub'),
  fps: document.querySelector('#fps'),
  duration: document.querySelector('#duration'),
};

new RGBELoader().load(
  'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr',
  (tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = tex;
  }
);

const geometries = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  sphere: () => new THREE.SphereGeometry(0.6, 40, 28),
  cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1.2, 40),
  torus: () => new THREE.TorusGeometry(0.52, 0.2, 18, 70),
  plane: () => new THREE.PlaneGeometry(1.4, 1.4),
};

const makeMaterial = (mode = 'standard', color = '#ff8a00') => {
  if (mode === 'toon') {
    return new THREE.MeshToonMaterial({ color });
  }
  if (mode === 'normal') {
    return new THREE.MeshNormalMaterial();
  }
  return new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.1 });
};

const colorForType = {
  box: '#ff8a00',
  sphere: '#00b7ff',
  cylinder: '#9d7dff',
  torus: '#f94f7f',
  plane: '#88dd77',
};

const renderObjectList = () => {
  ui.objectList.innerHTML = '';
  editable.forEach((obj) => {
    const li = document.createElement('li');
    li.textContent = obj.name;
    li.className = obj === selected ? 'selected' : '';
    li.onclick = () => selectObject(obj);
    ui.objectList.append(li);
  });
};

const generateName = (prefix) => {
  const n = editable.filter((o) => o.userData.type === prefix).length + 1;
  return `${prefix[0].toUpperCase()}${prefix.slice(1)}_${n}`;
};

const selectObject = (obj) => {
  selected = obj;
  transform.attach(obj);
  ui.selectionLabel.textContent = `Selected: ${obj.name}`;
  ui.objName.value = obj.name;
  if (obj.material?.color) {
    ui.objColor.value = `#${obj.material.color.getHexString()}`;
  }
  if ('roughness' in obj.material) ui.objRoughness.value = obj.material.roughness;
  if ('metalness' in obj.material) ui.objMetalness.value = obj.material.metalness;
  renderObjectList();
};

const createObject = (kind) => {
  const mesh = new THREE.Mesh(geometries[kind](), makeMaterial(document.querySelector('#shadingMode').value, colorForType[kind]));
  mesh.position.set((Math.random() - 0.5) * 3.5, 0.7 + Math.random() * 0.8, (Math.random() - 0.5) * 3.5);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = generateName(kind);
  mesh.userData.type = kind;
  scene.add(mesh);
  editable.push(mesh);
  selectObject(mesh);
};

const deleteSelected = () => {
  if (!selected) return;
  const idx = editable.indexOf(selected);
  if (idx >= 0) editable.splice(idx, 1);
  scene.remove(selected);
  timelineState.keyframes.delete(selected.uuid);
  transform.detach();
  selected = null;
  ui.selectionLabel.textContent = 'None selected';
  renderObjectList();
  refreshTimelineLabel();
};

const focusSelected = () => {
  if (!selected) return;
  controls.target.copy(selected.position);
  camera.position.copy(selected.position.clone().add(new THREE.Vector3(3, 2.6, 3.4)));
};

const getFrame = () => Math.round(timelineState.t * timelineState.duration * timelineState.fps);

const setKeyframe = () => {
  if (!selected) return;
  const frame = getFrame();
  const objectKeys = timelineState.keyframes.get(selected.uuid) ?? [];
  const value = {
    frame,
    position: selected.position.toArray(),
    rotation: [selected.rotation.x, selected.rotation.y, selected.rotation.z],
    scale: selected.scale.toArray(),
  };

  const existingIndex = objectKeys.findIndex((k) => k.frame === frame);
  if (existingIndex >= 0) objectKeys[existingIndex] = value;
  else objectKeys.push(value);

  objectKeys.sort((a, b) => a.frame - b.frame);
  timelineState.keyframes.set(selected.uuid, objectKeys);
  refreshTimelineLabel();
};

const clearKeys = () => {
  if (!selected) return;
  timelineState.keyframes.delete(selected.uuid);
  refreshTimelineLabel();
};

const applyAnimation = () => {
  const frame = getFrame();

  editable.forEach((obj) => {
    const keys = timelineState.keyframes.get(obj.uuid);
    if (!keys || keys.length === 0) return;
    if (keys.length === 1) {
      obj.position.fromArray(keys[0].position);
      obj.rotation.set(...keys[0].rotation);
      obj.scale.fromArray(keys[0].scale);
      return;
    }

    let left = keys[0];
    let right = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (frame >= keys[i].frame && frame <= keys[i + 1].frame) {
        left = keys[i];
        right = keys[i + 1];
        break;
      }
    }

    const span = Math.max(1, right.frame - left.frame);
    const alpha = THREE.MathUtils.clamp((frame - left.frame) / span, 0, 1);

    obj.position.fromArray(left.position).lerp(new THREE.Vector3().fromArray(right.position), alpha);

    const fromEuler = new THREE.Euler(...left.rotation);
    const toEuler = new THREE.Euler(...right.rotation);
    const fromQ = new THREE.Quaternion().setFromEuler(fromEuler);
    const toQ = new THREE.Quaternion().setFromEuler(toEuler);
    fromQ.slerp(toQ, alpha);
    obj.quaternion.copy(fromQ);

    obj.scale.fromArray(left.scale).lerp(new THREE.Vector3().fromArray(right.scale), alpha);
  });
};

const refreshTimelineLabel = () => {
  if (!selected) {
    ui.timelineInfo.textContent = 'Select an object to keyframe.';
    return;
  }
  const keys = timelineState.keyframes.get(selected.uuid) ?? [];
  ui.timelineInfo.textContent = keys.length
    ? `${selected.name}: ${keys.length} keyframe(s), current frame ${getFrame()}.`
    : `${selected.name}: no keyframes.`;
};

document.querySelectorAll('[data-create]').forEach((btn) => {
  btn.addEventListener('click', () => createObject(btn.dataset.create));
});

document.querySelectorAll('[data-transform]').forEach((btn) => {
  btn.addEventListener('click', () => transform.setMode(btn.dataset.transform));
});

document.querySelector('#gridToggle').addEventListener('change', (e) => {
  grid.visible = e.target.checked;
});

document.querySelector('#envStrength').addEventListener('input', (e) => {
  scene.environmentIntensity = Number(e.target.value);
});

document.querySelector('#shadingMode').addEventListener('change', (e) => {
  editable.forEach((obj) => {
    const color = obj.material.color ? `#${obj.material.color.getHexString()}` : '#ffffff';
    obj.material = makeMaterial(e.target.value, color);
  });
  if (selected) selectObject(selected);
});

document.querySelector('#snapToggle').addEventListener('change', (e) => {
  if (e.target.checked) {
    transform.setTranslationSnap(0.25);
    transform.setRotationSnap(THREE.MathUtils.degToRad(5));
    transform.setScaleSnap(0.1);
  } else {
    transform.setTranslationSnap(null);
    transform.setRotationSnap(null);
    transform.setScaleSnap(null);
  }
});

ui.objName.addEventListener('change', (e) => {
  if (!selected) return;
  selected.name = e.target.value.trim() || selected.name;
  ui.selectionLabel.textContent = `Selected: ${selected.name}`;
  renderObjectList();
  refreshTimelineLabel();
});

ui.objColor.addEventListener('input', (e) => {
  if (!selected || !selected.material?.color) return;
  selected.material.color.set(e.target.value);
});

ui.objRoughness.addEventListener('input', (e) => {
  if (!selected || !('roughness' in selected.material)) return;
  selected.material.roughness = Number(e.target.value);
});

ui.objMetalness.addEventListener('input', (e) => {
  if (!selected || !('metalness' in selected.material)) return;
  selected.material.metalness = Number(e.target.value);
});

document.querySelector('#deleteSelection').addEventListener('click', deleteSelected);
document.querySelector('#focusSelection').addEventListener('click', focusSelected);
document.querySelector('#setKey').addEventListener('click', setKeyframe);
document.querySelector('#clearKeys').addEventListener('click', clearKeys);

document.querySelector('#play').addEventListener('click', () => {
  timelineState.isPlaying = true;
});

document.querySelector('#pause').addEventListener('click', () => {
  timelineState.isPlaying = false;
});

document.querySelector('#stop').addEventListener('click', () => {
  timelineState.isPlaying = false;
  timelineState.t = 0;
  ui.scrub.value = '0';
  applyAnimation();
  refreshTimelineLabel();
});

ui.fps.addEventListener('change', (e) => {
  timelineState.fps = Math.max(12, Math.min(120, Number(e.target.value)));
  ui.fps.value = timelineState.fps;
  refreshTimelineLabel();
});

ui.duration.addEventListener('change', (e) => {
  timelineState.duration = Math.max(1, Math.min(60, Number(e.target.value)));
  ui.duration.value = timelineState.duration;
  refreshTimelineLabel();
});

ui.scrub.addEventListener('input', (e) => {
  timelineState.t = Number(e.target.value);
  applyAnimation();
  refreshTimelineLabel();
});

document.querySelector('#saveScene').addEventListener('click', () => {
  const payload = {
    objects: editable.map((obj) => ({
      name: obj.name,
      type: obj.userData.type,
      transform: {
        position: obj.position.toArray(),
        rotation: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
        scale: obj.scale.toArray(),
      },
      material: {
        color: obj.material.color ? `#${obj.material.color.getHexString()}` : '#ffffff',
        roughness: obj.material.roughness ?? 0.35,
        metalness: obj.material.metalness ?? 0.1,
      },
      keyframes: timelineState.keyframes.get(obj.uuid) ?? [],
    })),
    settings: {
      fps: timelineState.fps,
      duration: timelineState.duration,
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'dough3d-scene.json';
  a.click();
  URL.revokeObjectURL(a.href);
});

document.querySelector('#loadScene').addEventListener('click', () => {
  document.querySelector('#sceneFile').click();
});

document.querySelector('#sceneFile').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const payload = JSON.parse(await file.text());

  editable.forEach((obj) => scene.remove(obj));
  editable.length = 0;
  timelineState.keyframes.clear();

  for (const saved of payload.objects ?? []) {
    const mesh = new THREE.Mesh(geometries[saved.type]?.() ?? geometries.box(), makeMaterial('standard', saved.material?.color ?? '#ff8a00'));
    mesh.name = saved.name ?? generateName(saved.type ?? 'box');
    mesh.userData.type = saved.type ?? 'box';
    mesh.position.fromArray(saved.transform?.position ?? [0, 0.8, 0]);
    mesh.rotation.set(...(saved.transform?.rotation ?? [0, 0, 0]));
    mesh.scale.fromArray(saved.transform?.scale ?? [1, 1, 1]);
    if ('roughness' in mesh.material) mesh.material.roughness = saved.material?.roughness ?? 0.35;
    if ('metalness' in mesh.material) mesh.material.metalness = saved.material?.metalness ?? 0.1;
    scene.add(mesh);
    editable.push(mesh);
    if (saved.keyframes?.length) timelineState.keyframes.set(mesh.uuid, saved.keyframes);
  }

  timelineState.fps = payload.settings?.fps ?? timelineState.fps;
  timelineState.duration = payload.settings?.duration ?? timelineState.duration;
  ui.fps.value = timelineState.fps;
  ui.duration.value = timelineState.duration;

  selected = null;
  transform.detach();
  ui.selectionLabel.textContent = 'None selected';
  renderObjectList();
  refreshTimelineLabel();
});

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

  if (e.key.toLowerCase() === 'w') transform.setMode('translate');
  if (e.key.toLowerCase() === 'e') transform.setMode('rotate');
  if (e.key.toLowerCase() === 'r') transform.setMode('scale');
  if (e.key.toLowerCase() === 'f') focusSelected();
  if (e.key === 'Delete') deleteSelected();
  if (e.key.toLowerCase() === 'k') setKeyframe();
  if (e.code === 'Space') {
    e.preventDefault();
    timelineState.isPlaying = !timelineState.isPlaying;
  }
});

canvas.addEventListener('pointerdown', (event) => {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(editable, false)[0];
  if (hit) {
    selectObject(hit.object);
  }
});

const clock = new THREE.Clock();

const resize = () => {
  const { clientWidth, clientHeight } = canvas;
  renderer.setSize(clientWidth, clientHeight, false);
  camera.aspect = clientWidth / clientHeight;
  camera.updateProjectionMatrix();
};

window.addEventListener('resize', resize);
resize();

const tick = () => {
  const delta = clock.getDelta();

  if (timelineState.isPlaying) {
    timelineState.t += delta / timelineState.duration;
    if (timelineState.t > 1) timelineState.t = 0;
    ui.scrub.value = timelineState.t.toFixed(4);
    applyAnimation();
    refreshTimelineLabel();
  }

  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
};

createObject('box');
createObject('sphere');
refreshTimelineLabel();
tick();
