import { gradeGate } from "../domain/progress";
import type { SaveData } from "../domain/types";

interface SceneHost {
  scene: { start: (key: string, data?: { mode: string }) => void };
}

/**
 * Empty grades close learn and battle.
 * Auto-open leaves grades ready. A parent who turned every pack off is sent to the page
 * that asks them to open one. That page does not write grades.
 */
export function redirectUngraded(host: SceneHost, save: SaveData): boolean {
  const gate = gradeGate(save);
  if (gate === "ready") return false;
  host.scene.start("grades", { mode: gate });
  return true;
}
