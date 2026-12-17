import Link from 'next/link';
import { useState } from 'react';
import { signOut } from 'next-auth/react';
import { ShieldCheck, Trash2 } from 'lucide-react';
import type { Activity } from '@/app/hooks/useActivity';
import type { useWardrobe } from '@/app/hooks/useWardrobe';
import { categoryName } from '@/lib/categories';
import { wearLabel } from '@/lib/calendar';
import { Skeleton } from '../Skeleton';
import { ActionDialog } from './ActionDialog';
import { ClothImage } from './ClothImage';
import { LoadError } from './LoadError';

export default function ProfileTab({ name, email, wardrobe, activity }: {
  name?: string | null;
  email?: string | null;
  wardrobe: ReturnType<typeof useWardrobe>;
  activity: Activity;
}) {
  const [confirm, setConfirm] = useState(false);
  const { clothes, wardrobeError, refreshWardrobe, isLoadingWardrobe } = wardrobe;
  const most = clothes.reduce<typeof clothes[number] | undefined>((best, item) =>
    (item.wearCount ?? 0) > (best?.wearCount ?? 0) ? item : best, undefined);

  async function deleteAccount() {
    const response = await fetch('/api/user', { method: 'DELETE', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error((await response.json()).error || 'Hesabın silinemedi. Lütfen tekrar dene.');
    await signOut({ callbackUrl: '/login' });
  }

  return (
    <section className="flow">
      <div><p className="eyebrow">Profil</p><h1>{name || 'Hesabım'}</h1><p className="muted">{email}</p></div>
      {wardrobeError ? <LoadError message={wardrobeError} retry={refreshWardrobe} /> :
        activity.error ? <LoadError message="İstatistikler alınamadı." retry={activity.retry} /> :
        <div className="panel flow">
          <dl className="profile-stats">
            <div><dt>Toplam parça</dt><dd>{isLoadingWardrobe ? <Skeleton className="skeleton-title" /> : clothes.length}</dd></div>
            <div><dt>Favori kombin</dt><dd>{activity.stats?.favorites ?? <Skeleton className="skeleton-title" />}</dd></div>
          </dl>
          <p className="eyebrow">En çok giydiğin parça</p>
          {isLoadingWardrobe ? <Skeleton className="skeleton-copy" /> : most ?
            <div className="row most-worn">
              <ClothImage src={most.imageUrl} alt={categoryName(most.category)} />
              <div><h2>{categoryName(most.category)}</h2><p className="muted">{wearLabel(most.wearCount, most.lastWornAt)}</p></div>
            </div> : <p className="muted">İlk giyim kaydından sonra burada göreceksin.</p>}
        </div>}
      <div className="panel flow">
        <h2><ShieldCheck size={22} />Verilerin ve gizlilik</h2>
        <p className="muted">Fotoğrafların, favorilerin ve giyim geçmişin hesabında saklanır. Fotoğraflar ekleme sırasında analiz için Gemini’ye gönderilir. Kombin önerilerinde parça bilgileri ve varsa hava durumu kullanılır.</p>
        <Link href="/gizlilik" className="privacy-link">Gizlilik, KVKK ve Kullanım Koşulları</Link>
        <button className="secondary" onClick={() => setConfirm(true)} aria-haspopup="dialog"><Trash2 />Hesabımı Sil</button>
      </div>
      {confirm && <ActionDialog title="Hesabın silinsin mi?" action="Hesabımı Sil"
        onClose={() => setConfirm(false)} onSubmit={deleteAccount}>
        <p>Hesabın, tüm kıyafetlerin, favorilerin ve giyim geçmişin kalıcı olarak silinecek. Bu işlem geri alınamaz.</p>
      </ActionDialog>}
    </section>
  );
}
