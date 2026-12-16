"use client";

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { getProviders, signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, CircleAlert, LoaderCircle } from 'lucide-react';
import { Wordmark } from '../components/home/HomeShell';

const screens = {
  login: {
    label: 'Giriş', title: <>Hoş <em>geldin</em></>,
    subtitle: 'Kişisel gardırobuna giriş yap.', action: 'Giriş yap',
  },
  register: {
    label: 'Yeni hesap', title: <>Hesap <em>oluştur</em></>,
    subtitle: 'Kişisel gardırobunu oluşturmaya başla.', action: 'Kayıt ol',
  },
  forgot: {
    label: 'Şifre sıfırlama · 1 / 2', title: <>Şifreni mi <em>unuttun?</em></>,
    subtitle: 'Hesabına bağlı e-posta adresine 6 haneli bir kod gönderelim.', action: 'Kod gönder',
  },
  reset: {
    label: 'Şifre sıfırlama · 2 / 2', title: <>Yeni <em>şifre</em></>,
    subtitle: 'Bu adresle bir hesabın varsa kod e-postana gelecek. Kod 15 dakika geçerli. Yeni kod istemek için 1 dakika bekle.', action: 'Şifremi güncelle',
  },
};
type Screen = keyof typeof screens;

function GoogleIcon() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 18 18">
      <path fill="#4285F4" d="M17.64 9.205c0-.638-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.909c1.702-1.567 2.683-3.875 2.683-6.614Z"/>
      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.957-2.18l-2.91-2.26c-.805.54-1.836.86-3.047.86-2.344 0-4.328-1.582-5.036-3.71H.957v2.332A9 9 0 0 0 9 18Z"/>
      <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.68 9c0-.593.102-1.17.284-1.71V4.958H.957a9.01 9.01 0 0 0 0 8.084Z"/>
      <path fill="#EA4335" d="M9 3.58c1.322 0 2.508.454 3.441 1.346l2.581-2.581C13.463.89 11.426 0 9 0A9 9 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58Z"/>
    </svg>
  );
}

function OAuthError() {
  const params = useSearchParams();
  return params.has('error') ? (
    <p role="alert"><CircleAlert size={18} />Google ile giriş tamamlanamadı. Lütfen tekrar dene.</p>
  ) : null;
}

class AuthFormError extends Error {}

async function postAuth(path: string, body: Record<string, string>) {
  const res = await fetch('/api/auth/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || !data.success) throw new AuthFormError(data.error || 'İşlem tamamlanamadı.');
  return data.message as string;
}

export default function Login() {
  const router = useRouter();
  const [screen, setScreen] = useState<Screen>('login');
  const [pending, setPending] = useState<'google' | 'form' | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const loading = pending !== null;
  const isLogin = screen === 'login';
  const canSignIn = isLogin || screen === 'register';
  const copy = screens[screen];

  function changeScreen(next: Screen, message = '') {
    setPassword('');
    setCode('');
    setError('');
    setNotice(message);
    setScreen(next);
  }

  async function googleLogin() {
    setPending('google');
    setError('');
    try {
      const providers = await getProviders();
      if (!providers?.google) {
        setError('Google ile giriş şu anda kullanılamıyor.');
        return;
      }
      await signIn('google', { callbackUrl: '/' });
    } catch {
      setError('Google bağlantısı kurulamadı. Lütfen tekrar dene.');
    } finally {
      setPending(null);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending('form');
    setError('');
    setNotice('');
    try {
      if (screen === 'forgot') {
        await postAuth('forgot-password', { email });
        changeScreen('reset');
        return;
      }
      if (screen === 'reset') {
        const message = await postAuth('reset-password', { email, code, newPassword: password });
        changeScreen('login', message);
        return;
      }
      if (screen === 'register') await postAuth('register', { name, email, password });
      const result = await signIn('credentials', { redirect: false, email, password });
      if (!result?.ok || result.error) {
        setError(result?.error || 'Giriş yapılamadı.');
        return;
      }
      router.push('/');
    } catch (cause) {
      setError(cause instanceof AuthFormError
        ? cause.message : 'Bağlantını kontrol edip tekrar dene.');
    } finally {
      setPending(null);
    }
  }

  return (
    <main className="login shell">
      <Wordmark />
      <div className="panel auth flow">
        <div>
          <p className="eyebrow">{copy.label}</p>
          <h1>{copy.title}</h1>
          <p className="muted">{copy.subtitle}</p>
        </div>
        {canSignIn && (
          <>
            <button className="secondary" disabled={loading} onClick={googleLogin}>
              {pending === 'google' ? <LoaderCircle className="spin" /> : <GoogleIcon />}
              Google ile Devam Et
            </button>
            <div className="auth-divider">veya</div>
          </>
        )}
        <form onSubmit={handleSubmit} className="flow" aria-busy={loading}>
          {screen === 'register' && <label>İsim<input autoComplete="name" required value={name}
            onChange={e => setName(e.target.value)} placeholder="Adın" /></label>}
          {screen !== 'reset' ? (
            <label>E-posta<input type="email" autoComplete="email" required value={email} readOnly={loading}
              onChange={e => setEmail(e.target.value)} placeholder="sen@örnek.com" /></label>
          ) : (
            <label>6 haneli kod <span className="muted">{email}</span>
              <input className="reset-code" autoComplete="one-time-code" inputMode="numeric"
                required pattern="[0-9]{6}" maxLength={6} value={code} placeholder="000000"
                onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
            </label>
          )}
          {screen !== 'forgot' && (
            <label>{screen === 'reset' ? 'Yeni şifre' : 'Şifre'}
              <input type="password" required autoComplete={isLogin ? 'current-password' : 'new-password'}
                minLength={isLogin ? undefined : 6} value={password} onChange={e => setPassword(e.target.value)}
                placeholder={isLogin ? '••••••••' : 'En az 6 karakter'} />
            </label>
          )}
          {error ? <p role="alert"><CircleAlert size={18} />{error}</p> :
            notice ? <p role="status">{notice}</p> :
            isLogin && <Suspense fallback={null}><OAuthError /></Suspense>}
          <button className="primary" disabled={loading}>
            {pending === 'form' ? <><LoaderCircle className="spin" />Bekleniyor…</> :
              <>{copy.action}<ArrowRight /></>}
          </button>
        </form>
        {isLogin && (
          <button className="auth-link" disabled={loading} onClick={() => changeScreen('forgot')}>
            Şifremi Unuttum
          </button>
        )}
        {screen === 'reset' && (
          <button className="auth-link" disabled={loading} onClick={() => changeScreen('forgot')}>
            E-postayı değiştir veya yeni kod iste
          </button>
        )}
        <p className="switch">
          {canSignIn && (isLogin ? 'Hesabın yok mu? ' : 'Zaten üye misin? ')}
          <button disabled={loading} onClick={() => changeScreen(isLogin ? 'register' : 'login')}>
            {isLogin ? 'Kayıt ol' : canSignIn ? 'Giriş yap' : 'Girişe dön'}
          </button>
        </p>
      </div>
      <Link href="/gizlilik" className="privacy-link">Gizlilik, KVKK ve Kullanım Koşulları</Link>
    </main>
  );
}
