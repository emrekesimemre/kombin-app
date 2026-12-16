import { RefreshCw } from 'lucide-react';

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="panel state-card">
      <h2 role="alert">{message}</h2>
      <p className="muted">Bağlantını kontrol edip yeniden deneyebilirsin.</p>
      <button className="secondary" onClick={retry}><RefreshCw />Tekrar Dene</button>
    </div>
  );
}
