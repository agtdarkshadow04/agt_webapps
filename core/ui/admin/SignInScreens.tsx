import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '../../lib/client';
import { formatTranslation } from '../../lib/translations';
import { TextField } from '../TextField';
import { TitleBar } from '../TitleBar';
import { errorMessage, useAdmin } from './context';

/** First run: creates the Admin with the setup password (AUTH-5). */
export function SetupScreen({ configured, onDone }: { configured: boolean; onDone: () => void }) {
  const admin = useAdmin();
  const { t } = admin;
  const variable = { variable: admin.definition.setupPasswordVariable };
  const [form, setForm] = useState({ setupPassword: '', username: '', password: '', confirm: '' });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (form.password !== form.confirm) {
      setMessage(t.passwordsDiffer);
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/setup', {
        method: 'POST',
        json: { setupPassword: form.setupPassword, username: form.username, password: form.password },
      });
      onDone();
    } catch (error) {
      setMessage(errorMessage(error, admin));
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof typeof form, label: string, autoComplete: string, help?: string) => (
    <TextField label={label} type={key === 'username' ? 'text' : 'password'} value={form[key]} autoComplete={autoComplete} required
      help={help} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
  );
  return (
    <section className="admin-sign-in" aria-labelledby="admin-title">
      <TitleBar id="admin-title" title={t.setupTitle} />
      {!configured ? (
        <p className="admin-notice danger" role="alert">{formatTranslation(t.setupPasswordMissing, variable)}</p>
      ) : (
        <form className="form-stack" onSubmit={(event) => void submit(event)}>
          <p>{formatTranslation(t.setupIntro, variable)}</p>
          {field('setupPassword', t.setupPassword, 'off')}
          {field('username', t.username, 'username')}
          {field('password', t.newPassword, 'new-password', t.passwordHint)}
          {field('confirm', t.confirmPassword, 'new-password')}
          {message && <p className="error-note" role="alert">{message}</p>}
          <div className="form-actions"><button className="button button-primary" type="submit" disabled={busy}>{t.createAdmin}</button></div>
        </form>
      )}
    </section>
  );
}

export function LoginScreen({ onDone, notice }: { onDone: () => void; /** Why the last session ended. */ notice: string }) {
  const admin = useAdmin();
  const { t, pt } = admin;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/admin/login', { method: 'POST', json: { username, password } });
      onDone();
    } catch (error) {
      setMessage(errorMessage(error, admin));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="admin-sign-in" aria-labelledby="admin-title">
      <TitleBar id="admin-title" title={pt.signIn} />
      {notice && <p className="success-note" role="status">{notice}</p>}
      <form className="form-stack" onSubmit={(event) => void submit(event)}>
        <TextField label={t.username} value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required />
        <TextField label={t.password} type="password" value={password} onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password" required />
        {message && <p className="error-note" role="alert">{message}</p>}
        <div className="form-actions"><button className="button button-primary" type="submit" disabled={busy}>{pt.signIn}</button></div>
      </form>
    </section>
  );
}
