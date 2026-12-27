import { ReactNode, useState } from 'react';
import { resolveDataPath } from './DataPathHelper';

interface CoverProps {
  dataPath: string;
  name: string;
  extension?: string;
  alt: string;
  className: string;
  fallback?: ReactNode;
}

/** An album's cover: the 500 px one, else the small one, else `fallback` */
const Cover = ({ dataPath, name, extension = 'jpg', alt, className, fallback = null }: CoverProps) => {
  const [failures, setFailures] = useState(0);
  const file = [`${name}-500.${extension}`, `${name}.${extension}`][failures];

  if (!file) return fallback;

  return (
    <img
      src={resolveDataPath(dataPath, file)}
      alt={alt}
      loading="lazy"
      className={className}
      onError={() => setFailures(failures + 1)}
    />
  );
};

export default Cover;
