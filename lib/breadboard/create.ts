import type { PlacedBreadboard } from "@/types/components";

let counter = 0;

/** A new 830-point board at a free spot on the bench. */
export function createBreadboard(
  position: [number, number, number] = [0, 0, 2.4],
  name?: string,
  device: 0 | 1 | 2 | 3 = 0,
): PlacedBreadboard {
  counter += 1;
  return {
    id: `breadboard-${Date.now().toString(36)}-${counter}`,
    name: name ?? `Breadboard ${counter}`,
    position,
    rotation: 0,
    splitRails: true,
    device,
  };
}
