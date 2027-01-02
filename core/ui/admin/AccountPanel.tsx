import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiRequest } from '../../lib/client';
import { TextField } from '../TextField';
import { usePageNotices } from '../usePageNotices';
import { errorMessage, fieldMessage, useAdmin } from './context';

/** The Admin's own account: their username and their password, each changed with the current password. */
export function AccountPanel({ username, onUsername }: { username: string; onUsername: (username: string) => void }) {
  return (
    <div className="admin-stack">
      <ChangeUsername username={username} onChanged={onUsername} />
      <ChangePassword />
    </div>
  );
}

function ChangeUsername({ username, onChanged }: { username: string; onChanged: (username: string) => void }) {
  const admin = useAdmin();
  const { t } = admin;
  const notices = usePageNotices();
  const [name, setName] = useState(username);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    notices.clear();
    try {
      const changed = await apiRequest<{ username: string }>('/api/admin/username', { method: 'POST', json: { currentPassword: password, username: name } });
      setName(changed.username);
      setPassword('');
      setError('');
      onChanged(changed.username);
      notices.show('success', t.usernameChanged);
    } catch (caught) {
      setError(caught instanceof ApiError && caught.fields?.length ? fieldMessage(caught.fields[0], t.username, admin) : errorMessage(caught, admin));
    }
  };

  return (
    <section className="admin-panel" aria-labelledby="username-title">
      <h2 id="username-title">{t.changeUsername}</h2>
      <form className="form-stack admin-form" onSubmit={(event) => void submit(event)}>
        <TextField label={t.username} value={name} onChange={(change) => setName(change.target.value)}
          autoComplete="username" autoCapitalize="none" required maxLength={64} />
        <TextField label={t.currentPassword} type="password" value={password} onChange={(change) => setPassword(change.target.value)}
          autoComplete="current-password" required />
        {error && <p className="error-note" role="alert">{error}</p>}
        <div className="form-actions"><button className="button button-primary" type="submit">{t.changeUsername}</button></div>
      </form>
    </section>
  );
}

function ChangePassword() {
  const admin = useAdmin();
  const { t } = admin;
  const notices = usePageNotices();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    notices.clear();
    if (next !== confirm) {
      setError(t.passwordsDiffer);
      return;
    }
    try {
      await apiRequest('/api/admin/password', { method: 'POST', json: { currentPassword: current, newPassword: next } });
      setCurrent('');
      setNext('');
      setConfirm('');
      setError('');
      notices.show('success', t.passwordChanged);
    } catch (caught) {
      setError(errorMessage(caught, admin));
    }
  };

  return (
    <section className="admin-panel" aria-labelledby="account-title">
      <h2 id="account-title">{t.changePassword}</h2>
      <form className="form-stack admin-form" onSubmit={(event) => void submit(event)}>
        <TextField label={t.currentPassword} type="password" value={current} onChange={(change) => setCurrent(change.target.value)}
          autoComplete="current-password" required />
        <TextField label={t.newPassword} type="password" value={next} onChange={(change) => setNext(change.target.value)}
          autoComplete="new-password" required minLength={12} help={t.passwordHint} />
        <TextField label={t.confirmPassword} type="password" value={confirm} onChange={(change) => setConfirm(change.target.value)}
          autoComplete="new-password" required />
        {error && <p className="error-note" role="alert">{error}</p>}
        <div className="form-actions"><button className="button button-primary" type="submit">{t.changePassword}</button></div>
      </form>
    </section>
  );
}
