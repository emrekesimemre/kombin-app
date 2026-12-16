export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={`skeleton ${className}`} aria-hidden="true" />;
}

function PiecePlaceholders({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div key={index}>
      <Skeleton className="skeleton-photo" />
      <Skeleton className="skeleton-caption" />
    </div>
  ));
}

export function WardrobeSkeleton() {
  return (
    <div className="pieces" role="status" aria-label="Dolap yükleniyor">
      <PiecePlaceholders count={6} />
    </div>
  );
}

export function FavoritesSkeleton() {
  return (
    <div className="flow" role="status" aria-label="Favoriler yükleniyor">
      {[0, 1, 2].map(index => (
        <div className="panel flow" key={index}>
          <div className="card-heading"><Skeleton className="skeleton-title" /><Skeleton className="skeleton-icon" /></div>
          <div className="pieces small"><PiecePlaceholders count={3} /></div>
          <Skeleton className="skeleton-copy" />
        </div>
      ))}
    </div>
  );
}

export function WeatherSkeleton() {
  return (
    <div className="weather panel" role="status" aria-label="Hava durumu yükleniyor">
      <Skeleton /><Skeleton /><Skeleton />
    </div>
  );
}

export function OutfitSkeleton() {
  return (
    <div className="panel flow" role="status" aria-label="Kombin hazırlanıyor">
      <div className="eyebrow">Kombin hazırlanıyor</div>
      <div className="lookbook-preview">
        <Skeleton /><Skeleton /><Skeleton />
      </div>
      <Skeleton className="skeleton-copy" />
    </div>
  );
}
