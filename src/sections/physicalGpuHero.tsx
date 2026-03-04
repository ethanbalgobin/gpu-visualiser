import { useEffect, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

gsap.registerPlugin(ScrollTrigger);

type AnchorName = "fans" | "pcie" | "vram" | "ports";

export function PhysicalGpuHero() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);

  const fanPivotsRef = useRef<THREE.Object3D[]>([]);
  const manualSpinEnabledRef = useRef<boolean>(true);

  useEffect(() => {
    const section = sectionRef.current;
    const stageWrap = stageWrapRef.current;
    const host = canvasHostRef.current;
    const labelLayer = labelLayerRef.current;
    if (!section || !stageWrap || !host || !labelLayer) return;

    // ---------- Renderer (open stage, no clipping box) ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    // Camera: stable product shot
    const camera = new THREE.PerspectiveCamera(
      35,
      host.clientWidth / host.clientHeight,
      0.1,
      200
    );
    camera.position.set(0, 0.15, 20.0); // TODO: change the last value to zoom in or out

    // We look at the origin; we will center the *presentation group* at origin.
    const lookAtTarget = new THREE.Vector3(0, 0.05, 0);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.22));
    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(5, 6, 8);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.55);
    fill.position.set(-6, 2, 3);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 0.7);
    rim.position.set(0, 2, -8);
    scene.add(rim);

    // ---------- DOM labels ----------
    const labelEls: Record<AnchorName, HTMLElement> = {
      fans: labelLayer.querySelector('[data-label="fans"]') as HTMLElement,
      pcie: labelLayer.querySelector('[data-label="pcie"]') as HTMLElement,
      ports: labelLayer.querySelector('[data-label="ports"]') as HTMLElement,
      vram: labelLayer.querySelector('[data-label="vram"]') as HTMLElement,
    };
    gsap.set(Object.values(labelEls), { opacity: 0, y: 10, filter: "blur(6px)" });

    // Anchors (we parent these to the presentation group later)
    const anchors: Record<AnchorName, THREE.Object3D> = {
      fans: new THREE.Object3D(),
      pcie: new THREE.Object3D(),
      vram: new THREE.Object3D(),
      ports: new THREE.Object3D(),
    };

    // ---------- Helpers ----------
    const toLower = (s: string) => (s ?? "").toLowerCase();

    const findByNameContains = (root: THREE.Object3D, needle: string) => {
      const hits: THREE.Object3D[] = [];
      root.traverse((o) => {
        if (toLower(o.name).includes(needle)) hits.push(o);
      });
      return hits;
    };

    const findFans = (root: THREE.Object3D) => {
      const out: THREE.Object3D[] = [];
      root.traverse((o) => {
        const n = toLower(o.name);
        if (n.includes("fan") || n.includes("rotor")) out.push(o);
      });
      return out;
    };

    const makePivotAtObject = (root: THREE.Object3D, obj: THREE.Object3D) => {
      obj.updateWorldMatrix(true, true);
      const wp = new THREE.Vector3();
      obj.getWorldPosition(wp);

      const pivot = new THREE.Object3D();
      pivot.position.copy(wp);
      root.add(pivot);
      pivot.attach(obj);
      return pivot;
    };

    const setAnchorFromObject = (
      anchor: THREE.Object3D,
      obj: THREE.Object3D,
      localOffset = new THREE.Vector3()
    ) => {
      obj.updateWorldMatrix(true, true);
      const p = new THREE.Vector3();
      obj.getWorldPosition(p);
      anchor.position.copy(p.add(localOffset));
    };

    // Project 3D anchor -> 2D coords (relative to stage only)
    const worldToScreen = (pos: THREE.Vector3) => {
      const v = pos.clone().project(camera);
      const x = (v.x * 0.5 + 0.5) * host.clientWidth;
      const y = (-v.y * 0.5 + 0.5) * host.clientHeight;
      return { x, y, visible: v.z < 1 };
    };

    const placeLabel = (name: AnchorName, offsetPx = { x: 18, y: -18 }) => {
      const el = labelEls[name];
      const a = anchors[name];

      const p = new THREE.Vector3();
      a.getWorldPosition(p);
      const s = worldToScreen(p);

      el.style.transform = `translate(${s.x + offsetPx.x}px, ${s.y + offsetPx.y}px) translateZ(0)`;
      el.style.display = s.visible ? "block" : "none";
    };

    // ---------- Presentation group (this is the “fix centering” key) ----------
    // Everything GPU-related goes under this group.
    const present = new THREE.Group();
    scene.add(present);

    // Add anchors to present so they stay aligned with GPU transforms
    Object.values(anchors).forEach((a) => present.add(a));

    const normalizeToPresentationSpace = (obj: THREE.Object3D) => {
      // Compute bounds
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      // Move model so bounds center is at origin of "present"
      obj.position.sub(center);

      // Scale to a stable visible size
      const maxDim = Math.max(size.x, size.y, size.z);
      const targetMaxDim = 6.2;
      obj.scale.setScalar(targetMaxDim / maxDim);

      // Visual centering bias (because RTX models have skewed bounding boxes)
      // Adjust X slightly so it sits centered in the stage
      // Positive moves GPU right, negative moves left
      obj.position.x += 2;  // <- KEY: centers your model based on screenshot
      obj.position.y -= 0.05;
    };

    // ---------- Load GLB ----------
    const loader = new GLTFLoader();
    let gpuRoot: THREE.Object3D | null = null;
    let mixer: THREE.AnimationMixer | null = null;

    loader.load(
      "/models/rtx3080.glb",
      (gltf) => {
        gpuRoot = gltf.scene;
        present.add(gpuRoot);

        normalizeToPresentationSpace(gpuRoot);

        const hasAnimations = !!(gltf.animations && gltf.animations.length > 0);
        if (hasAnimations) {
          mixer = new THREE.AnimationMixer(gpuRoot);
          for (const clip of gltf.animations) mixer.clipAction(clip).play();
        }

        // Fan pivots
        const fans = findFans(gpuRoot).slice(0, 6);
        const pivots: THREE.Object3D[] = [];
        for (const f of fans) pivots.push(makePivotAtObject(present, f));
        fanPivotsRef.current = pivots;
        manualSpinEnabledRef.current = !hasAnimations;

        // Anchors
        const pcieObj =
          findByNameContains(gpuRoot, "pcie")[0] ??
          findByNameContains(gpuRoot, "connector")[0] ??
          null;

        const portsObj =
          findByNameContains(gpuRoot, "port")[0] ??
          findByNameContains(gpuRoot, "io")[0] ??
          null;

        const vramObj =
          findByNameContains(gpuRoot, "vram")[0] ??
          findByNameContains(gpuRoot, "memory")[0] ??
          null;

        if (fans[0]) setAnchorFromObject(anchors.fans, fans[0], new THREE.Vector3(0, 0.35, 0));
        else setAnchorFromObject(anchors.fans, gpuRoot, new THREE.Vector3(-1.0, 0.4, 0.8));

        if (pcieObj) setAnchorFromObject(anchors.pcie, pcieObj, new THREE.Vector3(0.1, 0.2, 0));
        else setAnchorFromObject(anchors.pcie, gpuRoot, new THREE.Vector3(0.8, -0.65, 0.9));

        if (portsObj) setAnchorFromObject(anchors.ports, portsObj, new THREE.Vector3(0.0, 0.35, 0));
        else setAnchorFromObject(anchors.ports, gpuRoot, new THREE.Vector3(2.0, 0.1, -0.2));

        if (vramObj) setAnchorFromObject(anchors.vram, vramObj, new THREE.Vector3(0.0, 0.35, 0));
        else setAnchorFromObject(anchors.vram, gpuRoot, new THREE.Vector3(0.0, -0.25, 0.2));

        ScrollTrigger.refresh();
      },
      undefined,
      (err) => console.error("Failed to load GLB:", err)
    );

    // ---------- Scroll movie (pin section) ----------
    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: section,
        start: "top top",
        end: "+=3200",
        scrub: true,
        pin: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
    });

    // Keep motion subtle and centered
    tl.to(camera.position, { z: 6.8, y: 0.22, duration: 0.9, ease: "power2.inOut" }, 0);

    tl.to(labelEls.fans, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.45 }, 0.35);
    tl.to(labelEls.fans, { opacity: 0, y: -6, duration: 0.25 }, 1.0);

    tl.to(camera.position, { z: 6.1, y: 0.16, duration: 1.0, ease: "power2.inOut" }, 1.05);
    tl.to(labelEls.pcie, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.45 }, 1.25);
    tl.to(labelEls.pcie, { opacity: 0, y: -6, duration: 0.25 }, 1.95);

    tl.to(camera.position, { x: 0.55, y: 0.24, z: 5.7, duration: 1.05, ease: "power2.inOut" }, 2.05);
    tl.to(labelEls.ports, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.45 }, 2.25);
    tl.to(labelEls.ports, { opacity: 0, y: -6, duration: 0.25 }, 2.95);

    tl.to(camera.position, { x: 0.0, y: 1.0, z: 5.2, duration: 1.1, ease: "power2.inOut" }, 3.05);
    tl.to(labelEls.vram, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.45 }, 3.25);
    tl.to(labelEls.vram, { opacity: 0, y: -6, duration: 0.25 }, 3.95);

    // ---------- Render loop ----------
    const clock = new THREE.Clock();
    let raf = 0;

    const render = () => {
      const dt = clock.getDelta();
      if (mixer) mixer.update(dt);

      if (manualSpinEnabledRef.current) {
        for (const p of fanPivotsRef.current) p.rotation.z += dt * 6.0;
      }

      camera.lookAt(lookAtTarget);

      placeLabel("fans");
      placeLabel("pcie");
      placeLabel("ports");
      placeLabel("vram");

      renderer.render(scene, camera);
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    const onResize = () => {
      renderer.setSize(host.clientWidth, host.clientHeight);
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      ScrollTrigger.refresh();
    };
    window.addEventListener("resize", onResize);

    ScrollTrigger.refresh();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      tl.scrollTrigger?.kill();
      tl.kill();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <section ref={sectionRef} className="relative bg-black">
      {/* Text block */}
      <div className="mx-auto w-full max-w-6xl px-6 md:px-8 pt-20 pb-10">
        <p className="text-white/60 tracking-wider uppercase text-xs">GPU • Physical Breakdown</p>
        <h1 className="mt-3 text-5xl md:text-7xl font-semibold leading-tight">
          Meet the hardware
          <span className="block text-white/50">then watch it think.</span>
        </h1>
        <p className="mt-5 text-white/60 max-w-3xl">
          Scroll to explore fans, PCIe, I/O, and memory — then we’ll dive into the simulator.
        </p>
      </div>

      {/* Stage (open, no rounded box required) */}
      <div className="mx-auto w-full max-w-6xl px-6 md:px-8 pb-16">
        <div
          ref={stageWrapRef}
          className="relative h-[72vh] md:h-[78vh]"
        >
          <div ref={canvasHostRef} className="absolute inset-0" />

          <div ref={labelLayerRef} className="pointer-events-none absolute inset-0">
            <Callout dataLabel="fans" title="Fans" body="Move air through the heatsink fins." />
            <Callout dataLabel="pcie" title="PCIe Edge" body="Power + high-speed lanes to the motherboard." />
            <Callout dataLabel="ports" title="Display I/O" body="HDMI / DisplayPort outputs." />
            <Callout dataLabel="vram" title="VRAM" body="High-bandwidth memory close to the GPU." />
          </div>

          {/* background glow */}
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute -top-40 left-1/2 h-[720px] w-[720px] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl" />
            <div className="absolute bottom-0 right-0 h-[580px] w-[580px] rounded-full bg-white/5 blur-3xl" />
            <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/55 to-transparent" />
          </div>
        </div>

        <div className="mt-4 text-xs text-white/45">
          Tip: scroll slowly — the camera and labels are scrubbed to scroll position.
        </div>
      </div>
    </section>
  );
}

function Callout({
  title,
  body,
  dataLabel,
}: {
  title: string;
  body: string;
  dataLabel: string;
}) {
  return (
    <div
      data-label={dataLabel}
      style={{ transform: "translate(-9999px, -9999px)" }}
      className="absolute w-[280px] rounded-2xl border border-white/12 bg-black/45 px-4 py-3 backdrop-blur"
    >
      <div className="text-xs text-white/60">{title}</div>
      <div className="mt-1 text-sm font-medium text-white/90">{body}</div>
    </div>
  );
}