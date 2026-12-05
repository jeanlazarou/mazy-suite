// What the studio takes from the player's own sources, so that the list of
// themes, the way a marker is read and the preview's messages can never drift
// from the player that draws the previews.
export {
  DEFAULT_THEME,
  DESCRIPTION_THEMES,
  THEME_FAMILIES,
  familyOf,
  themeMarker,
} from '../../player/src/descriptionThemes.js';

export { colorMarker } from '../../player/src/descriptionColor.js';

export { READY_MESSAGE, VIEW_MESSAGE } from '../../player/src/previewView.js';
