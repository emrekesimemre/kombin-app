import type { Ref } from 'react';

export function ClothImage({ src, alt, ref }: { src?: string; alt: string; ref?: Ref<HTMLImageElement> }) {
  // Photos are already compressed data URLs or local blob previews.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="cloth-image" ref={ref} src={src} alt={alt} loading={ref ? 'eager' : 'lazy'} />;
}
