import { DESCRIPTION_THEMES } from "./descriptionThemes";

// Messages exchanged with the page embedding a description preview
export const VIEW_MESSAGE = "description-preview:view";
export const READY_MESSAGE = "description-preview:ready";

const FLAGS = ["timeline", "dark", "mobile"];

function asFlag(value) {
  if ([true, 1, "1", "true"].includes(value)) return true;
  if ([false, 0, "0", "false"].includes(value)) return false;

  return null;
}

// What a preview is asked to show, read from the URL or from a message. Only a
// known theme name and true/false flags are kept, anything else is left out
// so the current value stays: a message can never put markup on the page.
export function readView(source) {
  const view = {};

  if (!source || typeof source !== "object") return view;

  if (typeof source.theme === "string") {
    const theme = source.theme.trim().toLowerCase();

    if (DESCRIPTION_THEMES.includes(theme)) view.theme = theme;
  }

  FLAGS.forEach((flag) => {
    const value = asFlag(source[flag]);

    if (value !== null) view[flag] = value;
  });

  return view;
}
