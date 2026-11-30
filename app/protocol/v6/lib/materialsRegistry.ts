import data from "../../../data/materials/autodrive.json";
import type { MaterialsFile } from "../../../lib/materialsRegistry";
export function getMaterialsForTopic(_topic: "autodrive"): MaterialsFile {
  return data as MaterialsFile;
}
