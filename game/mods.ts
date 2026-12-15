import { DEFAULT_MODS, PATHS } from "./data";
import type { Mods, World } from "./types";

export function getMods(world: World): Mods {
  const p = PATHS.find((x) => x.id === world.player.pathId);
  return { ...DEFAULT_MODS, ...(p?.mods || {}) };
}
