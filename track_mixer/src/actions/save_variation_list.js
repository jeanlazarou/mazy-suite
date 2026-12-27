import { useMixStore } from '../state/store';
import { serializeVariationList } from '../model/variation';
import { downloadBlob } from '../utils';

// Download variations.json with the variations to keep with the song. The site
// is only files: whoever looks after the song uploads it next to mix.json.
export const saveVariationList = (variations) => {
  const json = JSON.stringify(serializeVariationList(variations), null, 1) + '\n';
  downloadBlob(new Blob([json], { type: 'application/json' }), 'variations.json');
  useMixStore.setState({ published: variations });
};
