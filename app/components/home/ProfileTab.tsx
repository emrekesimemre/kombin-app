import Link from 'next/link';
import { useState } from 'react';
import { signOut } from 'next-auth/react';
import { ChevronRight, ShieldCheck, Trash2 } from 'lucide-react';
import type { Activity } from '@/app/hooks/useActivity';
import type { useWardrobe } from '@/app/hooks/useWardrobe';
import { categoryName } from '@/lib/categories';
import { wearLabel } from '@/lib/calendar';
import { getMostWornClothes } from '@/lib/wardrobeInsights';
import { Skeleton } from '../Skeleton';
import { ActionDialog } from './ActionDialog';
import { ClothDetailSheet } from './ClothDetailSheet';
import { ClothImage } from './ClothImage';
import { LoadError } from './LoadError';
import type { ClothItem } from './types';

export default function ProfileTab({
  name,
  email,
  wardrobe,
  activity,
  onOpenWardrobe,
  onOpenFavorites,
  onAnchor,
}: {
  name?: string | null;
  email?: string | null;
  wardrobe: ReturnType<typeof useWardrobe>;
  activity: Activity;
  onOpenWardrobe: () => void;
  onOpenFavorites: () => void;
  onAnchor: (id: string) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [detail, setDetail] = useState<ClothItem | null>(null);
  const { clothes, wardrobeError, refreshWardrobe, isLoadingWardrobe } = wardrobe;
  const mostWorn = getMostWornClothes(clothes, 4);

  async function deleteAccount() {
    const response = await fetch('/api/user', { method: 'DELETE', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error((await response.json()).error || 'Hesabın silinemedi. Lütfen tekrar dene.');
    await signOut({ callbackUrl: '/login' });
  }

  return (
    <section className="flow">
      <div>
        <p className="eyebrow">
          Profil
          {activity.stats?.plan === 'pro' && (
            <span className="rounded-full border border-current px-2 normal-case tracking-normal">Pro</span>
          )}
        </p>
        <h1>{name || 'Hesabım'}</h1>
        <p className="muted">{email}</p>
      </div>
      {wardrobeError ? <LoadError message={wardrobeError} retry={refreshWardrobe} /> :
        activity.error ? <LoadError message="İstatistikler alınamadı." retry={activity.retry} /> :
        <div className="panel flow">
          <div className="profile-stats">
            <button
              type="button"
              className="profile-stat"
              aria-label={isLoadingWardrobe ? 'Toplam parça, yükleniyor' : `Toplam parça: ${clothes.length}, Dolabım sekmesini aç`}
              onClick={onOpenWardrobe}
            >
              <span className="stat-label">Toplam parça<ChevronRight size={14} aria-hidden="true" /></span>
              <span className="stat-value">{isLoadingWardrobe ? <Skeleton className="skeleton-title" /> : clothes.length}</span>
            </button>
            <button
              type="button"
              className="profile-stat"
              aria-label={activity.stats ? `Favori kombin: ${activity.stats.favorites}, Favoriler görünümünü aç` : 'Favori kombin, yükleniyor'}
              onClick={onOpenFavorites}
            >
              <span className="stat-label">Favori kombin<ChevronRight size={14} aria-hidden="true" /></span>
              <span className="stat-value">{activity.stats?.favorites ?? <Skeleton className="skeleton-title" />}</span>
            </button>
          </div>
          <p className="eyebrow">{mostWorn.isTie ? 'En çok giydiğin parçalar' : 'En çok giydiğin parça'}</p>
          {isLoadingWardrobe ? <Skeleton className="skeleton-copy" /> : mostWorn.items.length === 1 ? (
            <button
              type="button"
              className="row most-worn most-worn-button"
              aria-haspopup="dialog"
              onClick={() => setDetail(mostWorn.items[0])}
            >
              <ClothImage src={mostWorn.items[0].imageUrl} alt={categoryName(mostWorn.items[0].category)} />
              <div className="most-worn-info">
                <h2>{categoryName(mostWorn.items[0].category)}</h2>
                <p className="muted">{wearLabel(mostWorn.items[0].wearCount, mostWorn.items[0].lastWornAt)}</p>
              </div>
              <ChevronRight size={18} className="most-worn-chevron" aria-hidden="true" />
            </button>
          ) : mostWorn.items.length > 1 ? (
            <ul className="most-worn-list">
              {mostWorn.items.map(item => (
                <li key={item._id}>
                  <button
                    type="button"
                    className="row most-worn-row"
                    aria-haspopup="dialog"
                    onClick={() => setDetail(item)}
                  >
                    <ClothImage src={item.imageUrl} alt={categoryName(item.category)} />
                    <div className="most-worn-info">
                      <strong>{categoryName(item.category)}</strong>
                      <p className="muted">{wearLabel(item.wearCount, item.lastWornAt)}</p>
                    </div>
                    <ChevronRight size={16} className="most-worn-chevron" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="muted">İlk giyim kaydından sonra burada göreceksin.</p>}
        </div>}
      <div className="panel flow">
        <div className="preference-row">
          <div className="preference-copy">
            <strong id="headscarf-pref-label">Kombinlerde şal / eşarp öner</strong>
            <p className="muted" id="headscarf-pref-desc">
              Açıkken kombin önerilerine renk uyumlu bir şal veya eşarp da eklenir.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            className="toggle-switch"
            aria-checked={Boolean(activity.stats?.includeHeadscarf)}
            aria-labelledby="headscarf-pref-label"
            aria-describedby="headscarf-pref-desc"
            disabled={!activity.stats || activity.savingPreference}
            onClick={() => activity.updatePreference({ includeHeadscarf: !activity.stats?.includeHeadscarf })}
          >
            <span className="toggle-thumb" aria-hidden="true" />
          </button>
        </div>
        <div>
          <strong>Giyim tercihi</strong>
          <div className="choices">
            {(['standard', 'modest'] as const).map(coveragePreference => (
              <button key={coveragePreference} disabled={!activity.stats || activity.savingPreference}
                aria-pressed={(activity.stats?.coveragePreference ?? 'standard') === coveragePreference}
                onClick={() => activity.updatePreference({ coveragePreference })}>
                {coveragePreference === 'standard' ? 'Standart' : 'Uzun / Katmanlı'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="panel flow">
        <h2><ShieldCheck size={22} />Verilerin ve gizlilik</h2>
        <p className="muted">Fotoğrafların, favorilerin ve giyim geçmişin hesabında saklanır. Fotoğraflar ekleme sırasında analiz için Gemini’ye gönderilir. Kombin önerilerinde parça bilgileri ve varsa hava durumu kullanılır.</p>
        <Link href="/gizlilik" className="privacy-link">Gizlilik, KVKK ve Kullanım Koşulları</Link>
        <button className="secondary" onClick={() => setConfirm(true)} aria-haspopup="dialog"><Trash2 />Hesabımı Sil</button>
      </div>
      {detail && <ClothDetailSheet item={detail} onAnchor={onAnchor} onClose={() => setDetail(null)} onUpdate={wardrobe.updateCloth} />}
      {confirm && <ActionDialog title="Hesabın silinsin mi?" action="Hesabımı Sil"
        onClose={() => setConfirm(false)} onSubmit={deleteAccount}>
        <p>Hesabın, tüm kıyafetlerin, favorilerin ve giyim geçmişin kalıcı olarak silinecek. Bu işlem geri alınamaz.</p>
      </ActionDialog>}
    </section>
  );
}
