import { useState } from 'react';
import { ArrowRight, KeyRound, ShieldAlert, Trash2 } from 'lucide-react';
import { getConnectionMode } from '../../../lib/connectionMode';
import type { RouterDiscoveryCandidate } from '../../../types/router.types';

interface RouterAuthFormProps {
  candidate: RouterDiscoveryCandidate | null;
  connecting: boolean;
  error: string | null;
  onConnect: (options: {
    username?: string;
    password?: string;
    saveCredentials: boolean;
    useSavedCredentials: boolean;
  }) => void;
  onForgetCredentials: () => Promise<void>;
  onOpenDashboardReadOnly: () => void;
}

export function RouterAuthForm({
  candidate,
  connecting,
  error,
  onConnect,
  onForgetCredentials,
  onOpenDashboardReadOnly,
}: RouterAuthFormProps) {
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [saveCredentials, setSaveCredentials] = useState(true);
  const [useNewPassword, setUseNewPassword] = useState(false);

  if (!candidate) return null;

  if (!candidate.isReachable) {
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Router Unreachable
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              No response was received from <span className="font-mono">{candidate.ipAddress}</span>.
              Ensure your computer is connected to this router&apos;s network or test a different router
              IPv4 address above.
            </p>
            <button
              type="button"
              onClick={onOpenDashboardReadOnly}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Inspect Historical / Local Monitoring Dashboard
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!candidate.requiresCredentials) {
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3. Connect in Local LAN Monitoring Mode
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          No router administrator login is required or supported for this unverified router model.
          NetWatch will connect to <span className="font-mono">{candidate.ipAddress}</span> for gateway
          reachability and LAN device discovery via{' '}
          {getConnectionMode() === 'standalone'
            ? 'the on-device NetWatch scanner'
            : 'the Windows monitoring agent'}
          .
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
          >
            {error}
          </div>
        ) : null}

        <button
          type="button"
          disabled={connecting}
          onClick={() =>
            onConnect({
              saveCredentials: false,
              useSavedCredentials: false,
            })
          }
          className="mt-4 inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
        >
          {connecting ? 'Connecting...' : 'Open Monitoring Dashboard'}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </section>
    );
  }

  const showSavedMode = candidate.hasSavedCredentials && !useNewPassword;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (showSavedMode) {
      onConnect({
        saveCredentials: true,
        useSavedCredentials: true,
      });
      return;
    }

    onConnect({
      username: username.trim() || undefined,
      password,
      saveCredentials,
      useSavedCredentials: false,
    });
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-slate-600 dark:text-slate-300" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            3. Router Administrator Authentication
          </h2>
        </div>
        {candidate.hasSavedCredentials ? (
          <button
            type="button"
            onClick={() => void onForgetCredentials()}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Forget saved password
          </button>
        ) : null}
      </div>

      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Authenticate directly against{' '}
        <span className="font-medium text-slate-700 dark:text-slate-200">
          {candidate.detectedBrand} {candidate.detectedModel}
        </span>{' '}
        (<span className="font-mono">{candidate.ipAddress}</span>). Credentials are never exposed to the
        UI or written to logs.
      </p>

      {error ? (
        <div
          role="alert"
          className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        {showSavedMode ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
            <p className="font-medium">
              Saved encrypted administrator credentials are ready for {candidate.ipAddress}.
            </p>
            <button
              type="button"
              onClick={() => setUseNewPassword(true)}
              className="mt-1 underline hover:no-underline"
            >
              Use a different router password
            </button>
          </div>
        ) : (
          <>
            {candidate.recommendedAdapter !== 'mercusys-mw301r' ? (
              <div>
                <label
                  htmlFor="router-username"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Router Admin Username
                </label>
                <input
                  id="router-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  placeholder="admin"
                />
              </div>
            ) : null}

            <div>
              <label
                htmlFor="router-admin-password"
                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Router Administrator Password
              </label>
              <input
                id="router-admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your router admin password"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-slate-400"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={saveCredentials}
                onChange={(e) => setSaveCredentials(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
              />
              Save router credentials securely (AES-256 encrypted) for future restarts
            </label>
          </>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={connecting}
            className="inline-flex items-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            {connecting ? 'Authenticating with Router...' : 'Connect & Open Dashboard'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          {useNewPassword && candidate.hasSavedCredentials ? (
            <button
              type="button"
              onClick={() => setUseNewPassword(false)}
              className="rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
