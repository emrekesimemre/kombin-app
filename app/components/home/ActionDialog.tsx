import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { LoaderCircle, X } from 'lucide-react';

type ActionDialogProps = {
  title: string;
  action: string;
  children: ReactNode;
  sheet?: boolean;
  onClose: () => void;
  onSubmit: () => Promise<void>;
};

export function ActionDialog({ title, action, children, sheet, onClose, onSubmit }: ActionDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await onSubmit();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error && cause.name === 'Error'
        ? cause.message : 'İşlem tamamlanamadı. Bağlantını kontrol edip tekrar dene.');
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className={sheet ? 'action-dialog detail-sheet' : 'action-dialog'}
      aria-labelledby={titleId} onCancel={event => {
        event.preventDefault();
        if (!pending) onClose();
      }} onClick={event => {
        if (!pending && event.target === event.currentTarget) onClose();
      }}>
      <form className="flow" onSubmit={submit} aria-busy={pending}>
        <div className="card-heading">
          <h2 id={titleId}>{title}</h2>
          {sheet && <button className="icon-action" type="button" disabled={pending} aria-label="Kapat" onClick={onClose}>
            <X size={20} />
          </button>}
        </div>
        <fieldset className="flow" disabled={pending}>{children}</fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          <button className="secondary" type="button" disabled={pending} onClick={onClose}>Vazgeç</button>
          <button className="primary" type="submit" disabled={pending}>
            {pending && <LoaderCircle className="spin" />}{action}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function DeleteDialog({ kind, onClose, onConfirm }: {
  kind: 'cloth' | 'favorite';
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const cloth = kind === 'cloth';
  return (
    <ActionDialog title={cloth ? 'Kıyafet silinsin mi?' : 'Favorilerden kaldırılsın mı?'}
      action={cloth ? 'Kıyafeti sil' : 'Kaldır'} onClose={onClose} onSubmit={onConfirm}>
      <p className="muted">{cloth
        ? 'Bu parça dolabından ve kayıtlı kombinlerinden kalıcı olarak silinecek.'
        : 'Yalnızca bu kombin favorilerinden kaldırılacak. Parçalar dolabında kalacak.'}</p>
    </ActionDialog>
  );
}
