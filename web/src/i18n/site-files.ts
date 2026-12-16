// Site-wide message files besides messages/<locale>.json: messages/site/<name>.<locale>.json, deep-merged like the utility
// groups (search, favourites, settings, guides…). Separate files so parallel work on the site never edits the same file.
export const SITE_MESSAGE_FILES = ["trust"] as const;
