import { useEffect, useRef, useState } from 'react';
import type { MockUser, Provider } from '../lib/types';

const labels = { line: 'LINE', google: 'Google' } as const;

export function LoginDialog({
  users,
  close,
  login,
}: {
  users: MockUser[];
  close: () => void;
  login: (
    selection: { provider: Provider } & ({ userId: string } | { name: string }),
  ) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [selection, setSelection] = useState(users[0]?.id ?? '');
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      id="login-dialog"
      ref={dialog}
      aria-labelledby="login-title"
      onClose={close}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      onClick={(event) => {
        if (!pending && event.target === dialog.current) dialog.current.close();
      }}
    >
      <form
        className="detail-body"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!provider || pending) return;
          setPending(true);
          setError('');
          try {
            await login({
              provider,
              ...(selection ? { userId: selection } : { name }),
            });
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : 'ログインできませんでした。',
            );
            setPending(false);
          }
        }}
      >
        <div className="card-top">
          <h2 id="login-title">ログイン</h2>
          <button
            type="button"
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            閉じる
          </button>
        </div>
        <p>
          現在はモックログインです。実際の LINE / Google
          アカウントとは接続しません。
        </p>
        <div className="filters" role="group" aria-label="プロバイダ">
          {(['line', 'google'] as const).map((choice) => (
            <button
              type="button"
              key={choice}
              disabled={pending}
              aria-pressed={choice === provider}
              onClick={() => setProvider(choice)}
            >
              {labels[choice]}
            </button>
          ))}
        </div>
        {provider && (
          <>
            <label className="field">
              {labels[provider]}でログインするアカウント
              <select
                disabled={pending}
                value={selection}
                onChange={(event) => setSelection(event.target.value)}
              >
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name}
                    {user.providers.includes(provider) && '（連携済み）'}
                  </option>
                ))}
                <option value="">新しいアカウントを作る</option>
              </select>
            </label>
            {!selection && (
              <label className="field">
                名前
                <input
                  autoComplete="nickname"
                  required
                  maxLength={50}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
            )}
            <button
              className="primary"
              disabled={pending || (!selection && !name.trim())}
            >
              ログインする
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </form>
    </dialog>
  );
}
