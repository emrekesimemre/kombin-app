import type { Ref } from 'react';

export function ClothImage({ src, alt, ref }: { src?: string; alt: string; ref?: Ref<HTMLImageElement> }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img crossOrigin="anonymous" referrerPolicy="no-referrer" className="cloth-image" ref={ref} src={src} alt={alt} loading={ref ? 'eager' : 'lazy'} />;
}
