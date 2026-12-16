import { LogOut } from 'lucide-react';

type HomeShellProps = {
  userName?: string | null;
  children: React.ReactNode;
  onSignOut: () => void;
};

export function Wordmark() {
  return <span className="wordmark">Dijital <em>Gardırobum</em></span>;
}

export default function HomeShell({ userName, children, onSignOut }: Readonly<HomeShellProps>) {
  return (
    <div className="shell">
      <header className="masthead">
        <Wordmark />
        <div className="account">
          <span>{userName || 'Stilist'}</span>
          <button aria-label="Çıkış yap" title="Çıkış yap" onClick={onSignOut}>
            <LogOut size={18} />
          </button>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
