import { memo, useCallback, useMemo, useRef, useState, useEffect } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, OrbitControls, useGLTF, Html } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

type Hotspot = {
  id: string;
  title: string;
  body: string;
  position: [number, number, number];
};

const HOTSPOTS: Hotspot[] = [
  {
    id: "fans",
    title: "Cooling Fans",
    body: "Dual axial fans push air through the heatsink fins to dissipate heat from the GPU die.",
    position: [0.0, -0.45, 0.55],
  },
  {
    id: "pcie",
    title: "PCIe Connector",
    body: "PCIe 4.0 x16 interface for power and high-speed data lanes to the motherboard.",
    position: [0.6, 0.3, -0.80],
  },
  {
    id: "ports",
    title: "Display Outputs",
    body: "HDMI 2.1 and DisplayPort 1.4a connectors for multi-monitor setups.",
    position: [0.5, 0.95, 0.1],
  },
  {
    id: "vram",
    title: "VRAM Modules",
    body: "10 GB GDDR6X memory providing high-bandwidth access for textures and buffers.",
    position: [-0.15, 0.05, 0.6],
  },
];

const ACCENT = "#67e8f9";


const HotspotMarker = memo(function HotspotMarker({
  worldPos,
  hotspot,
  active,
  onClick,
}: {
  worldPos: [number, number, number];
  hotspot: Hotspot;
  active: boolean;
  onClick: () => void;
}) {
  const groupRef = useRef<THREE.Group>(null!);
  const ringRef = useRef<THREE.Mesh>(null!);
  const _target = useMemo(() => new THREE.Vector3(), []);
  const { camera } = useThree();

  useFrame(({ clock }) => {
    if (!groupRef.current) return;

    /* ---- scale: smooth lerp + subtle breathing pulse when idle ---- */
    const breath = active ? 0 : Math.sin(clock.elapsedTime * 2.4) * 0.08;
    const t = (active ? 1.25 : 1.0) + breath;
    _target.set(t, t, t);
    groupRef.current.scale.lerp(_target, 0.12);

    /* ---- billboard: ring always faces the camera ---- */
    if (ringRef.current) {
      ringRef.current.quaternion.copy(camera.quaternion);
    }
  });

  return (
    <group position={worldPos} ref={groupRef}>
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "";
        }}
      >
        <sphereGeometry args={[0.055, 16, 16]} />
        <meshBasicMaterial visible={false} />
      </mesh>

      <mesh>
        <sphereGeometry args={[0.028, 16, 16]} />
        <meshStandardMaterial
          color={active ? "#ffffff" : ACCENT}
          emissive={active ? "#ffffff" : ACCENT}
          emissiveIntensity={active ? 1.4 : 0.6}
          toneMapped={false}
        />
      </mesh>

      {/* Ring — billboarded */}
      <mesh ref={ringRef}>
        <ringGeometry args={[0.038, 0.058, 32]} />
        <meshBasicMaterial
          color={active ? "#ffffff" : ACCENT}
          transparent
          opacity={active ? 0.55 : 0.3}
          toneMapped={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {active && (
        <mesh quaternion={camera.quaternion}>
          <ringGeometry args={[0.065, 0.082, 32]} />
          <meshBasicMaterial
            color="#ffffff"
            transparent
            opacity={0.15}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {active && (
        <Html center zIndexRange={[50, 0]}>
          <div
            className="hotspot-card-enter"
            style={{
              pointerEvents: "none",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            {/* Card */}
            <div
              className="rounded-xl border border-white/15 bg-black/85 backdrop-blur-xl
                          px-3.5 py-2.5 text-white shadow-2xl"
              style={{
                width: 210,
                fontSize: 12,
                overflowWrap: "break-word",
                lineHeight: 1.45,
              }}
            >
              <div
                className="uppercase tracking-wider font-semibold"
                style={{ fontSize: 10, marginBottom: 3, color: ACCENT }}
              >
                {hotspot.title}
              </div>
              <div className="font-medium text-white/90 leading-snug">
                {hotspot.body}
              </div>
            </div>

            <div
              style={{
                width: 1,
                height: 40,
                background: `linear-gradient(to bottom, ${ACCENT}55, transparent)`,
              }}
            />
          </div>
        </Html>
      )}
    </group>
  );
});


const PREFERRED_FAN_CLIP = "fan_600rpm";

class FanSpinner {
  mixer: THREE.AnimationMixer | null = null;

  setup(root: THREE.Object3D, animations: THREE.AnimationClip[]) {
    this.mixer = null;
    if (animations.length === 0) return;

    this.mixer = new THREE.AnimationMixer(root);

    const preferred = animations.filter((c) =>
      c.name.toLowerCase().includes(PREFERRED_FAN_CLIP),
    );

    if (preferred.length > 0) {
      for (const clip of preferred) {
        this.mixer.clipAction(clip).play();
      }
    } else {
      for (const clip of animations) {
        if (clip.name.toLowerCase().includes("static")) continue;
        this.mixer.clipAction(clip).play();
      }
    }
  }

  tick(delta: number) {
    if (this.mixer) this.mixer.update(delta);
  }
}

function Model({
  activeId,
  setActiveId,
}: {
  activeId: string | null;
  setActiveId: (id: string | null) => void;
}) {
  const { scene, animations } = useGLTF("/models/rtx3080.glb");

  const spinner = useMemo(() => new FanSpinner(), []);

  const { centerOffset, scaleFactor, halfExtents } = useMemo(() => {
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z);
    const sf = 1.4 / maxDim;

    spinner.setup(scene, animations ?? []);

    return {
      centerOffset: [
        -center.x,
        -center.y,
        -center.z,
      ] as [number, number, number],
      scaleFactor: sf,
      halfExtents: size.clone().multiplyScalar(0.5),
    };
  }, [scene, animations, spinner]);

  // Spin fans every frame
  useFrame((_, delta) => {
    spinner.tick(delta);
  });

  const worldPositions = useMemo(
    () =>
      HOTSPOTS.map(
        (h) =>
          [
            h.position[0] * halfExtents.x * scaleFactor,
            h.position[1] * halfExtents.y * scaleFactor,
            h.position[2] * halfExtents.z * scaleFactor,
          ] as [number, number, number],
      ),
    [halfExtents, scaleFactor],
  );

  return (
    <group onClick={() => setActiveId(null)}>
      <group scale={scaleFactor}>
        <group position={centerOffset}>
          <primitive object={scene} />
        </group>
      </group>

      {/* Hotspots at world-space positions */}
      {HOTSPOTS.map((h, i) => (
        <HotspotMarker
          key={h.id}
          worldPos={worldPositions[i]}
          hotspot={h}
          active={activeId === h.id}
          onClick={() => setActiveId(activeId === h.id ? null : h.id)}
        />
      ))}
    </group>
  );
}


function Controls() {
  const controlsRef = useRef<OrbitControlsImpl>(null!);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [spinning, setSpinning] = useState(true);

  const scheduleResume = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setSpinning(true), 2000);
  }, []);

  useEffect(() => {
    const c = controlsRef.current;
    if (!c) return;

    const dom = c.domElement as HTMLElement;
    dom.style.cursor = "grab";

    const onStart = () => {
      setSpinning(false);
      dom.style.cursor = "grabbing";
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
    const onEnd = () => {
      dom.style.cursor = "grab";
      scheduleResume();
    };

    c.addEventListener("start", onStart);
    c.addEventListener("end", onEnd);

    return () => {
      c.removeEventListener("start", onStart);
      c.removeEventListener("end", onEnd);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [scheduleResume]);

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      minDistance={2.5}
      maxDistance={5.5}
      minPolarAngle={Math.PI / 6}
      maxPolarAngle={Math.PI - Math.PI / 6}
      rotateSpeed={0.6}
      zoomSpeed={0.35}
      dampingFactor={0.06}
      enableDamping
      autoRotate={spinning}
      autoRotateSpeed={0.6}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
    />
  );
}


const CAMERA_CONFIG = {
  position: [0, 0.08, 3.8] as [number, number, number],
  fov: 32,
  near: 0.1,
  far: 100,
};

const GL_CONFIG = {
  antialias: true,
  alpha: true,
  powerPreference: "high-performance" as const,
  stencil: false,
  depth: true,
};

const DPR: [number, number] = [1, Math.min(window.devicePixelRatio, 2)];


export function GpuViewer() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null!);

  const handlePointerMissed = useCallback(() => setActiveId(null), []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const stop = (e: WheelEvent) => {
      e.stopPropagation();
    };

    el.addEventListener("wheel", stop, { passive: true });
    return () => el.removeEventListener("wheel", stop);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-[60vh] sm:h-[70vh] md:h-[78vh] w-full rounded-2xl md:rounded-3xl border border-white/10 bg-white/5 overflow-hidden"
    >
      <Canvas
        camera={CAMERA_CONFIG}
        gl={GL_CONFIG}
        dpr={DPR}
        onPointerMissed={handlePointerMissed}
      >
        <ambientLight intensity={0.35} />
        <directionalLight position={[5, 7, 9]} intensity={1.3} />
        <directionalLight position={[-6, 3, 4]} intensity={0.65} />
        <directionalLight position={[0, -2, -5]} intensity={0.4} />

        <Environment preset="city" />

        <Model activeId={activeId} setActiveId={setActiveId} />
        <Controls />
      </Canvas>

      <div className="pointer-events-none absolute inset-x-0 top-0 p-4 md:p-5">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/50 px-4 md:px-5 py-2 md:py-2.5 text-xs text-white/80 backdrop-blur-md shadow-lg">
          <span className="opacity-70 hidden sm:inline">Drag to rotate</span>
          <span className="opacity-40 hidden sm:inline">&middot;</span>
          <span className="opacity-70">Tap hotspots</span>
        </div>
      </div>

      <div className="absolute right-3 bottom-3 md:right-5 md:bottom-5 hidden md:block">
        <div className="rounded-2xl border border-white/15 bg-black/50 backdrop-blur-md p-3 md:p-4 text-xs text-white/75 w-[200px] md:w-[240px] shadow-xl">
          <div className="text-white/95 font-semibold mb-2 md:mb-3 text-xs md:text-sm">
            Explore Components
          </div>
          <div className="space-y-1.5">
            {HOTSPOTS.map((h) => (
              <button
                key={h.id}
                onClick={() => setActiveId(activeId === h.id ? null : h.id)}
                className={`w-full text-left rounded-xl px-3 py-2 transition-all duration-200 ${
                  activeId === h.id
                    ? "bg-white/15 text-white shadow-md"
                    : "hover:bg-white/8 text-white/70 hover:text-white/90"
                }`}
              >
                <div className="flex items-center gap-2">
                  <div
                    className="w-2 h-2 rounded-full transition-all"
                    style={{
                      backgroundColor:
                        activeId === h.id ? "#ffffff" : ACCENT,
                      boxShadow:
                        activeId === h.id
                          ? "0 0 6px rgba(255,255,255,0.5)"
                          : `0 0 6px ${ACCENT}55`,
                    }}
                  />
                  <span className="font-medium">{h.title}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

useGLTF.preload("/models/rtx3080.glb");
