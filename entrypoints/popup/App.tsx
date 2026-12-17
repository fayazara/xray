import { useEffect, useMemo, useState } from 'react';
import {
  displayModeItem,
  newAccountEnabledItem,
  newAccountDaysItem,
  followsYouEnabledItem,
  viewsEnabledItem,
  personalProfilesItem,
  NEW_ACCOUNT_OPTIONS,
  type DisplayMode,
  type PersonalProfiles,
} from '@/utils/settings';
import './App.css';

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`toggle ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="knob" />
    </button>
  );
}

const Chevron = () => (
  <svg
    viewBox="0 0 24 24"
    width="14"
    height="14"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const TagIcon = () => (
  <svg
    viewBox="0 0 24 24"
    width="1em"
    height="1em"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.25"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M20 13 13 20l-9-9V4h7l9 9Z" />
    <circle cx="8.5" cy="8.5" r="1.25" fill="currentColor" stroke="none" />
  </svg>
);

const Logo = () => (
  <svg viewBox="0 0 512 512" width="22" height="22" fill="none" aria-hidden="true">
    <path
      fill="currentColor"
      fillRule="evenodd"
      clipRule="evenodd"
      d="M271.795 224.82L353.218 138.533H380.204L380.096 138.652L283.787 240.745L371.96 357.767C373.025 359.176 373.69 360.846 373.885 362.602C374.08 364.357 373.798 366.133 373.068 367.741C372.338 369.35 371.188 370.731 369.738 371.74C368.288 372.75 366.593 373.349 364.832 373.475H309.625C308.225 373.379 306.863 372.981 305.631 372.31C304.399 371.639 303.326 370.71 302.486 369.586L240.443 287.242L159.497 373.475H131.796L228.451 271.317L140.278 154.295C139.178 152.838 138.505 151.102 138.337 149.283C138.169 147.465 138.512 145.635 139.327 144C140.142 142.366 141.397 140.991 142.951 140.031C144.504 139.071 146.295 138.563 148.122 138.565H201.909C204.997 138.565 207.9 140.017 209.752 142.476L271.795 224.82ZM263.529 246.487C263.257 246.166 263.004 245.83 262.771 245.479L197.012 158.206H167.817L315.226 353.856H344.432L263.529 246.487Z"
    />
    <path
      stroke="currentColor"
      strokeWidth="30"
      d="M37 111V52C37 40.402 46.402 31 58 31H117M477 111V52C477 40.402 467.598 31 456 31H397M37 391V450C37 461.598 46.402 471 58 471H117M477 391V450C477 461.598 467.598 471 456 471H397"
    />
  </svg>
);

const PREVIEW_PROFILE = 'https://x.com/fayazara';

function PreviewAvatarImage() {
  const [failed, setFailed] = useState(false);
  if (failed) return <>F</>;
  return (
    <img
      src="https://github.com/fayazara.png?size=96"
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

/** A sample post header that reflects the current settings. */
function Preview({
  mode,
  newEnabled,
  followsYou,
}: {
  mode: DisplayMode;
  newEnabled: boolean;
  followsYou: boolean;
}) {
  return (
    <div className="preview" aria-label="Preview">
      <a
        className="preview-avatar"
        href={PREVIEW_PROFILE}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Fayaz Ahmed on X"
        title="@fayazara on X"
      >
        <PreviewAvatarImage />
      </a>
      <div className="preview-body">
        <div className="preview-head">
          <a className="preview-name" href={PREVIEW_PROFILE} target="_blank" rel="noopener noreferrer">
            Fayaz Ahmed
          </a>
          <span className="muted">@fayazara</span>
          <span className="count">{mode === 'compact' ? '53K' : '53K followers'}</span>
          {followsYou && <span className="pill">Follows you</span>}
          {newEnabled && (
            <span className="pill">
              New · 12d
            </span>
          )}
        </div>
        <div className="preview-text">
          <span className="line" style={{ width: '92%' }} />
          <span className="line" style={{ width: '64%' }} />
        </div>
      </div>
    </div>
  );
}

function formatCount(n: number): string {
  if (n >= 1_000_000)
    return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (n >= 1_000)
    return (n / 1_000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return String(n);
}

function PersonAvatar({ handle, src }: { handle: string; src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed)
    return (
      <span className="person-avatar" aria-hidden="true">
        {handle.charAt(0)}
      </span>
    );
  return (
    <span className="person-avatar" aria-hidden="true">
      <img
        src={src.replace(/_normal(\.[a-z]+)(\?.*)?$/i, '_x96$1$2')}
        alt=""
        onError={() => setFailed(true)}
      />
    </span>
  );
}

function People({ profiles }: { profiles: PersonalProfiles }) {
  const [query, setQuery] = useState('');
  const entries = useMemo(
    () =>
      Object.entries(profiles).sort(([, a], [, b]) => b.updatedAt - a.updatedAt),
    [profiles],
  );
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const visible = q
    ? entries.filter(
        ([key, p]) =>
          key.includes(q) ||
          (p.name ?? '').toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)) ||
          p.note.toLowerCase().includes(q),
      )
    : entries;

  async function remove(key: string) {
    const next = { ...(await personalProfilesItem.getValue()) };
    delete next[key];
    await personalProfilesItem.setValue(next);
  }

  return (
    <section className="section">
      <div className="section-head">
        <h2>People</h2>
        {entries.length > 0 && <span className="muted">{entries.length}</span>}
      </div>

      {entries.length === 0 ? (
        <div className="empty">
          <span className="empty-icon">
            <TagIcon />
          </span>
          <p>
            <b>No tags or notes yet</b>
            Click a follower count on X to remember who someone is.
          </p>
        </div>
      ) : (
        <>
          {entries.length > 4 && (
            <label className="search">
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.25"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                placeholder="Search people, tags, notes"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          <ul className="people">
            {visible.map(([key, p]) => {
              const handle = p.handle ?? key;
              return (
                <li key={key} className="person">
                  <a
                    className="person-link"
                    href={`https://x.com/${handle}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <PersonAvatar handle={handle} src={p.avatar} />
                    <span className="person-body">
                      <span className="person-id">
                        <span className="person-name">{p.name ?? `@${handle}`}</span>
                        {(p.name || p.followers !== undefined) && (
                          <span className="person-meta">
                            {[
                              p.name && `@${handle}`,
                              p.followers !== undefined &&
                                `${formatCount(p.followers)} followers`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </span>
                      {p.tags.length > 0 && (
                        <span className="person-tags">
                          {p.tags.map((t) => (
                            <span key={t} className="pill">
                              {t}
                            </span>
                          ))}
                        </span>
                      )}
                      {p.note && <span className="person-note">{p.note}</span>}
                    </span>
                  </a>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete tags and note for @${handle}`}
                    title="Delete"
                    onClick={() => void remove(key)}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                    </svg>
                  </button>
                </li>
              );
            })}
            {visible.length === 0 && <li className="no-match">No matches for “{query}”</li>}
          </ul>
        </>
      )}
    </section>
  );
}

function App() {
  const [mode, setMode] = useState<DisplayMode>('full');
  const [newEnabled, setNewEnabled] = useState(false);
  const [newDays, setNewDays] = useState(30);
  const [followsYou, setFollowsYou] = useState(false);
  const [views, setViews] = useState(true);
  const [profiles, setProfiles] = useState<PersonalProfiles>({});

  useEffect(() => {
    displayModeItem.getValue().then(setMode);
    newAccountEnabledItem.getValue().then(setNewEnabled);
    newAccountDaysItem.getValue().then(setNewDays);
    followsYouEnabledItem.getValue().then(setFollowsYou);
    viewsEnabledItem.getValue().then(setViews);
    personalProfilesItem.getValue().then(setProfiles);
    return personalProfilesItem.watch((v) => setProfiles(v ?? {}));
  }, []);

  return (
    <div className="xray-popup">
      <Preview mode={mode} newEnabled={newEnabled} followsYou={followsYou} />

      <section className="section">
        <div className="section-head">
          <h2>Display</h2>
        </div>
        <div className="group">
          <div className="group-row stacked">
            <span className="row-label">Follower count</span>
            <div className="segmented" role="radiogroup" aria-label="Follower count style">
              {(['full', 'compact'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  className={mode === m ? 'active' : ''}
                  onClick={() => {
                    setMode(m);
                    void displayModeItem.setValue(m);
                  }}
                >
                  {m === 'full' ? '53K followers' : '53K'}
                </button>
              ))}
            </div>
          </div>

          <div className="group-row">
            <div className="row-text">
              <span className="row-label">New account badge</span>
              <span className="row-hint">
                {newEnabled ? 'Younger than' : 'Flag recently created accounts'}
                {newEnabled && (
                  <span className="select-wrap">
                    <select
                      className="select"
                      aria-label="Account age threshold"
                      value={newDays}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setNewDays(v);
                        void newAccountDaysItem.setValue(v);
                      }}
                    >
                      {NEW_ACCOUNT_OPTIONS.map((o) => (
                        <option key={o.days} value={o.days}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <Chevron />
                  </span>
                )}
              </span>
            </div>
            <Toggle
              label="New account badge"
              checked={newEnabled}
              onChange={(v) => {
                setNewEnabled(v);
                void newAccountEnabledItem.setValue(v);
              }}
            />
          </div>

          <div className="group-row">
            <div className="row-text">
              <span className="row-label">Follows you badge</span>
              <span className="row-hint">On posts from people who follow you</span>
            </div>
            <Toggle
              label="Follows you badge"
              checked={followsYou}
              onChange={(v) => {
                setFollowsYou(v);
                void followsYouEnabledItem.setValue(v);
              }}
            />
          </div>

          <div className="group-row">
            <div className="row-text">
              <span className="row-label">Post views</span>
              <span className="row-hint">View counts on posts in your timeline</span>
            </div>
            <Toggle
              label="Post views"
              checked={views}
              onChange={(v) => {
                setViews(v);
                void viewsEnabledItem.setValue(v);
              }}
            />
          </div>
        </div>
      </section>

      <People profiles={profiles} />

      <footer className="footer">
        <span className="brand">
          <span className="logo">
            <Logo />
          </span>
          <span className="brand-text">
            <b>XRay</b>
            <span className="muted">Profile insights on X</span>
          </span>
        </span>
        <a
          href="https://github.com/fayazara/xray"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="XRay on GitHub"
          title="fayazara/xray on GitHub"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z" />
          </svg>
        </a>
      </footer>
    </div>
  );
}

export default App;
