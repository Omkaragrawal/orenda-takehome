// The hero: the system's five layers as stacked glass panes, with rupee particles
// flowing up from the lender (outside systems) through the ledger to the agents.
// Loaded after first paint; still image when motion is reduced; CSS fallback without WebGL.
import {
  AdditiveBlending, NormalBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, EdgesGeometry, Group,
  LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, PerspectiveCamera, Points,
  PointsMaterial, Raycaster, Scene, Vector2, WebGLRenderer,
} from 'three';

export type HeroApi = { highlight(i: number | null): void; setTheme(dark: boolean): void };

const LAYERS = 5;
const GAP = 1.15;

export function initHero(
  canvas: HTMLCanvasElement,
  onHover: (i: number | null) => void,
  onPick: (i: number) => void,
): HeroApi | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch {
    return null;
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(9.5, 6.2, 9.5);
  camera.lookAt(0, 0, 0);

  const accent = new Color('#f5a524');
  const group = new Group();
  scene.add(group);

  const panes: Mesh[] = [];
  const edges: LineSegments[] = [];
  for (let i = 0; i < LAYERS; i++) {
    const y = (LAYERS - 1 - i - (LAYERS - 1) / 2) * GAP; // layer 0 (users) on top
    const geo = new BoxGeometry(4.2, 0.06, 2.8);
    const pane = new Mesh(geo, new MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.06, depthWrite: false }));
    pane.position.y = y;
    pane.userData.index = i;
    const edge = new LineSegments(new EdgesGeometry(geo), new LineBasicMaterial({ color: accent, transparent: true, opacity: 0.45 }));
    edge.position.y = y;
    group.add(pane, edge);
    panes.push(pane);
    edges.push(edge);
  }

  // Rupee particles rising from the bottom layer to the top.
  const COUNT = 420; // drawn still when motion is reduced
  const top = ((LAYERS - 1) / 2) * GAP;
  const pos = new Float32Array(COUNT * 3);
  const speed = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 3.6;
    pos[i * 3 + 1] = -top + Math.random() * top * 2;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
    speed[i] = 0.004 + Math.random() * 0.012;
  }
  const pgeo = new BufferGeometry();
  pgeo.setAttribute('position', new BufferAttribute(pos, 3));
  const pmat = new PointsMaterial({ color: accent, size: 0.05, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false });
  group.add(new Points(pgeo, pmat));

  let hovered: number | null = null;
  const paint = () => {
    panes.forEach((p, i) => {
      const on = i === hovered;
      (p.material as MeshBasicMaterial).opacity = on ? 0.22 : 0.06;
      (edges[i].material as LineBasicMaterial).opacity = on ? 1 : 0.45;
    });
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  const ray = new Raycaster();
  const ndc = new Vector2();
  const pick = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(panes)[0];
    return hit ? (hit.object.userData.index as number) : null;
  };
  canvas.addEventListener('pointermove', (e) => {
    const i = pick(e);
    if (i !== hovered) {
      hovered = i;
      paint();
      onHover(i);
      canvas.style.cursor = i === null ? 'default' : 'pointer';
    }
  });
  canvas.addEventListener('pointerleave', () => {
    hovered = null;
    paint();
    onHover(null);
  });
  canvas.addEventListener('click', (e) => {
    const i = pick(e);
    if (i !== null) onPick(i);
  });

  let mouseX = 0;
  window.addEventListener('pointermove', (e) => (mouseX = e.clientX / innerWidth - 0.5), { passive: true });

  // The loop runs only while the hero is on screen and the tab is visible.
  let visible = true;
  let running = false;
  const wake = () => {
    if (!reduced && visible && !document.hidden && !running) {
      running = true;
      requestAnimationFrame(frame);
    }
  };
  new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    wake();
  }).observe(canvas);
  document.addEventListener('visibilitychange', wake);

  let t = 0;
  function frame() {
    if (!visible || document.hidden) {
      running = false;
      return;
    }
    {
      t += 0.005;
      group.rotation.y = Math.sin(t) * 0.18 + mouseX * 0.25;
      for (let i = 0; i < COUNT; i++) {
        let y = pos[i * 3 + 1] + speed[i];
        if (y > top) y = -top;
        pos[i * 3 + 1] = y;
      }
      pgeo.attributes.position.needsUpdate = true;
      renderer.render(scene, camera);
    }
    requestAnimationFrame(frame);
  }
  if (reduced) renderer.render(scene, camera);
  else wake();

  return {
    highlight(i) {
      hovered = i;
      paint();
      if (reduced) renderer.render(scene, camera);
    },
    setTheme(dark) {
      const c = new Color(dark ? '#f5a524' : '#b86e00');
      panes.forEach((p) => (p.material as MeshBasicMaterial).color.copy(c));
      edges.forEach((e) => (e.material as LineBasicMaterial).color.copy(c));
      pmat.color.copy(c);
      pmat.blending = dark ? AdditiveBlending : NormalBlending;
      pmat.needsUpdate = true;
      if (reduced) renderer.render(scene, camera);
    },
  };
}
