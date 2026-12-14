"use client";

import React, { Suspense, Component, type ReactNode } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { ModelAsset } from "@/lib/assets/component-assets";

/**
 * GLB/GLTF loader for component assets.
 *
 * A model file is drawn only when the asset record names one and the file is
 * present under `public/models`. Any load failure falls back to the procedural
 * model, so a missing download never breaks the workbench.
 */
function LoadedGlb({ asset }: { asset: ModelAsset }) {
  const { scene } = useGLTF(`/models/${asset.file}`);
  const cloned = React.useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    return copy;
  }, [scene]);

  return (
    <primitive
      object={cloned}
      scale={asset.scale}
      rotation={asset.rotation}
      position={asset.origin}
    />
  );
}

interface BoundaryState {
  failed: boolean;
}

class ModelErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function GlbAsset({ asset, fallback }: { asset: ModelAsset; fallback: ReactNode }) {
  if (!asset.file) return <>{fallback}</>;
  return (
    <ModelErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <LoadedGlb asset={asset} />
      </Suspense>
    </ModelErrorBoundary>
  );
}
