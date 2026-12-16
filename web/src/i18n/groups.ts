// The message groups merged into messages/<locale>.json (messages/groups/<group>.<locale>.json). One per data file in
// src/data/utilities, so parallel work on different tools never edits the same file.
export const MESSAGE_GROUPS = ["dev", "studio"] as const;
