// SPDX-License-Identifier: GPL-3.0-or-later
// Developer, text and security utilities. Keep in step with src/data/utilities/dev.json.
import type { UtilityLoader } from "../registry";

export const dev: Record<string, UtilityLoader> = {
  "uuid-generator": () => import("./UuidGenerator"),
};
