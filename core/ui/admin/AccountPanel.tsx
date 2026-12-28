import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '../../lib/client';
import { TextField } from '../TextField';
import { usePageNotices } from '../usePageNotices';
import { errorMessage, useAdmin } from './context';

export function AccountPanel() {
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
