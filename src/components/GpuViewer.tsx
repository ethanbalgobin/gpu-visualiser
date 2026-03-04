import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, OrbitControls, useGLTF, Html } from "@react-three/drei";

type Hotspot = {
  id: string;
  title: string;
  body: string;
  // position in model space (we’ll tune these)
  position: [number, number, number];
};

const HOTSPOTS: Hotspot[] = [
  {
    id: "fans",
    title: "Fans",
    body: "Move air through the heatsink fins to keep the GPU cool.",
    position: [0.0, 0.25, 0.75],
  },
  {
    id: "pcie",
    title: "PCIe edge",
    body: "Power + high-speed lanes to the motherboard.",
    position: [0.45, -0.55, 0.55],
  },
  {
    id: "ports",
    title: "I/O ports",
    body: "Display outputs like HDMI / DisplayPort.",
    position: [1.2, 0.0, -0.2],
  },
  {
    id: "vram",
    title: "VRAM",
    body: "High-bandwidth memory close to the GPU die.",
    position: [0.0, -0.15, 0.2],
  },
];

function HotspotMarker({
  hotspot,
  active,
  onClick,
}: {
  hotspot: Hotspot;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <group position={hotspot.position}>
      {/* clickable dot */}
      <mesh onClick={onClick}>
        <sphereGeometry args={[0.03, 16, 16]} />
        <meshStandardMaterial
          color={active ? "#ffffff" : "#9ca3af"}
          emissive={active ? "#ffffff" : "#000000"}
          emissiveIntensity={active ? 0.9 : 0.0}
        />
      </mesh>

      {/* subtle ring */}
      <mesh>
        <ringGeometry args={[0.05, 0.08, 32]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={active ? 0.35 : 0.15} />
      </mesh>

      {/* tooltip card (DOM) */}
      {active && (
        <Html
          transform
          distanceFactor={10}
          style={{ pointerEvents: "none" }}
          position={[0.12, 0.08, 0]}
        >
          <div className="w-[260px] rounded-2xl border border-white/10 bg-black/60 backdrop-blur px-4 py-3 text-white shadow-xl">
            <div className="text-xs text-white/60">{hotspot.title}</div>
            <div className="mt-1 text-sm font-medium text-white/90">{hotspot.body}</div>
          </div>
        </Html>
      )}
    </group>
  );
}

function Model({ activeId, setActiveId }: { activeId: string | null; setActiveId: (id: string | null) => void }) {
  const groupRef = useRef<THREE.Group>(null!);
  const { scene } = useGLTF("/models/rtx3080.glb");

  // Normalize to a consistent size + center
  const normalized = useMemo(() => {
    const root = scene.clone(true);

    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    root.position.sub(center);

    const maxDim = Math.max(size.x, size.y, size.z);
    const targetMaxDim = 2.2; // viewer-scale
    const s = targetMaxDim / maxDim;
    root.scale.setScalar(s);

    // optional visual bias (if model “looks” off-center)
    root.position.x += 0.08;

    return root;
  }, [scene]);

  // Optional: slow idle rotation if no user interaction
  useFrame(() => {
    if (!groupRef.current) return;
  });

  return (
    <group ref={groupRef}>
      <primitive object={normalized} />

      {/* hotspots in the same coordinate space as the normalized model */}
      {HOTSPOTS.map((h) => (
        <HotspotMarker
          key={h.id}
          hotspot={h}
          active={activeId === h.id}
          onClick={() => setActiveId(activeId === h.id ? null : h.id)}
        />
      ))}
    </group>
  );
}

export function GpuViewer() {
  const [activeId, setActiveId] = useState<string | null>("fans");

  return (
    <div className="relative h-[78vh] w-full rounded-3xl border border-white/10 bg-white/5 overflow-hidden">
      <Canvas camera={{ position: [0, 0.2, 3.2], fov: 30 }}>
        <ambientLight intensity={0.3} />
        <directionalLight position={[4, 6, 8]} intensity={1.2} />
        <directionalLight position={[-6, 2, 3]} intensity={0.6} />

        <Environment preset="city" />

        <Model activeId={activeId} setActiveId={setActiveId} />

        <OrbitControls
          enablePan={false}
          minDistance={2.0}
          maxDistance={5.0}
          rotateSpeed={0.7}
          dampingFactor={0.08}
          enableDamping
        />
      </Canvas>

      {/* top UI */}
      <div className="pointer-events-none absolute inset-x-0 top-0 p-5">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-4 py-2 text-xs text-white/70 backdrop-blur">
          Drag to rotate • Tap hotspots to explore
        </div>
      </div>

      {/* optional hotspot list */}
      <div className="absolute right-5 bottom-5 hidden md:block">
        <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur p-3 text-xs text-white/70 w-[220px]">
          <div className="text-white/90 font-medium mb-2">Hotspots</div>
          <div className="space-y-1">
            {HOTSPOTS.map((h) => (
              <button
                key={h.id}
                onClick={() => setActiveId(h.id)}
                className={`w-full text-left rounded-lg px-2 py-1 ${
                  activeId === h.id ? "bg-white/10 text-white" : "hover:bg-white/5"
                }`}
              >
                {h.title}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

useGLTF.preload("/models/rtx3080.glb");