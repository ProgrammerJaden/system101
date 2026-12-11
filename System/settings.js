import { createAuthStorage, createSupabaseClient as makeSupabaseClient } from './modules/sync-auth.js';
import { setThemeColor } from './modules/shared-utils.js';

(() => {
  const STORAGE = 'life-system-v2';
  const REMEMBER_KEY = 'life-system-remember-me';
  const APPEARANCE_KEY = 'daylight-club-appearance';
  const PHOTO_BUCKET = 'notebook-attachments';
  const PHOTO_MAX_SIZE = 10 * 1024 * 1024;
  const $ = id => document.getElementById(id);
  const defaultState = {
    profile: { name: 'Jaden', title: 'Dr', level: '1', rank: 'D', avatarPath: '' },
    pomodoro: { focusMinutes: 25, breakMinutes: 5 }
  };
  const authStorage = createAuthStorage(REMEMBER_KEY);
  const config = window.LIFE_SYSTEM_SUPABASE_CONFIG || {};
  const createSupabaseClient = () => makeSupabaseClient(config, authStorage);
  let client = createSupabaseClient();
  let state = readLocalState();
  let user = null;
  let loadedUserId = null;
  let installPrompt = null;
  let settingsAuthenticationStarted = false;

  function initializeSupabaseSettingsAuthentication() {
    if (!client || settingsAuthenticationStarted) return;
    settingsAuthenticationStarted = true;
    client.auth.onAuthStateChange((_event, session) => {
      queueMicrotask(() => { void loadUserState(session?.user || null); });
    });
    client.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      return loadUserState(data.session?.user || null);
    }).catch(error => {
      console.error('Could not check the current session:', error);
      $('settingsSyncStatus').textContent = 'Could not check your account';
      $('settingsNotice').textContent = `${error.message || 'Could not check your account.'} Your local settings remain available.`;
    });
  }

  function normalizeState(value) {
    const saved = value && typeof value === 'object' ? value : {};
    return {
      ...saved,
      profile: {
        ...defaultState.profile,
        ...(saved.profile || {}),
        avatarPath: String(saved.profile?.avatarPath || '')
      },
      pomodoro: { ...defaultState.pomodoro, ...(saved.pomodoro || {}) }
    };
  }

  function readLocalState() {
    try {
      return normalizeState(JSON.parse(localStorage.getItem(STORAGE) || 'null'));
    } catch (error) {
      console.warn('Could not read saved workspace data:', error);
      return normalizeState(null);
    }
  }

  function persistState() {
    localStorage.setItem(STORAGE, JSON.stringify(state));
  }

  function setStatus(message) {
    $('settingsSaveStatus').textContent = message;
  }

  let photoRemovalConfirmation = null;
  function resetPhotoRemovalConfirmation() {
    if (!photoRemovalConfirmation) return;
    clearTimeout(photoRemovalConfirmation.timer);
    $('removeProfilePhoto').textContent = photoRemovalConfirmation.label;
    $('removeProfilePhoto').classList.remove('inline-confirm-pending');
    photoRemovalConfirmation.cancel.remove();
    photoRemovalConfirmation = null;
  }

  function requestPhotoRemovalConfirmation() {
    if (photoRemovalConfirmation) {
      resetPhotoRemovalConfirmation();
      return true;
    }
    const button = $('removeProfilePhoto');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'text-button inline-confirm-cancel';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', resetPhotoRemovalConfirmation, { once: true });
    photoRemovalConfirmation = {
      label: button.textContent,
      cancel,
      timer: window.setTimeout(resetPhotoRemovalConfirmation, 6000)
    };
    button.textContent = 'Confirm?';
    button.classList.add('inline-confirm-pending');
    button.after(cancel);
    return false;
  }

  function updateAvatar(userData) {
    const photoUrl = userData?.user_metadata?.avatar_url || userData?.user_metadata?.picture || '';
    const initials = String(userData?.email || state.profile.name || 'D').trim().slice(0, 1).toUpperCase();
    const previews = [
      [$('settingsAvatarImage'), $('settingsAvatarInitials')],
      [$('profileSettingsAvatarImage'), $('profileSettingsInitials')]
    ];
    const paint = url => previews.forEach(([image, label]) => {
      label.textContent = initials;
      image.hidden = true;
      label.hidden = false;
      image.onerror = () => {
        image.hidden = true;
        label.hidden = false;
      };
      if (url) {
        image.onload = () => {
          image.hidden = false;
          label.hidden = true;
        };
        image.src = url;
      } else {
        image.removeAttribute('src');
      }
    });

    paint(photoUrl);
    const path = state.profile.avatarPath;
    const userId = userData?.id;
    const ownedPath = userId && path.startsWith(`${userId}/profile/`);
    $('removeProfilePhoto').hidden = !ownedPath;
    if (!ownedPath || !client) return;

    client.storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600)
      .then(({ data, error }) => {
        if (user?.id !== userId) return;
        if (error) throw error;
        if (!data?.signedUrl) throw new Error('Storage did not return a signed image URL.');
        paint(data.signedUrl);
      })
      .catch(error => {
        console.error('Could not load profile photo:', error);
        if (user?.id === userId) {
          $('profilePhotoStatus').textContent = `Could not load your uploaded photo: ${error.message || error}`;
        }
      });
  }

  function renderProfile() {
    $('settingsName').value = state.profile.name || '';
    $('settingsTitle').value = state.profile.title || '';
    $('settingsLevel').value = state.profile.level || '1';
    $('settingsRank').value = state.profile.rank || '';
    $('settingsFocusMinutes').value = state.pomodoro.focusMinutes;
    $('settingsBreakMinutes').value = state.pomodoro.breakMinutes;
    $('settingsUserName').textContent = user?.email || state.profile.name || 'Your account';
    $('settingsSignOut').disabled = !user || !client;
    $('settingsSyncStatus').textContent = user
      ? 'Connected to your account'
      : 'Not signed in · changes are saved in this browser';
    $('settingsNotice').textContent = user
      ? 'Your profile syncs with your account when you save changes.'
      : 'Sign in from your dashboard to sync profile changes.';
    updateAvatar(user);
  }

  function collectProfileFields() {
    const focus = $('settingsFocusMinutes');
    const rest = $('settingsBreakMinutes');
    if (!focus.reportValidity() || !rest.reportValidity()) return false;
    state.profile.name = $('settingsName').value.trim();
    state.profile.title = $('settingsTitle').value.trim();
    state.profile.level = String(Math.max(1, Number($('settingsLevel').value) || 1));
    state.profile.rank = $('settingsRank').value.trim();
    state.pomodoro.focusMinutes = Number(focus.value);
    state.pomodoro.breakMinutes = Number(rest.value);
    return true;
  }

  async function saveCloudState() {
    persistState();
    if (!user || !client) {
      $('settingsSyncStatus').textContent = 'Saved in this browser · sign in to sync';
      setStatus('Saved on this device.');
      return true;
    }
    const userId = user.id;
    $('settingsSyncStatus').textContent = 'Syncing changes…';
    setStatus('Saving changes…');
    try {
      const { error } = await client.from('life_states').upsert({
        user_id: userId,
        data: JSON.parse(JSON.stringify(state)),
        updated_at: new Date().toISOString()
      });
      if (error) throw error;
      if (user?.id !== userId) return false;
      $('settingsSyncStatus').textContent = 'Connected · changes synced';
      setStatus('All changes saved.');
      return true;
    } catch (error) {
      console.error('Could not save settings:', error);
      if (user?.id === userId) {
        $('settingsSyncStatus').textContent = 'Cloud sync failed';
        setStatus(`Changes are saved locally, but could not sync: ${error.message || error}`);
      }
      return false;
    }
  }

  async function loadUserState(nextUser) {
    user = nextUser || null;
    if (!user || !client) {
      loadedUserId = null;
      state = readLocalState();
      renderProfile();
      return;
    }
    if (loadedUserId === user.id) return;
    const userId = user.id;
    $('settingsSyncStatus').textContent = 'Loading your workspace…';
    try {
      const { data: row, error } = await client.from('life_states')
        .select('data')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      if (user?.id !== userId) return;
      state = normalizeState(row?.data || state);
      persistState();
      loadedUserId = userId;
      renderProfile();
      $('settingsSyncStatus').textContent = row?.data
        ? 'Connected · workspace loaded'
        : 'Connected · save changes to sync';
    } catch (error) {
      console.error('Could not load settings data:', error);
      if (user?.id === userId) {
        $('settingsSyncStatus').textContent = 'Could not load cloud data';
        $('settingsNotice').textContent = `Your local settings remain available. ${error.message || error}`;
        renderProfile();
      }
    }
  }

  function readAppearance() {
    try {
      const saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || '{}') || {};
      $('themeSelect').value = ['paper', 'garden', 'night'].includes(saved.theme) ? saved.theme : 'paper';
      $('fontSelect').value = ['friendly', 'classic', 'typewriter'].includes(saved.font) ? saved.font : 'friendly';
      $('textSize').value = String(Math.min(20, Math.max(14, Number(saved.textSize) || 16)));
      $('sidebarWidth').value = String(Math.min(320, Math.max(180, Math.round((Number(saved.sidebarWidth) || 250) / 10) * 10)));
      applyAppearance();
    } catch (error) {
      console.warn('Could not read appearance settings:', error);
      applyAppearance();
    }
  }

  function applyAppearance() {
    const preferences = {
      theme: $('themeSelect').value,
      font: $('fontSelect').value,
      textSize: Number($('textSize').value),
      sidebarWidth: Number($('sidebarWidth').value)
    };
    document.documentElement.dataset.theme = preferences.theme;
    setThemeColor(preferences.theme);
    document.documentElement.dataset.font = preferences.font;
    document.documentElement.style.setProperty('--text-size', `${preferences.textSize}px`);
    document.documentElement.style.setProperty('--sidebar-width', `${preferences.sidebarWidth}px`);
    $('textSizeValue').value = `${preferences.textSize} px`;
    $('sidebarWidthValue').value = `${preferences.sidebarWidth} px`;
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(preferences));
  }

  async function removePhotoObject(path, userId) {
    if (!client || !user || user.id !== userId) {
      throw new Error('Sign in before removing a synced profile photo.');
    }
    if (!path.startsWith(`${userId}/profile/`)) {
      throw new Error('Profile photo ownership could not be verified.');
    }
    const { error } = await client.storage.from(PHOTO_BUCKET).remove([path]);
    if (error) throw error;
  }

  async function uploadPhoto(file) {
    if (!file) return;
    if (!user || !client) {
      $('profilePhotoStatus').textContent = 'Sign in from the dashboard before uploading a photo.';
      return;
    }
    const acceptedTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
    const extensionTypes = { gif: 'image/gif', jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
    const extension = file.name.split('.').pop().toLowerCase();
    const type = file.type || extensionTypes[extension];
    if (!acceptedTypes.has(type)) {
      $('profilePhotoStatus').textContent = 'Choose a PNG, JPEG, GIF, or WebP image.';
      return;
    }
    if (file.size > PHOTO_MAX_SIZE) {
      $('profilePhotoStatus').textContent = 'Profile photos must be 10 MB or smaller.';
      return;
    }

    const userId = user.id;
    const previousPath = state.profile.avatarPath;
    const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 100) || 'profile-photo';
    const uuid = globalThis.crypto?.randomUUID?.() || `photo-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const path = `${userId}/profile/${uuid}-${safeName}`;
    let uploaded = false;
    $('uploadProfilePhoto').disabled = true;
    $('profilePhotoStatus').textContent = 'Uploading photo…';
    try {
      const { error } = await client.storage.from(PHOTO_BUCKET).upload(path, file, {
        cacheControl: '3600',
        contentType: type,
        upsert: false
      });
      if (error) throw error;
      uploaded = true;
      if (user?.id !== userId) {
        await removePhotoObject(path, userId);
        return;
      }
      state.profile.avatarPath = path;
      if (!collectProfileFields() || !await saveCloudState()) {
        if (user?.id === userId) {
          state.profile.avatarPath = previousPath;
          persistState();
        }
        await removePhotoObject(path, userId);
        updateAvatar(user);
        return;
      }
      if (user?.id !== userId) return;
      updateAvatar(user);
      $('profilePhotoStatus').textContent = 'Profile photo uploaded and synced.';
      if (previousPath && previousPath !== path) {
        try {
          await removePhotoObject(previousPath, userId);
        } catch (cleanupError) {
          console.error('Could not remove the previous profile photo:', cleanupError);
          $('profilePhotoStatus').textContent = 'The new photo is saved, but the previous image could not be removed.';
        }
      }
    } catch (error) {
      console.error('Could not upload profile photo:', error);
      if (uploaded && user?.id === userId && state.profile.avatarPath === path) {
        state.profile.avatarPath = previousPath;
        persistState();
        try {
          await removePhotoObject(path, userId);
        } catch (cleanupError) {
          console.error('Could not clean up the failed profile photo:', cleanupError);
        }
      }
      $('profilePhotoStatus').textContent = `Could not upload profile photo: ${error.message || error}`;
      updateAvatar(user);
    } finally {
      $('uploadProfilePhoto').disabled = false;
      $('profilePhotoInput').value = '';
    }
  }

  $('settingsDate').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
  ['settingsName', 'settingsTitle', 'settingsRank', 'settingsLevel', 'settingsFocusMinutes', 'settingsBreakMinutes']
    .forEach(id => $(id).addEventListener('change', () => {
      if (collectProfileFields()) {
        persistState();
        setStatus('Unsaved profile changes.');
      }
    }));
  $('settingsSave').addEventListener('click', () => {
    if (collectProfileFields()) void saveCloudState();
  });
  $('settingsReset').addEventListener('click', () => {
    $('themeSelect').value = 'paper';
    $('fontSelect').value = 'friendly';
    $('textSize').value = '16';
    $('sidebarWidth').value = '250';
    state.pomodoro = { ...defaultState.pomodoro };
    $('settingsFocusMinutes').value = state.pomodoro.focusMinutes;
    $('settingsBreakMinutes').value = state.pomodoro.breakMinutes;
    applyAppearance();
    persistState();
    setStatus('Preferences reset. Save changes to sync.');
  });
  ['themeSelect', 'fontSelect'].forEach(id => $(id).addEventListener('change', applyAppearance));
  ['textSize', 'sidebarWidth'].forEach(id => $(id).addEventListener('input', applyAppearance));
  $('uploadProfilePhoto').addEventListener('click', () => $('profilePhotoInput').click());
  $('profilePhotoInput').addEventListener('change', () => void uploadPhoto($('profilePhotoInput').files[0]));
  $('removeProfilePhoto').addEventListener('click', async () => {
    const path = state.profile.avatarPath;
    if (!path || !user || !client || !requestPhotoRemovalConfirmation()) return;
    const userId = user.id;
    state.profile.avatarPath = '';
    if (!await saveCloudState()) {
      if (user?.id === userId) state.profile.avatarPath = path;
      persistState();
      updateAvatar(user);
      $('profilePhotoStatus').textContent = 'Your photo could not be removed from the synced profile.';
      return;
    }
    if (user?.id !== userId) return;
    updateAvatar(user);
    $('profilePhotoStatus').textContent = 'Uploaded profile photo removed.';
    try {
      await removePhotoObject(path, userId);
    } catch (error) {
      console.error('Could not remove profile photo from storage:', error);
      $('profilePhotoStatus').textContent = `The profile photo was unlinked, but storage cleanup failed: ${error.message || error}`;
    }
  });
  $('settingsSignOut').addEventListener('click', async () => {
    if (!client || !user) return;
    const { error } = await client.auth.signOut();
    if (error) {
      $('settingsNotice').textContent = `Could not sign out: ${error.message}`;
      return;
    }
    window.location.href = './index.html';
  });
  $('settingsInstallButton').addEventListener('click', async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $('settingsInstallButton').hidden = true;
  });
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    $('settingsInstallButton').hidden = false;
  });

  readAppearance();
  state = readLocalState();
  renderProfile();
  if (client) {
    initializeSupabaseSettingsAuthentication();
  } else {
    $('settingsSyncStatus').textContent = 'Cloud sync is not configured';
    $('settingsNotice').textContent = 'Supabase is unavailable. Your settings remain available on this device.';
  }
  window.addEventListener('supabase-client-ready', () => {
    if (!client) client = createSupabaseClient();
    initializeSupabaseSettingsAuthentication();
  });
  window.addEventListener('supabase-client-unavailable', () => {
    if (client) return;
    $('settingsSyncStatus').textContent = 'Cloud sync is unavailable';
    $('settingsNotice').textContent = 'Your local settings remain available on this device.';
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js?v=30')
        .catch(error => console.warn('Could not register the app service worker:', error));
    });
  }
})();
