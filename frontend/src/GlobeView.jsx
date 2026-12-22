import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const formatCoord = (lat, lng) => {
  const latNum = Number(lat ?? 0);
  const lngNum = Number(lng ?? 0);
  return `${Math.abs(latNum).toFixed(3)}° ${latNum >= 0 ? 'N' : 'S'}, ${Math.abs(lngNum).toFixed(3)}° ${lngNum >= 0 ? 'E' : 'W'}`;
};

export const DEFAULT_ICEBERGS = [
  {
    id: 'a23a',
    name: 'Iceberg A-23A',
    region: 'Weddell Sea / Scotia Arc',
    lat: -61.8,
    lng: -48.5,
    speed_kts: 1.3,
    area_km2: 3880,
    video_title: 'Sentinel-1 SAR Radar Loop',
    track: [
      [-64.9, -53.2],
      [-63.8, -51.6],
      [-62.7, -49.9],
      [-61.8, -48.5],
    ],
    metrics: { volume_km3: 1120, slr_microns: 42.5, freeboard_m: 44, draft_m: 260 },
  },
  {
    id: 'a76a',
    name: 'Iceberg A-76A',
    region: 'Drake Passage / South Georgia Approach',
    lat: -59.4,
    lng: -54.2,
    speed_kts: 1.8,
    area_km2: 3200,
    video_title: 'A-76A Optical Pass',
    track: [
      [-63.1, -59.4],
      [-61.6, -57.8],
      [-60.5, -55.9],
      [-59.4, -54.2],
    ],
    metrics: { volume_km3: 740, slr_microns: 28.4, freeboard_m: 52, draft_m: 240 },
  },
  {
    id: 'd28a',
    name: 'Iceberg D-28A',
    region: 'East Antarctica / Prydz Approach',
    lat: -65.9,
    lng: 72.6,
    speed_kts: 0.9,
    area_km2: 1450,
    video_title: 'D-28A CryoSat Track',
    track: [
      [-67.2, 75.8],
      [-66.8, 74.7],
      [-66.3, 73.5],
      [-65.9, 72.6],
    ],
    metrics: { volume_km3: 325, slr_microns: 14.1, freeboard_m: 41, draft_m: 195 },
  },
  {
    id: 'b15ab',
    name: 'Iceberg B-15AB',
    region: 'Ross Sea Outer Drift',
    lat: -66.4,
    lng: 158.2,
    speed_kts: 1.1,
    area_km2: 295,
    video_title: 'B-15AB Drift Scan',
    track: [
      [-68.1, 162.4],
      [-67.5, 160.9],
      [-66.9, 159.4],
      [-66.4, 158.2],
    ],
    metrics: { volume_km3: 82, slr_microns: 3.6, freeboard_m: 31, draft_m: 162 },
  },
  {
    id: 'c19d',
    name: 'Iceberg C-19D',
    region: 'Bellingshausen Sector',
    lat: -67.8,
    lng: -82.4,
    speed_kts: 0.7,
    area_km2: 610,
    video_title: 'C-19D Microwave Radiometry',
    track: [
      [-69.2, -85.1],
      [-68.7, -84.0],
      [-68.2, -83.1],
      [-67.8, -82.4],
    ],
    metrics: { volume_km3: 148, slr_microns: 6.2, freeboard_m: 36, draft_m: 185 },
  },
];

export const RESEARCH_STATIONS = [
  { id: 'mcmurdo', name: 'McMurdo Station', country: 'USA', operator: 'USAP', lat: -77.8419, lng: 166.6863, type: 'Year-Round', crew: '200–1,000', elevation_m: 10, focus: 'Logistics hub, sea ice & upper atmosphere' },
  { id: 'south-pole', name: 'Amundsen-Scott South Pole', country: 'USA', operator: 'USAP', lat: -89.997, lng: 0.0, type: 'Year-Round', crew: '45–150', elevation_m: 2835, focus: 'Astrophysics, neutrinos & atmospheric baseline' },
  { id: 'palmer', name: 'Palmer Station', country: 'USA', operator: 'USAP', lat: -64.7742, lng: -64.0531, type: 'Year-Round', crew: '20–46', elevation_m: 10, focus: 'Marine ecology & peninsula warming' },
  { id: 'rothera', name: 'Rothera Research Station', country: 'UK', operator: 'BAS', lat: -67.5685, lng: -68.125, type: 'Year-Round', crew: '22–100', elevation_m: 4, focus: 'Glaciology, marine biology & air ops' },
  { id: 'halley', name: 'Halley VI Station', country: 'UK', operator: 'BAS', lat: -75.568, lng: -25.5083, type: 'Seasonal', crew: '16–70', elevation_m: 37, focus: 'Ozone observatory & space weather' },
  { id: 'bharati', name: 'Bharati Station', country: 'India', operator: 'NCPOR', lat: -69.4072, lng: 76.1872, type: 'Year-Round', crew: '25–47', elevation_m: 35, focus: 'Oceanography, satellite uplink & geology' },
  { id: 'maitri', name: 'Maitri Station', country: 'India', operator: 'NCPOR', lat: -70.7658, lng: 11.7314, type: 'Year-Round', crew: '25–65', elevation_m: 117, focus: 'Meteorology, earth sciences & ice shelves' },
  { id: 'mawson', name: 'Mawson Station', country: 'Australia', operator: 'AAD', lat: -67.6027, lng: 62.8738, type: 'Year-Round', crew: '18–45', elevation_m: 16, focus: 'Geomagnetism & penguin monitoring' },
  { id: 'davis', name: 'Davis Station', country: 'Australia', operator: 'AAD', lat: -68.5762, lng: 77.969, type: 'Year-Round', crew: '20–70', elevation_m: 23, focus: 'Atmospheric radar & Vestfold Hills lakes' },
  { id: 'casey', name: 'Casey Station', country: 'Australia', operator: 'AAD', lat: -66.2821, lng: 110.5285, type: 'Year-Round', crew: '20–100', elevation_m: 30, focus: 'Ice-core drilling & moss ecology' },
  { id: 'concordia', name: 'Concordia Station', country: 'France / Italy', operator: 'IPEV/PNRA', lat: -75.0998, lng: 123.3322, type: 'Year-Round', crew: '13–60', elevation_m: 3233, focus: 'Deep paleoclimate ice cores & astronomy' },
  { id: 'vostok', name: 'Vostok Station', country: 'Russia', operator: 'AARI', lat: -78.4645, lng: 106.834, type: 'Year-Round', crew: '13–25', elevation_m: 3488, focus: 'Subglacial Lake Vostok & extreme cold' },
  { id: 'neumayer', name: 'Neumayer-Station III', country: 'Germany', operator: 'AWI', lat: -70.674, lng: -8.274, type: 'Year-Round', crew: '9–50', elevation_m: 43, focus: 'Geophysics, acoustics & atmospheric chemistry' },
  { id: 'troll', name: 'Troll Station', country: 'Norway', operator: 'NPI', lat: -72.0114, lng: 2.535, type: 'Year-Round', crew: '8–40', elevation_m: 1270, focus: 'Satellite ground station & aerosols' },
  { id: 'syowa', name: 'Syowa Station', country: 'Japan', operator: 'NIPR', lat: -69.0042, lng: 39.5819, type: 'Year-Round', crew: '30–110', elevation_m: 29, focus: 'Aurora physics & ice sheet dynamics' },
  { id: 'esperanza', name: 'Esperanza Base', country: 'Argentina', operator: 'IAA', lat: -63.3976, lng: -56.9967, type: 'Year-Round', crew: '55–90', elevation_m: 13, focus: 'Meteorology & peninsula glaciology' },
  { id: 'scott', name: 'Scott Base', country: 'New Zealand', operator: 'Antarctica NZ', lat: -77.849, lng: 166.7681, type: 'Year-Round', crew: '15–86', elevation_m: 10, focus: 'Ross Ice Shelf seismic monitoring' },
  { id: 'zhongshan', name: 'Zhongshan Station', country: 'China', operator: 'PRIC', lat: -69.3733, lng: 76.3725, type: 'Year-Round', crew: '20–60', elevation_m: 18, focus: 'Aurora, meteorology & marine biology' },
];

const GLOBE_RADIUS = 100;

function latLngToVector3(lat, lng, radius = GLOBE_RADIUS) {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lng + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

// Instant procedural texture so the globe never flashes black while remote NASA maps load
function createProceduralEarthTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#d8eefc');
  grad.addColorStop(0.11, '#0b3558');
  grad.addColorStop(0.5, '#062849');
  grad.addColorStop(0.76, '#0c3f68');
  grad.addColorStop(0.84, '#e6f4ff');
  grad.addColorStop(1.0, '#f8fcff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft Antarctic shelf contour
  ctx.fillStyle = 'rgba(235, 248, 255, 0.9)';
  ctx.beginPath();
  ctx.moveTo(0, 512);
  for (let x = 0; x <= 1024; x += 16) {
    const wave = Math.sin(x * 0.025) * 14 + Math.cos(x * 0.06) * 7;
    ctx.lineTo(x, 428 + wave);
  }
  ctx.lineTo(1024, 512);
  ctx.closePath();
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function buildArcPoints(coords, radiusOffset = 1.6) {
  if (!coords || coords.length < 2) return [];
  const pts = [];
  for (let i = 0; i < coords.length - 1; i++) {
    const start = latLngToVector3(coords[i][0], coords[i][1], GLOBE_RADIUS + radiusOffset);
    const end = latLngToVector3(coords[i + 1][0], coords[i + 1][1], GLOBE_RADIUS + radiusOffset);
    const segments = 16;
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const v = new THREE.Vector3().copy(start).lerp(end, t);
      const bump = Math.sin(t * Math.PI) * 1.1;
      v.normalize().multiplyScalar(GLOBE_RADIUS + radiusOffset + bump);
      pts.push(v);
    }
  }
  return pts;
}

function createCircleRing(lat, radiusOffset = 0.35, color = 0x38bdf8, opacity = 0.35) {
  const points = [];
  for (let lng = -180; lng <= 180; lng += 3) {
    points.push(latLngToVector3(lat, lng, GLOBE_RADIUS + radiusOffset));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  return new THREE.Line(geo, mat);
}

export default function GlobeView({
  icebergs = [],
  stations = RESEARCH_STATIONS,
  activeItem = null,
  onSelectIceberg,
  onSelectStation,
  showTrack = false,
  showIcebergs = true,
  showStations = true,
  showLabels = true,
  showClouds = true,
  showAtmosphere = true,
  autoRotate = false,
  cameraTarget = null,
}) {
  const containerRef = useRef(null);
  const labelsContainerRef = useRef(null);
  const [hovered, setHovered] = useState(null);
  const [textureStatus, setTextureStatus] = useState('loading');

  // Live refs read inside Three.js animation loop without rebuilding the scene
  const callbacksRef = useRef({ onSelectIceberg, onSelectStation });
  callbacksRef.current = { onSelectIceberg, onSelectStation };

  const controlsRef = useRef(null);
  const cameraRef = useRef(null);
  const cloudMeshRef = useRef(null);
  const atmosphereRef = useRef(null);
  const markersGroupRef = useRef(null);
  const tracksGroupRef = useRef(null);
  const pickablesRef = useRef([]);
  const pulseRingsRef = useRef([]);
  const labelDataRef = useRef([]);
  const flyTargetRef = useRef(null);
  const autoRotateRef = useRef(autoRotate);
  const showLabelsRef = useRef(showLabels);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) controlsRef.current.autoRotate = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    showLabelsRef.current = showLabels;
  }, [showLabels]);

  useEffect(() => {
    if (cloudMeshRef.current) cloudMeshRef.current.visible = showClouds;
  }, [showClouds]);

  useEffect(() => {
    if (atmosphereRef.current) atmosphereRef.current.visible = showAtmosphere;
  }, [showAtmosphere]);

  // Smooth fly-to whenever cameraTarget updates
  useEffect(() => {
    if (!cameraTarget) return;
    const clampedLat = Math.max(-88.5, Math.min(88.5, Number(cameraTarget.lat ?? -76)));
    const lng = Number(cameraTarget.lng ?? 15);
    const distance = Number(cameraTarget.distance ?? 215);
    flyTargetRef.current = latLngToVector3(clampedLat, lng, distance);
  }, [cameraTarget]);

  // Initialize Three.js Globe Scene ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const getSize = () => ({
      width: Math.max(container.clientWidth, 1),
      height: Math.max(container.clientHeight, 1),
    });

    const { width, height } = getSize();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617);

    const camera = new THREE.PerspectiveCamera(42, width / height, 1, 2000);
    camera.position.copy(latLngToVector3(-72, 18, 250));
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 128;
    controls.maxDistance = 420;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 0.85;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 0.35;
    controlsRef.current = controls;

    // Cancel fly-to when user grabs the globe
    const cancelFly = () => {
      flyTargetRef.current = null;
    };
    controls.addEventListener('start', cancelFly);

    // Lighting for realistic polar day illumination
    const ambient = new THREE.AmbientLight(0xdbeafe, 1.35);
    scene.add(ambient);

    const sunLight = new THREE.DirectionalLight(0xffffff, 1.45);
    sunLight.position.set(160, -210, 140);
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-180, 120, -140);
    scene.add(rimLight);

    // Starfield
    const starCount = 2200;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 680 + Math.random() * 520;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: 1.4,
      transparent: true,
      opacity: 0.75,
      sizeAttenuation: true,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // Globe Mesh
    const fallbackTex = createProceduralEarthTexture();
    const globeGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 96, 64);
    const globeMat = new THREE.MeshPhongMaterial({
      map: fallbackTex,
      specular: new THREE.Color(0x1d4e73),
      shininess: 14,
    });
    const globeMesh = new THREE.Mesh(globeGeo, globeMat);
    scene.add(globeMesh);

    // Load high-resolution NASA Blue Marble + bump + specular textures
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    const loadedTextures = [];

    loader.load(
      'https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg',
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
        loadedTextures.push(tex);
        globeMat.map = tex;
        globeMat.needsUpdate = true;
        setTextureStatus('hd');
      },
      undefined,
      () => setTextureStatus('fallback')
    );

    loader.load('https://unpkg.com/three-globe/example/img/earth-topology.png', (bumpTex) => {
      loadedTextures.push(bumpTex);
      globeMat.bumpMap = bumpTex;
      globeMat.bumpScale = 2.2;
      globeMat.needsUpdate = true;
    });

    loader.load('https://unpkg.com/three-globe/example/img/earth-water.png', (specTex) => {
      loadedTextures.push(specTex);
      globeMat.specularMap = specTex;
      globeMat.needsUpdate = true;
    });

    // Subtle translucent cloud layer
    const cloudGeo = new THREE.SphereGeometry(GLOBE_RADIUS + 1.05, 64, 48);
    const cloudMat = new THREE.MeshPhongMaterial({
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    cloudMesh.visible = showClouds;
    cloudMeshRef.current = cloudMesh;
    scene.add(cloudMesh);

    loader.load(
      'https://unpkg.com/three-globe/example/img/earth-clouds.png',
      (cTex) => {
        loadedTextures.push(cTex);
        cloudMat.map = cTex;
        cloudMat.needsUpdate = true;
      },
      undefined,
      () => {
        cloudMesh.visible = false;
      }
    );

    // Atmospheric Fresnel Glow
    const atmosGeo = new THREE.SphereGeometry(GLOBE_RADIUS + 6.5, 64, 48);
    const atmosMat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(0.22, 0.74, 0.97, 0.85) * intensity;
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat);
    atmosMesh.visible = showAtmosphere;
    atmosphereRef.current = atmosMesh;
    scene.add(atmosMesh);

    // Antarctic Circle & Subtle Latitude Rings
    const ringsGroup = new THREE.Group();
    ringsGroup.add(createCircleRing(-66.56, 0.35, 0x38bdf8, 0.55));
    ringsGroup.add(createCircleRing(-60, 0.25, 0x0ea5e9, 0.22));
    ringsGroup.add(createCircleRing(-45, 0.2, 0x334155, 0.16));
    ringsGroup.add(createCircleRing(0, 0.2, 0x334155, 0.14));
    scene.add(ringsGroup);

    // Dynamic marker & track layers
    const markersGroup = new THREE.Group();
    const tracksGroup = new THREE.Group();
    scene.add(markersGroup);
    scene.add(tracksGroup);
    markersGroupRef.current = markersGroup;
    tracksGroupRef.current = tracksGroup;

    // Raycaster for hover & click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const downPos = { x: 0, y: 0 };

    const getIntersections = (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const globeHit = raycaster.intersectObject(globeMesh, false)[0];
      const markerHits = raycaster.intersectObjects(pickablesRef.current, false);
      if (markerHits.length === 0) return null;
      const topHit = markerHits[0];
      if (globeHit && topHit.distance > globeHit.distance + 4) return null;
      return topHit.object.userData;
    };

    const onPointerDown = (e) => {
      downPos.x = e.clientX;
      downPos.y = e.clientY;
    };

    const onPointerMove = (e) => {
      const hit = getIntersections(e);
      if (hit) {
        renderer.domElement.style.cursor = 'pointer';
        setHovered({
          ...hit,
          x: e.clientX,
          y: e.clientY,
        });
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHovered(null);
      }
    };

    const onPointerUp = (e) => {
      const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (moved > 6) return;
      const hit = getIntersections(e);
      if (!hit) return;
      if (hit.kind === 'iceberg') {
        callbacksRef.current.onSelectIceberg?.(hit.item);
      } else if (hit.kind === 'station') {
        callbacksRef.current.onSelectStation?.(hit.item);
      }
    };

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Animation loop
    let animId;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    const camDir = new THREE.Vector3();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      if (cloudMesh.visible) {
        cloudMesh.rotation.y += 0.00018;
      }

      // Smooth camera fly-to
      if (flyTargetRef.current) {
        camera.position.lerp(flyTargetRef.current, 0.065);
        if (camera.position.distanceTo(flyTargetRef.current) < 0.8) {
          flyTargetRef.current = null;
        }
      }

      // Pulse radar rings on sea surface
      pulseRingsRef.current.forEach(({ mesh, phase }) => {
        const s = 1 + ((t * 0.9 + phase) % 1.4);
        mesh.scale.set(s, s, 1);
        mesh.material.opacity = Math.max(0, 0.72 * (1 - ((t * 0.9 + phase) % 1.4) / 1.4));
      });

      controls.update();
      renderer.render(scene, camera);

      // Update front-facing projected HTML labels
      const labelRoot = labelsContainerRef.current;
      if (labelRoot) {
        const { width: w, height: h } = getSize();
        camDir.copy(camera.position).normalize();

        labelDataRef.current.forEach(({ el, pos, priority }) => {
          if (!showLabelsRef.current && !priority) {
            el.style.opacity = '0';
            return;
          }
          const normal = pos.clone().normalize();
          const dot = normal.dot(camDir);
          if (dot < 0.16) {
            el.style.opacity = '0';
            return;
          }
          projVec.copy(pos).project(camera);
          const x = (projVec.x * 0.5 + 0.5) * w;
          const y = (-projVec.y * 0.5 + 0.5) * h;
          el.style.transform = `translate(-50%, -125%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
          el.style.opacity = dot > 0.35 ? '1' : '0.45';
        });
      }
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      const size = getSize();
      camera.aspect = size.width / size.height;
      camera.updateProjectionMatrix();
      renderer.setSize(size.width, size.height);
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', cancelFly);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);

      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      fallbackTex.dispose();
      loadedTextures.forEach((tx) => tx.dispose());
      renderer.dispose();
      if (container) container.innerHTML = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rebuild markers, drift arcs, and HTML labels whenever data/filters change
  useEffect(() => {
    const markersGroup = markersGroupRef.current;
    const tracksGroup = tracksGroupRef.current;
    const labelRoot = labelsContainerRef.current;
    if (!markersGroup || !tracksGroup || !labelRoot) return;

    const clearGroup = (grp) => {
      while (grp.children.length > 0) {
        const child = grp.children.pop();
        child.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });
      }
    };

    clearGroup(markersGroup);
    clearGroup(tracksGroup);
    pickablesRef.current = [];
    pulseRingsRef.current = [];
    labelDataRef.current = [];
    labelRoot.innerHTML = '';

    const up = new THREE.Vector3(0, 1, 0);
    const zAxis = new THREE.Vector3(0, 0, 1);

    const addLabel = (text, worldPos, kind, isActive) => {
      const el = document.createElement('div');
      el.textContent = text;
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.pointerEvents = 'none';
      el.style.whiteSpace = 'nowrap';
      el.style.transition = 'opacity 140ms ease';
      el.className =
        kind === 'iceberg'
          ? `px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border shadow-md ${
              isActive
                ? 'bg-cyan-400 text-slate-950 border-white'
                : 'bg-slate-950/85 text-cyan-300 border-cyan-500/40'
            }`
          : `px-1.5 py-0.5 rounded text-[8.5px] font-semibold border shadow ${
              isActive
                ? 'bg-rose-500 text-white border-white'
                : 'bg-slate-950/80 text-rose-300 border-rose-500/35'
            }`;
      labelRoot.appendChild(el);
      labelDataRef.current.push({ el, pos: worldPos, priority: isActive });
    };

    // ICEBERG MARKERS
    if (showIcebergs) {
      icebergs.forEach((ib, idx) => {
        const isActive = activeItem?.kind === 'iceberg' && activeItem?.id === ib.id;
        const surfacePos = latLngToVector3(ib.lat, ib.lng, GLOBE_RADIUS + 0.5);
        const normal = surfacePos.clone().normalize();

        const group = new THREE.Group();
        group.position.copy(surfacePos);
        group.quaternion.setFromUnitVectors(up, normal);

        // Faceted ice crystal pin
        const crystalGeo = new THREE.OctahedronGeometry(isActive ? 2.5 : 1.9, 0);
        crystalGeo.scale(0.9, 1.35, 0.9);
        const crystalMat = new THREE.MeshStandardMaterial({
          color: isActive ? 0x22d3ee : 0x38bdf8,
          emissive: isActive ? 0x06b6d4 : 0x0284c7,
          emissiveIntensity: isActive ? 1.15 : 0.75,
          roughness: 0.18,
          metalness: 0.1,
        });
        const crystal = new THREE.Mesh(crystalGeo, crystalMat);
        crystal.position.y = isActive ? 4.4 : 3.2;
        crystal.userData = { kind: 'iceberg', item: ib };
        group.add(crystal);
        pickablesRef.current.push(crystal);

        // Stalk
        const stalkGeo = new THREE.CylinderGeometry(0.18, 0.35, isActive ? 3.8 : 2.6, 8);
        const stalkMat = new THREE.MeshBasicMaterial({
          color: 0x67e8f9,
          transparent: true,
          opacity: 0.85,
        });
        const stalk = new THREE.Mesh(stalkGeo, stalkMat);
        stalk.position.y = isActive ? 1.9 : 1.3;
        group.add(stalk);

        // Hit sphere for easier clicking
        const hitGeo = new THREE.SphereGeometry(3.8, 10, 10);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.position.y = 2.6;
        hitMesh.userData = { kind: 'iceberg', item: ib };
        group.add(hitMesh);
        pickablesRef.current.push(hitMesh);

        // Radar pulse ring on ocean surface
        const ringGeo = new THREE.RingGeometry(1.4, 2.0, 28);
        const ringMat = new THREE.MeshBasicMaterial({
          color: isActive ? 0x22d3ee : 0x38bdf8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.7,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.quaternion.setFromUnitVectors(zAxis, up);
        ring.position.y = 0.25;
        group.add(ring);
        pulseRingsRef.current.push({ mesh: ring, phase: idx * 0.27 });

        markersGroup.add(group);
        addLabel(
          ib.name.replace(/^Iceberg\s+/i, ''),
          latLngToVector3(ib.lat, ib.lng, GLOBE_RADIUS + (isActive ? 7.6 : 6.0)),
          'iceberg',
          isActive
        );

        // Drift path arc
        if (showTrack && Array.isArray(ib.track) && ib.track.length > 1) {
          const arcPts = buildArcPoints(ib.track, isActive ? 1.8 : 1.2);
          if (arcPts.length > 1) {
            const lineGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
            const lineMat = new THREE.LineBasicMaterial({
              color: isActive ? 0x22d3ee : 0x0ea5e9,
              transparent: true,
              opacity: isActive ? 0.95 : 0.45,
            });
            tracksGroup.add(new THREE.Line(lineGeo, lineMat));
          }
        }
      });
    }

    // RESEARCH STATION BEACONS
    if (showStations) {
      stations.forEach((st) => {
        const isActive = activeItem?.kind === 'station' && activeItem?.id === st.id;
        const surfacePos = latLngToVector3(st.lat, st.lng, GLOBE_RADIUS + 0.45);
        const normal = surfacePos.clone().normalize();

        const group = new THREE.Group();
        group.position.copy(surfacePos);
        group.quaternion.setFromUnitVectors(up, normal);

        // Coral/red station beacon dome (matches your existing station visual identity)
        const baseGeo = new THREE.CylinderGeometry(isActive ? 1.9 : 1.35, isActive ? 2.1 : 1.5, 0.7, 16);
        const baseMat = new THREE.MeshBasicMaterial({
          color: isActive ? 0xffffff : 0xfb7185,
        });
        const base = new THREE.Mesh(baseGeo, baseMat);
        base.position.y = 0.35;
        group.add(base);

        const domeGeo = new THREE.SphereGeometry(isActive ? 1.8 : 1.25, 16, 16);
        const domeMat = new THREE.MeshStandardMaterial({
          color: isActive ? 0xf43f5e : 0xef4444,
          emissive: isActive ? 0xf43f5e : 0xe11d48,
          emissiveIntensity: isActive ? 1.35 : 0.85,
          roughness: 0.25,
        });
        const dome = new THREE.Mesh(domeGeo, domeMat);
        dome.position.y = isActive ? 2.4 : 1.7;
        dome.userData = { kind: 'station', item: st };
        group.add(dome);
        pickablesRef.current.push(dome);

        const hitGeo = new THREE.SphereGeometry(3.2, 10, 10);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.position.y = 1.8;
        hitMesh.userData = { kind: 'station', item: st };
        group.add(hitMesh);
        pickablesRef.current.push(hitMesh);

        markersGroup.add(group);
        addLabel(
          st.name.replace(/\s+(Research\s+)?(Station|Base)$/i, ''),
          latLngToVector3(st.lat, st.lng, GLOBE_RADIUS + (isActive ? 5.6 : 4.2)),
          'station',
          isActive
        );
      });
    }
  }, [icebergs, stations, activeItem, showIcebergs, showStations, showTrack]);

  return (
    <div className="absolute inset-0 w-full h-full bg-slate-950 overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
      <div ref={labelsContainerRef} className="absolute inset-0 pointer-events-none overflow-hidden" />

      {/* Subtle status badge when texture finishes or falls back */}
      <div className="pointer-events-none absolute left-3 bottom-16 z-[1500] hidden sm:flex items-center gap-2 bg-slate-950/75 backdrop-blur-md border border-slate-800 px-2.5 py-1 rounded-full text-[10px] font-mono text-slate-400">
        <span className={`w-1.5 h-1.5 rounded-full ${textureStatus === 'hd' ? 'bg-emerald-400' : 'bg-cyan-400 animate-pulse'}`} />
        <span>
          {textureStatus === 'hd'
            ? '3D BLUE MARBLE HD'
            : textureStatus === 'fallback'
            ? '3D OFFLINE BASEMAP'
            : 'LOADING HD TEXTURES...'}
        </span>
      </div>

      {/* Hover Tooltip */}
      {hovered && (
        <div
          style={{
            left: Math.min(hovered.x + 14, window.innerWidth - 220),
            top: Math.max(hovered.y - 14, 12),
          }}
          className="fixed z-[3500] pointer-events-none bg-slate-950/92 backdrop-blur-md border border-cyan-500/40 rounded-xl px-3 py-2 shadow-2xl max-w-[210px]"
        >
          <div className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                hovered.kind === 'iceberg' ? 'bg-cyan-400' : 'bg-rose-500'
              }`}
            />
            <span className="text-[11px] font-bold text-white truncate">{hovered.item.name}</span>
          </div>
          <div className="text-[10px] font-mono text-slate-400 mt-0.5">
            {formatCoord(hovered.item.lat, hovered.item.lng)}
          </div>
          {hovered.kind === 'iceberg' ? (
            <div className="text-[10px] text-emerald-400 font-mono mt-0.5">
              {hovered.item.area_km2} km² • {hovered.item.speed_kts} kts
            </div>
          ) : (
            <div className="text-[10px] text-rose-300 font-medium mt-0.5">
              {hovered.item.operator} • {hovered.item.country}
            </div>
          )}
        </div>
      )}
    </div>
  );
}