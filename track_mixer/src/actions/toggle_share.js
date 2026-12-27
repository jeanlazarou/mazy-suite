import { useMixStore } from '../state/store';

export const toggleShare = () => {
  useMixStore.setState((s) => ({ shareOpen: !s.shareOpen }));
};
