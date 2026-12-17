import {
  displayModeItem,
  newAccountEnabledItem,
  newAccountDaysItem,
  followsYouEnabledItem,
  personalProfilesItem,
  viewsEnabledItem,
  type DisplayMode,
  type PersonalProfiles,
} from '@/utils/settings';

interface UserInfo {
  followers?: number;
  createdAt?: number; // ms epoch
  followsYou?: boolean;
  avatar?: string; // profile image URL
  name?: string; // display name
}

// Runs in the isolated world (default). Receives user data from the MAIN-world
// interceptor via window.postMessage, reads the user's preferences from
// storage, and injects badges into the timeline.
export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  runAt: 'document_start',
  async main() {
    // screen_name (lowercased) -> info
    const users = new Map<string, UserInfo>();
    // post id -> view count
    const postViews = new Map<string, number>();

    let displayMode: DisplayMode = await displayModeItem.getValue();
    let newAccountEnabled = await newAccountEnabledItem.getValue();
    let newAccountDays = await newAccountDaysItem.getValue();
    let followsYouEnabled = await followsYouEnabledItem.getValue();
    let personalProfiles: PersonalProfiles =
      await personalProfilesItem.getValue();
    let viewsEnabled = await viewsEnabledItem.getValue();

    // ---- receive data from the MAIN-world interceptor -------------------
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const data = event.data;
      if (
        data?.__xrayViews === true &&
        typeof data.tweetId === 'string' &&
        typeof data.views === 'number'
      ) {
        if (postViews.get(data.tweetId) !== data.views) {
          postViews.set(data.tweetId, data.views);
          scheduleInject();
        }
        return;
      }
      if (!data || data.__xrayFollowers !== true) return;
      if (typeof data.screenName !== 'string') return;

      const key = data.screenName.toLowerCase();
      const prev = users.get(key) ?? {};
      const next: UserInfo = { ...prev };
      let changed = false;

      if (typeof data.followers === 'number' && prev.followers !== data.followers) {
        next.followers = data.followers;
        changed = true;
      }
      if (typeof data.createdAt === 'number' && prev.createdAt !== data.createdAt) {
        next.createdAt = data.createdAt;
        changed = true;
      }
      if (typeof data.followsYou === 'boolean' && prev.followsYou !== data.followsYou) {
        next.followsYou = data.followsYou;
        changed = true;
      }
      // Avatar and name are only used by the editor and the popup's people
      // list, so they don't need a timeline re-render.
      if (typeof data.avatar === 'string') next.avatar = data.avatar;
      if (typeof data.name === 'string') next.name = data.name;
      users.set(key, next);
      if (changed) scheduleInject();

      // Keep the saved snapshot of anyone you've tagged up to date, so the
      // popup can show their name, avatar and follower count.
      if (personalProfiles[key]) queueSnapshot(key, data.screenName);
    });

    // ---- saved-profile snapshots -----------------------------------------
    // Batched and written at most every few seconds: X can deliver the same
    // user many times per page, and each storage write wakes every listener.
    const pendingSnapshots = new Map<string, string>(); // key -> handle
    let snapshotTimer: ReturnType<typeof setTimeout> | undefined;

    function snapshotFor(key: string, handle: string) {
      const info = users.get(key);
      return {
        handle,
        ...(info?.name !== undefined && { name: info.name }),
        ...(info?.avatar !== undefined && { avatar: info.avatar }),
        ...(info?.followers !== undefined && { followers: info.followers }),
      };
    }

    function queueSnapshot(key: string, handle: string) {
      const saved = personalProfiles[key];
      const snap = snapshotFor(key, handle);
      const stale =
        saved.handle !== snap.handle ||
        (snap.name !== undefined && saved.name !== snap.name) ||
        (snap.avatar !== undefined && saved.avatar !== snap.avatar) ||
        (snap.followers !== undefined && saved.followers !== snap.followers);
      if (!stale) return;
      pendingSnapshots.set(key, handle);
      snapshotTimer ??= setTimeout(() => void flushSnapshots(), 3000);
    }

    async function flushSnapshots() {
      snapshotTimer = undefined;
      const batch = [...pendingSnapshots];
      pendingSnapshots.clear();
      // Re-read so we never clobber a note saved in another tab meanwhile.
      const next = { ...(await personalProfilesItem.getValue()) };
      let wrote = false;
      for (const [key, handle] of batch) {
        if (!next[key]) continue; // deleted in the meantime
        next[key] = { ...next[key], ...snapshotFor(key, handle), seenAt: Date.now() };
        wrote = true;
      }
      if (!wrote) return;
      personalProfiles = next;
      await personalProfilesItem.setValue(next).catch(() => {});
    }

    // ---- react to settings changing ------------------------------------
    displayModeItem.watch((v) => {
      displayMode = v;
      scheduleInject();
    });
    newAccountEnabledItem.watch((v) => {
      newAccountEnabled = v;
      scheduleInject();
    });
    newAccountDaysItem.watch((v) => {
      newAccountDays = v;
      scheduleInject();
    });
    followsYouEnabledItem.watch((v) => {
      followsYouEnabled = v;
      scheduleInject();
    });
    personalProfilesItem.watch((v) => {
      personalProfiles = v;
      scheduleInject();
    });
    viewsEnabledItem.watch((v) => {
      viewsEnabled = v;
      if (v) scheduleInject();
      else document.querySelectorAll('.xray-views').forEach((el) => el.remove());
    });

    // ---------------------------------------------------------------------
    // Design tokens
    // ---------------------------------------------------------------------
    // X's redesign exposes its design system as `--x-*` custom properties
    // that switch with <html data-theme="light|dark">. Everything we render
    // lives under <body>, and custom properties inherit into shadow roots, so
    // referencing them keeps us in lockstep with X's theme. The fallbacks are
    // X's light-theme values, used only if a token ever disappears.
    const T = {
      font: 'var(--x-font-sans, TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif)',
      fg: 'var(--x-fg-primary, #000)',
      fgSecondary: 'var(--x-fg-secondary, #666)',
      fgInverted: 'var(--x-fg-inverted, #fff)',
      fgDestructive: 'var(--x-fg-destructive, #f4212e)',
      bgModal: 'var(--x-bg-modal, #fff)',
      bgInputs: 'var(--x-bg-inputs, #0000000a)',
      bgTertiary: 'var(--x-bg-tertiary, #ebebeb)',
      border: 'var(--x-fg-alpha-10, #0000001a)',
      borderNormal: 'var(--x-border-normal, #00000026)',
      ghostHover: 'var(--x-btn-ghost-hover, #0000000a)',
      btnPrimary: 'var(--x-btn-primary, #000)',
      btnPrimaryHover: 'var(--x-btn-primary-hover, #000c)',
      btnPrimaryPressed: 'var(--x-btn-primary-pressed, #000000b3)',
      shadowPopup: 'var(--x-shadow-popup, 0 4px 20px #00000014)',
      shadowFocus: 'var(--x-shadow-focus, 0 0 0 2px #000000bf)',
    };

    // X's easing for small UI transitions (Tailwind's ease-out).
    const EASE_OUT = 'cubic-bezier(0, 0, .2, 1)';


    // Page-level styles for everything we inject next to X's own markup.
    // Hosts already carry X's type styles (15px/400 in post headers, 13px/700
    // in "reposted" rows), so badges inherit font size and weight rather
    // than hard-coding them.
    function ensureStyles() {
      if (document.getElementById('xray-styles')) return;
      const style = document.createElement('style');
      style.id = 'xray-styles';
      style.textContent = `
        .xray-followers {
          flex: none;
          margin-inline-start: 4px;
          font: inherit;
          color: ${T.fgSecondary};
          white-space: nowrap;
          cursor: pointer;
        }
        /* Same separator as X's .x-middot-group: "·" padded 4px each side. */
        /* inline-block keeps the hover underline off the dot. */
        .xray-followers::before {
          content: "·";
          display: inline-block;
          padding-inline-end: 4px;
          text-decoration: none;
        }
        .xray-followers:hover { text-decoration: underline; }

        /* Copied from X's own "Follows you" tag: h-5 px-2 rounded-sm
           text-subtext3 bg-fg-alpha-08 text-secondary font-normal. */
        .xray-pill {
          flex: none;
          align-self: center;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 20px;
          margin-inline-start: 6px;
          padding: 0 8px;
          border-radius: 8px;
          font-family: ${T.font};
          font-size: calc(11 / var(--x-root-font-size, 16) * 1rem * var(--x-font-scale, 1));
          font-weight: 400;
          line-height: calc(12 / var(--x-root-font-size, 16) * 1rem * var(--x-font-scale, 1));
          letter-spacing: normal;
          white-space: nowrap;
          vertical-align: middle;
        }
        .xray-pill svg { flex: none; width: 1em; height: 1em; }
        .xray-pill-neutral { color: ${T.fgSecondary}; background: var(--x-fg-alpha-08, #00000014); }
        .xray-personal-context {
          max-width: 128px;
          cursor: pointer;
          transition: color 150ms ${EASE_OUT};
        }
        .xray-personal-context:hover { color: ${T.fg}; }
        .xray-personal-context > span {
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* Post headers and user cells are flex rows with an 8px gap (gap-2).
           Let the gap do the spacing, and pull the follower count in so the
           middot sits 4px from the handle, like X's own "· 6m". */
        :is([class~="flex"], [class~="inline-flex"]) > .xray-followers { margin-inline-start: -4px; }
        :is([class~="flex"], [class~="inline-flex"]) > .xray-pill { margin-inline-start: 0; }

        /* View count in a post's action row, styled like X's own counts. */
        .xray-views {
          display: flex;
          align-items: center;
          gap: 4px;
          flex: none;
          color: ${T.fgSecondary};
          font-family: ${T.font};
          font-size: 13px;
          line-height: 16px;
          white-space: nowrap;
          cursor: default;
        }
        .xray-views svg { flex: none; width: 18px; height: 18px; }

        /* X rounds with squircles where the browser supports it. */
        @supports (corner-shape: squircle) {
          .xray-pill { corner-shape: squircle; border-radius: calc(8px * 1.8); }
        }
      `;
      (document.head ?? document.documentElement).appendChild(style);
    }

    // ---------------------------------------------------------------------
    // Formatting helpers
    // ---------------------------------------------------------------------
    function formatCount(n: number): string {
      if (n >= 1_000_000)
        return (
          (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '') +
          'M'
        );
      if (n >= 1_000)
        return (
          (n / 1_000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '') + 'K'
        );
      return String(n);
    }

    // The leading "·" is drawn by CSS so it matches X's separators.
    function followersLabel(count: number): string {
      const num = formatCount(count);
      return displayMode === 'compact' ? num : `${num} followers`;
    }

    function ageLabel(createdAt: number): string {
      const days = Math.max(0, Math.floor((Date.now() - createdAt) / 86_400_000));
      if (days < 31) return `${days}d`;
      const months = Math.floor(days / 30);
      if (months < 12) return `${months}mo`;
      return `${Math.floor(days / 365)}y`;
    }

    function joinedTitle(createdAt: number): string {
      const date = new Date(createdAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      return `New account · joined ${date} (${ageLabel(createdAt)} ago)`;
    }

    // ---------------------------------------------------------------------
    // Personal tags and notes
    // ---------------------------------------------------------------------
    const MAX_TAGS = 5;
    const MAX_TAG_LENGTH = 24;
    const MAX_NOTE_LENGTH = 500;

    let activeEditor: { host: HTMLElement } | undefined;

    function normalizeTags(tags: string[]): string[] {
      const normalized: string[] = [];
      const seen = new Set<string>();
      for (const raw of tags) {
        const tag = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
        const key = tag.toLowerCase();
        if (!tag || seen.has(key)) continue;
        seen.add(key);
        normalized.push(tag);
        if (normalized.length === MAX_TAGS) break;
      }
      return normalized;
    }

    async function savePersonalProfile(
      handle: string,
      tags: string[],
      note: string,
      avatar?: string,
    ) {
      const key = handle.toLowerCase();
      const cleanTags = normalizeTags(tags);
      const cleanNote = note.trim().slice(0, MAX_NOTE_LENGTH);
      const previous = personalProfiles;
      const next = { ...(await personalProfilesItem.getValue()) };

      if (cleanTags.length === 0 && cleanNote.length === 0) delete next[key];
      else {
        // Keep any earlier snapshot, refresh it from what X sent, and fall
        // back to the avatar found on the page if the API hasn't sent one.
        next[key] = {
          ...next[key],
          ...snapshotFor(key, handle),
          ...(avatar && !users.get(key)?.avatar && { avatar }),
          seenAt: Date.now(),
          tags: cleanTags,
          note: cleanNote,
          updatedAt: Date.now(),
        };
      }

      personalProfiles = next;
      scheduleInject();
      try {
        await personalProfilesItem.setValue(next);
      } catch (error) {
        personalProfiles = previous;
        scheduleInject();
        throw error;
      }
    }

    function closePersonalEditor() {
      activeEditor?.host.remove();
      activeEditor = undefined;
    }

    function positionEditor(host: HTMLElement, trigger: HTMLElement) {
      const triggerRect = trigger.getBoundingClientRect();
      const editorRect = host.getBoundingClientRect();
      const edge = 12;
      const left = Math.min(
        Math.max(edge, triggerRect.left),
        window.innerWidth - editorRect.width - edge,
      );
      const below = triggerRect.bottom + 8;
      const opensBelow = below + editorRect.height <= window.innerHeight - edge;
      const top = opensBelow
        ? below
        : Math.max(edge, triggerRect.top - editorRect.height - 8);
      host.style.left = `${left}px`;
      host.style.top = `${top}px`;
      // Grow out of the trigger, whichever side the panel lands on.
      host.dataset.side = opensBelow ? 'below' : 'above';
    }

    const EDITOR_CSS = `
      :host { all: initial; }
      * { box-sizing: border-box; }
      .panel {
        padding: 16px;
        border: 1px solid ${T.border};
        border-radius: 16px;
        background: ${T.bgModal};
        color: ${T.fg};
        box-shadow: ${T.shadowPopup};
        font-family: ${T.font};
        font-size: 15px;
        line-height: 20px;
        -webkit-font-smoothing: antialiased;
        transform-origin: top left;
        animation: xray-in 160ms ${EASE_OUT};
      }
      :host([data-side="above"]) .panel { transform-origin: bottom left; }
      @keyframes xray-in {
        from { opacity: 0; transform: scale(.97); }
      }
      @media (prefers-reduced-motion: reduce) {
        .panel { animation: none; }
      }

      button { font: inherit; color: inherit; }
      button:focus-visible { outline: none; box-shadow: ${T.shadowFocus}; }

      /* Header: avatar, handle, context line, close. */
      .header { display: flex; align-items: center; gap: 12px; }
      .avatar {
        display: grid; place-items: center; flex: none;
        width: 40px; height: 40px; border-radius: 9999px; overflow: hidden;
        color: ${T.fgSecondary}; background: ${T.bgTertiary};
        font-size: 17px; font-weight: 700; text-transform: uppercase;
      }
      .avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
      .identity { flex: 1; min-width: 0; }
      .title {
        margin: 0; overflow: hidden;
        font-size: 15px; font-weight: 700; line-height: 20px;
        text-overflow: ellipsis; white-space: nowrap;
      }
      .subtitle { color: ${T.fgSecondary}; font-size: 13px; line-height: 16px; }
      .close {
        display: grid; place-items: center; flex: none;
        width: 32px; height: 32px; margin-right: -6px; padding: 0;
        border: 0; border-radius: 9999px; background: transparent; cursor: pointer;
        color: ${T.fgSecondary};
        transition: background-color 150ms ${EASE_OUT}, color 150ms ${EASE_OUT};
      }
      .close:hover { color: ${T.fg}; background: ${T.ghostHover}; }

      .field { display: block; margin-top: 16px; }
      .label {
        display: flex; align-items: baseline; justify-content: space-between; gap: 8px;
        margin-bottom: 6px; font-size: 13px; font-weight: 500; line-height: 16px;
      }
      .label small { color: ${T.fgSecondary}; font-size: 12px; font-weight: 400; }

      /* Inputs follow X's filled style: tinted, borderless until focused. */
      .chip-editor, .note {
        border: 1px solid transparent;
        border-radius: 12px;
        background: ${T.bgInputs};
        transition: border-color 200ms ${EASE_OUT};
      }
      .chip-editor:focus-within, .note:focus { border-color: ${T.borderNormal}; }

      .chip-editor {
        display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
        min-height: 40px; padding: 6px 6px 6px 12px; cursor: text;
      }
      .chips { display: contents; }
      .chip {
        display: inline-flex; align-items: center; gap: 2px; max-width: 100%; height: 26px;
        padding: 0 3px 0 10px; border: 1px solid ${T.border}; border-radius: 9999px;
        color: ${T.fg}; background: ${T.bgModal};
        font-size: 13px; font-weight: 500;
      }
      .chip-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .remove {
        display: grid; place-items: center; flex: none; width: 20px; height: 20px; padding: 0;
        border: 0; border-radius: 9999px; background: transparent; cursor: pointer;
        color: ${T.fgSecondary};
        transition: background-color 150ms ${EASE_OUT}, color 150ms ${EASE_OUT};
      }
      .remove:hover { color: ${T.fg}; background: ${T.ghostHover}; }
      .tag-input {
        flex: 1 1 24px; min-width: 24px; height: 26px; padding: 0; border: 0;
        outline: 0; color: ${T.fg}; background: transparent;
        font: inherit; font-size: 15px;
      }
      .tag-input:disabled { display: none; }
      .tag-input::placeholder, .note::placeholder { color: ${T.fgSecondary}; opacity: 1; }

      .note {
        display: block; width: 100%; min-height: 88px; resize: vertical;
        padding: 10px 12px; outline: 0;
        color: ${T.fg}; font: inherit; font-size: 15px; line-height: 20px;
      }

      @supports (corner-shape: squircle) {
        .panel { corner-shape: squircle; border-radius: calc(16px * 1.8); }
        .chip-editor, .note { corner-shape: squircle; border-radius: calc(12px * 1.8); }
      }

      .footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 16px; }
      .local { display: inline-flex; align-items: center; gap: 4px; color: ${T.fgSecondary}; font-size: 12px; line-height: 16px; }
      .local svg { flex: none; }

      /* X's primary button, one size down: pill, inverted colors. */
      .save {
        min-width: 64px; height: 32px; padding: 0 14px; border: 0; border-radius: 9999px;
        color: ${T.fgInverted}; background: ${T.btnPrimary};
        font-size: 14px; font-weight: 600; cursor: pointer;
        transition: background-color 150ms ${EASE_OUT};
      }
      .save:hover { background: ${T.btnPrimaryHover}; }
      .save:active { background: ${T.btnPrimaryPressed}; }
      .save:disabled { opacity: .7; cursor: default; }
      .error { display: none; margin-top: 10px; color: ${T.fgDestructive}; font-size: 13px; line-height: 16px; }
    `;

    // Prefer the avatar from X's API data; fall back to the avatar image X
    // already rendered next to this handle (its alt text is "@handle").
    function avatarUrl(handle: string, trigger: HTMLElement): string | undefined {
      const fromApi = users.get(handle.toLowerCase())?.avatar;
      if (fromApi) return fromApi;
      const selector = `img[alt="@${handle}" i]`;
      const scope = trigger.closest('article, [data-href]');
      const img =
        scope?.querySelector<HTMLImageElement>(selector) ??
        document.querySelector<HTMLImageElement>(selector);
      return img?.currentSrc || img?.src || undefined;
    }

    function renderAvatar(el: HTMLElement, handle: string, trigger: HTMLElement) {
      const initial = () => {
        el.replaceChildren();
        el.textContent = handle.charAt(0);
      };
      const url = avatarUrl(handle, trigger);
      if (!url) return initial();
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      // Profile images come as *_normal (48px); ask for the 96px variant.
      img.src = url.replace(/_normal(\.[a-z]+)(\?.*)?$/i, '_x96$1$2');
      img.addEventListener('error', initial, { once: true });
      el.replaceChildren(img);
    }

    function openPersonalEditor(handle: string, trigger: HTMLElement) {
      closePersonalEditor();

      const key = handle.toLowerCase();
      const profile = personalProfiles[key];
      let draftTags = [...(profile?.tags ?? [])];
      const host = document.createElement('div');
      host.className = 'xray-personal-editor-root';
      host.style.cssText = [
        'position:fixed',
        'z-index:2147483647',
        'width:min(320px,calc(100vw - 24px))',
        'left:12px',
        'top:12px',
      ].join(';');

      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>${EDITOR_CSS}</style>
        <form class="panel" role="dialog" aria-label="Personal tags and note">
          <div class="header">
            <span class="avatar" aria-hidden="true"></span>
            <div class="identity">
              <h2 class="title"></h2>
              <div class="subtitle">Private tags and note</div>
            </div>
            <button class="close" type="button" aria-label="Close">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
            </button>
          </div>
          <label class="field">
            <span class="label">Tags <small>Enter or comma to add · max ${MAX_TAGS}</small></span>
            <span class="chip-editor">
              <span class="chips"></span>
              <input class="tag-input" maxlength="${MAX_TAG_LENGTH}" placeholder="Add a tag" autocomplete="off" />
            </span>
          </label>
          <label class="field">
            <span class="label">Note</span>
            <textarea class="note" maxlength="${MAX_NOTE_LENGTH}" placeholder="What should you remember?"></textarea>
          </label>
          <div class="error" role="alert">Couldn’t save. Try again.</div>
          <div class="footer">
            <span class="local">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>
              Only stored in this browser
            </span>
            <button class="save" type="submit">Save</button>
          </div>
        </form>
      `;

      const form = shadow.querySelector<HTMLFormElement>('form')!;
      const title = shadow.querySelector<HTMLElement>('.title')!;
      const chips = shadow.querySelector<HTMLElement>('.chips')!;
      const tagInput = shadow.querySelector<HTMLInputElement>('.tag-input')!;
      const noteInput = shadow.querySelector<HTMLTextAreaElement>('.note')!;
      const saveButton = shadow.querySelector<HTMLButtonElement>('.save')!;
      const error = shadow.querySelector<HTMLElement>('.error')!;
      title.textContent = `@${handle}`;
      noteInput.value = profile?.note ?? '';
      renderAvatar(shadow.querySelector<HTMLElement>('.avatar')!, handle, trigger);

      function renderDraftTags() {
        chips.replaceChildren();
        for (const tag of draftTags) {
          const chip = document.createElement('span');
          chip.className = 'chip';
          const text = document.createElement('span');
          text.className = 'chip-text';
          text.textContent = tag;
          const remove = document.createElement('button');
          remove.className = 'remove';
          remove.type = 'button';
          remove.ariaLabel = `Remove ${tag}`;
          remove.innerHTML =
            '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
          remove.addEventListener('click', () => {
            draftTags = draftTags.filter((item) => item !== tag);
            renderDraftTags();
            tagInput.focus();
          });
          chip.append(text, remove);
          chips.appendChild(chip);
        }
        tagInput.disabled = draftTags.length >= MAX_TAGS;
        tagInput.placeholder = draftTags.length === 0 ? 'Add a tag' : '';
      }

      function commitTagInput() {
        if (!tagInput.value.trim()) return;
        draftTags = normalizeTags([...draftTags, ...tagInput.value.split(',')]);
        tagInput.value = '';
        renderDraftTags();
      }

      tagInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ',') {
          event.preventDefault();
          commitTagInput();
        } else if (
          event.key === 'Backspace' &&
          tagInput.value === '' &&
          draftTags.length > 0
        ) {
          draftTags = draftTags.slice(0, -1);
          renderDraftTags();
        }
      });
      tagInput.addEventListener('input', () => {
        if (tagInput.value.includes(',')) commitTagInput();
      });
      shadow.querySelector<HTMLButtonElement>('.close')!.addEventListener(
        'click',
        closePersonalEditor,
      );
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        commitTagInput();
        saveButton.disabled = true;
        saveButton.textContent = 'Saving…';
        error.style.display = 'none';
        void savePersonalProfile(
          handle,
          draftTags,
          noteInput.value,
          avatarUrl(handle, trigger),
        )
          .then(closePersonalEditor)
          .catch(() => {
            saveButton.disabled = false;
            saveButton.textContent = 'Save';
            error.style.display = 'block';
          });
      });

      renderDraftTags();
      document.body.appendChild(host);
      activeEditor = { host };
      positionEditor(host, trigger);
      if (tagInput.disabled) noteInput.focus();
      else tagInput.focus();
    }

    function configurePersonalTrigger(
      trigger: HTMLElement,
      handle: string,
      description: string,
    ) {
      const hasContext = personalProfiles[handle.toLowerCase()] !== undefined;
      const title = `${description} · Click to ${hasContext ? 'edit' : 'add'} private tags and note`;
      trigger.classList.add('xray-personal-trigger');
      if (trigger.dataset.xrayHandle !== handle) trigger.dataset.xrayHandle = handle;
      if (trigger.title !== title) trigger.title = title;
    }

    function renderPersonalContext(host: HTMLElement, handle: string) {
      const profile = personalProfiles[handle.toLowerCase()];
      let badge = host.querySelector<HTMLElement>(':scope > .xray-personal-context');
      if (!profile) {
        badge?.remove();
        return;
      }

      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'xray-pill xray-pill-neutral xray-personal-context';
        badge.appendChild(document.createElement('span'));
        insertBadge(host, badge);
      }

      // Only touch the DOM when the label changes: any write here re-triggers
      // the MutationObserver and would otherwise re-render every frame.
      const text = badge.lastElementChild as HTMLElement;
      const label =
        profile.tags.length > 0
          ? `${profile.tags[0]}${profile.tags.length > 1 ? ` +${profile.tags.length - 1}` : ''}`
          : 'Note';
      if (text.textContent !== label) text.textContent = label;

      const description =
        profile.tags.length > 0
          ? `Personal tag: ${profile.tags.join(', ')}${profile.note ? ' · Has private note' : ''}`
          : 'Has private note';
      configurePersonalTrigger(badge, handle, description);
    }

    function handlePersonalTriggerClick(event: MouseEvent) {
      const path = event.composedPath();
      if (activeEditor && path.includes(activeEditor.host)) return;
      const target = event.target;
      const trigger =
        target instanceof Element
          ? target.closest<HTMLElement>('.xray-personal-trigger')
          : null;
      if (trigger?.dataset.xrayHandle) {
        event.preventDefault();
        event.stopPropagation();
        openPersonalEditor(trigger.dataset.xrayHandle, trigger);
      } else if (activeEditor) closePersonalEditor();
    }

    function handleEditorKeydown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !activeEditor) return;
      event.preventDefault();
      event.stopPropagation();
      closePersonalEditor();
    }

    // ---------------------------------------------------------------------
    // Handle discovery
    // ---------------------------------------------------------------------
    // X's late-2026 redesign dropped every data-testid and moved to Tailwind
    // utility classes, so we anchor on structure instead of class names:
    //
    //  - Post headers, quoted posts, the detail view, "Who to follow" and
    //    follower lists all render the handle as
    //      <span class="flex …"><a href="/handle"><span>@handle</span></a></span>
    //    In-text @mentions are <a href="/handle">@handle</a> (a bare text
    //    node, no inner span), so requiring the inner span skips them.
    //  - "X reposted" rows are an svg[data-icon="icon-repost-fill"] followed
    //    by <div><a href="/handle">Name reposted</a></div>.
    const HREF_RE = /^\/([A-Za-z0-9_]{1,15})$/;
    const AT_RE = /^@([A-Za-z0-9_]{1,15})$/;

    type Surface = 'post' | 'cell' | 'repost';
    interface Target {
      handle: string;
      host: HTMLElement;
      surface: Surface;
    }

    function handleTargets(): Target[] {
      const targets: Target[] = [];

      for (const link of document.querySelectorAll<HTMLAnchorElement>(
        'a[href^="/"]',
      )) {
        if (link.children.length !== 1) continue;
        const inner = link.firstElementChild;
        if (!(inner instanceof HTMLSpanElement)) continue;
        const at = (inner.textContent || '').trim().match(AT_RE);
        const href = link.getAttribute('href')?.match(HREF_RE);
        if (!at || !href || at[1].toLowerCase() !== href[1].toLowerCase())
          continue;
        const host = link.parentElement;
        if (!host || host.closest('.xray-personal-editor-root')) continue;
        targets.push({
          handle: href[1],
          host,
          surface: host.closest('article') ? 'post' : 'cell',
        });
      }

      for (const icon of document.querySelectorAll<SVGElement>(
        'article svg[data-icon="icon-repost-fill"]',
      )) {
        if (icon.closest('button')) continue; // the repost action button
        const row = icon.parentElement?.parentElement;
        const link = row?.querySelector<HTMLAnchorElement>(':scope > div > a');
        const href = link?.getAttribute('href')?.match(HREF_RE);
        if (!link || !href || !link.parentElement) continue;
        targets.push({ handle: href[1], host: link.parentElement, surface: 'repost' });
      }

      return targets;
    }

    // X recycles DOM nodes while virtualizing the timeline, so a host can be
    // reused for a different account. Drop our badges when that happens.
    function prepareHost(host: HTMLElement, handle: string) {
      const key = handle.toLowerCase();
      if (host.dataset.xrayFor === key) return;
      host
        .querySelectorAll(
          ':scope > .xray-followers, :scope > .xray-newacct, :scope > .xray-followsyou, :scope > .xray-personal-context',
        )
        .forEach((el) => el.remove());
      host.dataset.xrayFor = key;
    }

    // ---------------------------------------------------------------------
    // Badge rendering (idempotent — safe to call every frame)
    // ---------------------------------------------------------------------
    // Badges arrive at different times (a tag pill can render before the
    // follower count is known), so insert each one at its canonical slot:
    // count first, right after the @handle, then the pills.
    const BADGE_ORDER = [
      'xray-followers',
      'xray-newacct',
      'xray-followsyou',
      'xray-personal-context',
    ];

    function insertBadge(host: HTMLElement, badge: HTMLElement) {
      const rank = (el: Element) =>
        BADGE_ORDER.findIndex((name) => el.classList.contains(name));
      const mine = rank(badge);
      const next = Array.from(host.children).find((child) => {
        const r = rank(child);
        return r !== -1 && r > mine;
      });
      host.insertBefore(badge, next ?? null);
    }

    function renderFollowers(
      host: HTMLElement,
      info: UserInfo,
      handle: string,
      compact = false,
    ) {
      if (info.followers === undefined) return;
      let badge = host.querySelector<HTMLElement>(':scope > .xray-followers');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'xray-followers';
        insertBadge(host, badge);
      }
      const label = compact
        ? formatCount(info.followers)
        : followersLabel(info.followers);
      if (badge.textContent !== label) badge.textContent = label;
      configurePersonalTrigger(
        badge,
        handle,
        `${info.followers.toLocaleString()} followers`,
      );
    }

    function renderHost(host: HTMLElement, info: UserInfo, handle: string) {
      // --- followers ---
      renderFollowers(host, info, handle);

      // --- new account ---
      const isNew =
        newAccountEnabled &&
        info.createdAt !== undefined &&
        Date.now() - info.createdAt < newAccountDays * 86_400_000;
      let newBadge = host.querySelector<HTMLElement>(':scope > .xray-newacct');
      if (isNew) {
        if (!newBadge) {
          newBadge = document.createElement('span');
          newBadge.className = 'xray-pill xray-pill-neutral xray-newacct';
          newBadge.appendChild(document.createElement('span'));
          insertBadge(host, newBadge);
        }
        const text = newBadge.lastElementChild as HTMLElement;
        const label = `New · ${ageLabel(info.createdAt!)}`;
        if (text.textContent !== label) text.textContent = label;
        const title = joinedTitle(info.createdAt!);
        if (newBadge.title !== title) newBadge.title = title;
      } else if (newBadge) {
        newBadge.remove();
      }

      // --- follows you ---
      const showFollows = followsYouEnabled && info.followsYou === true;
      let followsBadge = host.querySelector<HTMLElement>(':scope > .xray-followsyou');
      if (showFollows) {
        if (!followsBadge) {
          followsBadge = document.createElement('span');
          followsBadge.className = 'xray-pill xray-pill-neutral xray-followsyou';
          followsBadge.textContent = 'Follows you';
          insertBadge(host, followsBadge);
        }
      } else if (followsBadge) {
        followsBadge.remove();
      }
    }

    // ---------------------------------------------------------------------
    // Post views
    // ---------------------------------------------------------------------
    // X hides view counts in the timeline but still sends `views.count` with
    // every post. Without data-testids, find the action row by structure:
    // the bottom-most element in the post with 4+ children holding buttons.
    // Each post gets data-xray-views = ok | no-id | no-data | no-row | native
    // so it's easy to see in DevTools why a count is missing.
    const VIEWS_ICON =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M5 20v-6M10 20V9M15 20v-8M20 20V4"/></svg>';
    const STATUS_HREF_RE = /^\/[A-Za-z0-9_]{1,15}\/status\/(\d+)\/?$/;

    function postIdOf(article: HTMLElement): string | undefined {
      const timeLink = article.querySelector('time')?.closest('a');
      const fromTime = timeLink?.getAttribute('href')?.match(STATUS_HREF_RE);
      if (fromTime) return fromTime[1];
      for (const a of article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')) {
        const m = a.getAttribute('href')?.match(STATUS_HREF_RE);
        if (m) return m[1];
      }
      return undefined;
    }

    function isLikeButton(btn: Element): boolean {
      const label = (btn.getAttribute('aria-label') || '').toLowerCase();
      if (/\blike|\bunlike/.test(label)) return true;
      const icon = btn.querySelector('svg[data-icon]')?.getAttribute('data-icon') || '';
      return /like|heart/i.test(icon);
    }

    function actionRowOf(
      article: HTMLElement,
    ): { row: HTMLElement; after: Element } | null {
      const own = (el: Element) => el.closest('article') === article;

      // Preferred: walk up from the like button to the row of 4+ actions.
      const like = Array.from(article.querySelectorAll('button')).find(
        (b) => own(b) && isLikeButton(b),
      );
      if (like) {
        let cell: Element = like;
        let row = like.parentElement;
        while (row && row !== article) {
          const actions = Array.from(row.children).filter(
            (c) => c.matches('button') || c.querySelector('button'),
          );
          if (actions.length >= 4) return { row, after: cell };
          cell = row;
          row = row.parentElement;
        }
      }

      // Fallback: last element with 4+ button-holding children; insert after
      // the third (reply, repost, like).
      const candidates = Array.from(
        article.querySelectorAll<HTMLElement>('div, footer, section'),
      ).filter((el) => {
        if (!own(el)) return false;
        const actions = Array.from(el.children).filter(
          (c) => !c.classList.contains('xray-views') &&
            (c.matches('button') || c.querySelector('button')),
        );
        return actions.length >= 4;
      });
      const row = candidates.at(-1);
      if (!row) return null;
      const actions = Array.from(row.children).filter(
        (c) => !c.classList.contains('xray-views') &&
          (c.matches('button') || c.querySelector('button')),
      );
      return { row, after: actions[2] };
    }

    function injectViews() {
      const focal = location.pathname.match(/\/status\/(\d+)/)?.[1];
      for (const article of document.querySelectorAll<HTMLElement>('article')) {
        const existing = article.querySelector<HTMLElement>('.xray-views');
        const id = postIdOf(article);
        const views = id ? postViews.get(id) : undefined;
        let state: string;
        if (!id) state = 'no-id';
        else if (id === focal || article.querySelector('a[href$="/analytics"]'))
          state = 'native'; // X shows views itself here
        else if (views === undefined) state = 'no-data';
        else state = 'ok';

        if (state !== 'ok') {
          existing?.remove();
          article.dataset.xrayViews = state;
          continue;
        }

        let badge = existing;
        // X recycles rows; a badge left from another post gets rebuilt.
        if (badge && badge.dataset.xrayPost !== id) {
          badge.remove();
          badge = null;
        }
        if (!badge) {
          const slot = actionRowOf(article);
          if (!slot) {
            article.dataset.xrayViews = 'no-row';
            continue;
          }
          badge = document.createElement('div');
          badge.className = 'xray-views';
          badge.innerHTML = VIEWS_ICON;
          badge.appendChild(document.createElement('span'));
          slot.after.after(badge);
        }
        badge.dataset.xrayPost = id;
        const label = formatCount(views!);
        const text = badge.lastElementChild as HTMLElement;
        if (text.textContent !== label) text.textContent = label;
        const title = `${views!.toLocaleString()} views`;
        if (badge.title !== title) {
          badge.title = title;
          badge.setAttribute('aria-label', title);
        }
        article.dataset.xrayViews = 'ok';
      }
    }

    function injectBadges() {
      ensureStyles();
      if (viewsEnabled) injectViews();
      for (const { handle, host, surface } of handleTargets()) {
        prepareHost(host, handle);
        const info = users.get(handle.toLowerCase());
        if (surface === 'cell') {
          // User cells: follower count only (X shows its own "Follows you"),
          // compact so it doesn't squeeze the @handle next to a Follow button.
          if (info) renderFollowers(host, info, handle, true);
        } else if (info) {
          renderHost(host, info, handle);
        }
        renderPersonalContext(host, handle);
      }
    }

    let scheduled = false;
    function scheduleInject() {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        injectBadges();
      });
    }

    function start() {
      injectBadges();
      document.addEventListener('click', handlePersonalTriggerClick, true);
      document.addEventListener('keydown', handleEditorKeydown, true);
      window.addEventListener('resize', closePersonalEditor);
      window.addEventListener('scroll', closePersonalEditor);
      const observer = new MutationObserver(() => scheduleInject());
      observer.observe(document.body, { childList: true, subtree: true });
    }

    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  },
});
