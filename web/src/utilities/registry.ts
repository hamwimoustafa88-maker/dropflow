// SPDX-License-Identifier: GPL-3.0-or-later
// slug -> lazy component, one map per group (see src/lib/utilities.ts). Only the opened tool's code is downloaded.
import type { ComponentType } from "react";
import { dev } from "./dev";
import { studio } from "./studio";

export type UtilityLoader = () => Promise<{ default: ComponentType }>;

export const LOADERS: Readonly<Record<string, UtilityLoader>> = { ...dev, ...studio };
