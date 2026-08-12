"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Line, OrbitControls, Stars } from "@react-three/drei";
import * as THREE from "three";
import type { ShipmentRoute } from "@/lib/types";

const GLOBE_R = 1.6;

function latLngToVec3(lat: number, lng: number, radius = GLOBE_R): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

function buildArcPoints(
  start: THREE.Vector3,
  end: THREE.Vector3,
  altitude: number
): THREE.Vector3[] {
  const mid = start.clone().add(end).multiplyScalar(0.5);
  mid.normalize().multiplyScalar(GLOBE_R + altitude);
  const curve = new THREE.CubicBezierCurve3(
    start,
    start.clone().lerp(mid, 0.55),
    end.clone().lerp(mid, 0.55),
    end
  );
  return curve.getPoints(48);
}

function Earth() {
  const meshRef = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (meshRef.current) meshRef.current.rotation.y += dt * 0.05;
  });

  return (
    <group>
      <mesh ref={meshRef}>
        <sphereGeometry args={[GLOBE_R, 64, 64]} />
        <meshStandardMaterial
          color="#0d1f2d"
          emissive="#0a3d3a"
          emissiveIntensity={0.25}
          metalness={0.35}
          roughness={0.55}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[GLOBE_R + 0.01, 48, 48]} />
        <meshBasicMaterial
          color="#2ec4b6"
          wireframe
          transparent
          opacity={0.12}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[GLOBE_R + 0.08, 32, 32]} />
        <meshBasicMaterial
          color="#2ec4b6"
          transparent
          opacity={0.06}
          side={THREE.BackSide}
        />
      </mesh>
    </group>
  );
}

function RouteArc({ route, index }: { route: ShipmentRoute; index: number }) {
  const start = useMemo(
    () => latLngToVec3(route.origin.lat, route.origin.lng),
    [route.origin.lat, route.origin.lng]
  );
  const end = useMemo(
    () => latLngToVec3(route.destination.lat, route.destination.lng),
    [route.destination.lat, route.destination.lng]
  );
  const points = useMemo(
    () => buildArcPoints(start, end, 0.28 + (index % 5) * 0.04),
    [start, end, index]
  );
  const curve = useMemo(() => {
    const mid = start.clone().add(end).multiplyScalar(0.5);
    mid.normalize().multiplyScalar(GLOBE_R + 0.28 + (index % 5) * 0.04);
    return new THREE.CubicBezierCurve3(
      start,
      start.clone().lerp(mid, 0.55),
      end.clone().lerp(mid, 0.55),
      end
    );
  }, [start, end, index]);

  const markerRef = useRef<THREE.Mesh>(null);
  const color =
    route.status === "critical"
      ? "#e76f51"
      : route.status === "delayed"
        ? "#f4a261"
        : "#2ec4b6";

  useFrame((state) => {
    if (!markerRef.current) return;
    const t = (route.progress * 0.85 + (state.clock.elapsedTime * 0.05) % 0.15) % 1;
    markerRef.current.position.copy(curve.getPoint(Math.min(0.99, t)));
  });

  return (
    <group>
      <Line points={points} color={color} lineWidth={1.5} transparent opacity={0.7} />
      <mesh ref={markerRef}>
        <sphereGeometry args={[0.035, 12, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <HubDot lat={route.origin.lat} lng={route.origin.lng} />
      <HubDot lat={route.destination.lat} lng={route.destination.lng} />
    </group>
  );
}

function HubDot({ lat, lng }: { lat: number; lng: number }) {
  const pos = useMemo(() => latLngToVec3(lat, lng, GLOBE_R + 0.02), [lat, lng]);
  return (
    <mesh position={pos}>
      <sphereGeometry args={[0.028, 10, 10]} />
      <meshBasicMaterial color="#f4a261" />
    </mesh>
  );
}

function Scene({ routes }: { routes: ShipmentRoute[] }) {
  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[4, 3, 2]} intensity={1.1} color="#dff7f3" />
      <pointLight position={[-3, -2, -4]} intensity={0.4} color="#f4a261" />
      <Stars radius={80} depth={40} count={2500} factor={3} fade speed={0.4} />
      <Earth />
      {routes.slice(0, 16).map((r, i) => (
        <RouteArc key={r.id} route={r} index={i} />
      ))}
      <OrbitControls
        enablePan={false}
        minDistance={3.2}
        maxDistance={7}
        autoRotate
        autoRotateSpeed={0.35}
      />
    </>
  );
}

export function GlobeCanvas({ routes }: { routes: ShipmentRoute[] }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);

  return (
    <div className="relative h-full min-h-[360px] w-full overflow-hidden rounded-xl">
      <div className="pointer-events-none absolute inset-0 z-10 grid-atmosphere" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-ink-950/80 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-20 bg-gradient-to-t from-ink-950/90 to-transparent" />
      {ready ? (
        <Canvas
          camera={{ position: [0, 1.2, 4.2], fov: 42 }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, alpha: true }}
        >
          <color attach="background" args={["#070b12"]} />
          <Scene routes={routes} />
        </Canvas>
      ) : (
        <div className="flex h-full min-h-[360px] items-center justify-center">
          <p className="font-mono text-xs tracking-widest text-signal-cyan animate-pulse">
            INITIALIZING TWIN…
          </p>
        </div>
      )}
      <div className="pointer-events-none absolute bottom-4 left-4 z-20 animate-fade-up">
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-signal-cyan/80">
          Digital twin · live arcs
        </p>
        <p className="mt-1 text-xs text-signal-mist">
          {routes.length} active trajectories
        </p>
      </div>
    </div>
  );
}
