import { $, addDays, addMonthsClamped, createId, escapeHtml, iso, localDate, setThemeColor } from './modules/shared-utils.js';
import { createAuthStorage, createSupabaseClient as makeSupabaseClient, isRemoteVersionNewer } from './modules/sync-auth.js';
import { getVisibleTasks } from './modules/tasks.js';
import { addHabitInterval, getHabitRange, habitCadenceLabel, habitTargetLabel } from './modules/habits.js';
import { buildMonthGridDates } from './modules/calendar.js';
import { hasDiaryEntry } from './modules/diary.js';
import { inventoryCategoryClass, normalizeInventory, normalizeSkills, normalizeShoppingList } from './modules/inventory.js';
import { createNoteSanitizer } from './modules/notes.js';
import { formatCurrency, getFinancePeriods } from './modules/finance.js';
import { formatPomodoroTime, getPomodoroDuration } from './modules/pomodoro.js';
import { getProgressMetrics, renderStats as renderStatsView } from './modules/profile-stats.js';

const STORAGE = 'life-system-v2';
  const LEGACY_MIGRATION = 'life-system-cloud-migrated-v1';
  const REMEMBER_KEY = 'life-system-remember-me';
const APPEARANCE_KEY = 'daylight-club-appearance';
  const NOTE_ASSET_BUCKET = 'notebook-attachments';
  const NOTE_ASSET_MAX_SIZE = 10 * 1024 * 1024;
  const names = ['Physical', 'Mental', 'Social', 'Financial', 'Spiritual'];
  const swotSections = ['strengths', 'weaknesses', 'opportunities', 'threats'];
  function defaultState() {
    return {
      profile: { name: 'Jaden', level: '1', title: 'Dr', rank: 'D', motto: 'I do my best no matter what.' },
      tasks: [],
      habits: [],
      goals: [],
      financeTransactions: [],
      financeCurrency: 'PHP',
      dismissedSuggestions: {},
      events: {},
      diary: {},
      stats: { Physical: 0, Mental: 0, Social: 0, Financial: 0, Spiritual: 0 },
      statsResetVersion: 0,
      xp: 0,
      inventory: [
        { name: 'Laptop', category: 'Tech' },
        { name: 'Notebook', category: 'Study' },
        { name: 'Pen', category: 'Study' }
      ],
      shoppingList: [],
      notebooks: [],
      notesMigrationVersion: 1,
      skills: ['HTML', 'CSS', 'JavaScript', 'Python'],
      pomodoro: { focusMinutes: 25, breakMinutes: 5 },
      swot: {
        strengths: ['Curiosity', 'Persistence'],
        weaknesses: ['Distractions', 'Inconsistent routines'],
        opportunities: ['Build useful projects', 'Learn consistently'],
        threats: ['Burnout', 'Overcommitting']
      }
    };
  }

  function normalizeNote(note, fallbackTitle) {
    const attachments = Array.isArray(note?.attachments) ? note.attachments.map(attachment => ({
      id: String(attachment?.id || createId()),
      path: String(attachment?.path || ''),
      name: String(attachment?.name || '').trim(),
      type: String(attachment?.type || 'application/octet-stream'),
      size: Number.isFinite(Number(attachment?.size)) ? Number(attachment.size) : 0
    })).filter(attachment => attachment.path && attachment.name) : [];
    return {
      id: String(note?.id || createId()),
      title: String(note?.title || fallbackTitle),
      content: String(note?.content || ''),
      contentFormat: note?.contentFormat === 'html' ? 'html' : 'text',
      tags: Array.isArray(note?.tags)
        ? [...new Set(note.tags.map(tag => String(tag).trim().replace(/^#/, '')).filter(Boolean))]
        : [],
      attachments
    };
  }

  function normalizeNotebooks(value) {
    if (!Array.isArray(value)) return [];
    return value.map(notebook => ({
      id: String(notebook?.id || createId()),
      name: String(notebook?.name || 'Untitled notebook'),
      pages: Array.isArray(notebook?.pages) ? notebook.pages.map(page => ({
        ...normalizeNote(page, 'Untitled page'),
        subpages: Array.isArray(page?.subpages)
          ? page.subpages.map(subpage => normalizeNote(subpage, 'Untitled subpage'))
          : []
      })) : []
    }));
  }

  function normalizeGoals(value) {
    if (!Array.isArray(value)) return [];
    return value.map(goal => ({
      id: String(goal?.id || createId()),
      name: String(goal?.name || '').trim(),
      period: ['daily', 'weekly', 'monthly', 'yearly'].includes(goal?.period)
        ? goal.period : 'weekly',
      category: String(goal?.category || '').trim(),
      target: String(goal?.target || '').trim()
    })).filter(goal => goal.name);
  }

  function normalizeFinanceTransactions(value) {
    if (!Array.isArray(value)) return [];
    return value.map(transaction => ({
      id: String(transaction?.id || createId()),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(transaction?.date || ''))
        ? String(transaction.date) : '',
      description: String(transaction?.description || '').trim(),
      category: String(transaction?.category || '').trim(),
      type: ['income', 'expense'].includes(transaction?.type) ? transaction.type : 'expense',
      amount: Number(transaction?.amount),
      project: String(transaction?.project || '').trim(),
      notes: String(transaction?.notes || '').trim()
    })).filter(transaction =>
      transaction.date && transaction.description && Number.isFinite(transaction.amount) && transaction.amount > 0);
  }

  function normalizeDismissedSuggestions(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).slice(-60).flatMap(([date, ids]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(ids)) return [];
      const uniqueIds = [...new Set(ids.map(String).filter(id => id.length <= 180))];
      return uniqueIds.length ? [[date, uniqueIds]] : [];
    }));
  }

  function normalizeHabits(value) {
    if (!Array.isArray(value)) return [];
    return value.map(habit => ({
      id: String(habit?.id || createId()),
      name: String(habit?.name || '').trim(),
      category: String(habit?.category || '').trim(),
      cadence: ['daily', 'weekly', 'monthly', 'yearly', 'custom'].includes(habit?.cadence)
        ? habit.cadence : 'weekly',
      target: Number.isInteger(Number(habit?.target ?? habit?.weeklyTarget))
        && Number(habit.target ?? habit.weeklyTarget) >= 1
        && Number(habit.target ?? habit.weeklyTarget) <= 10000
        ? Number(habit.target ?? habit.weeklyTarget) : 3,
      interval: Number.isInteger(Number(habit?.interval))
        && Number(habit.interval) >= 1 && Number(habit.interval) <= 365
        ? Number(habit.interval) : 1,
      intervalUnit: ['days', 'weeks', 'months', 'years'].includes(habit?.intervalUnit)
        ? habit.intervalUnit : 'days',
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(habit?.startDate || ''))
        ? String(habit.startDate) : '',
      endDate: /^\d{4}-\d{2}-\d{2}$/.test(String(habit?.endDate || ''))
        ? String(habit.endDate) : '',
      checkins: Array.isArray(habit?.checkins)
        ? [...new Set(habit.checkins.map(String).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)))]
        : []
    })).filter(habit => habit.name);
  }

  function normalizeState(value) {
    const defaults = defaultState();
    const saved = value && typeof value === 'object' ? value : {};
    const notebooks = normalizeNotebooks(saved.notebooks);
    const notesMigrationVersion = Number(saved.notesMigrationVersion) || 0;
    const legacyNotes = String(saved.notifications || '').trim();
    if (!notebooks.length && notesMigrationVersion < 1
      && legacyNotes && legacyNotes !== 'No new notifications.') {
      notebooks.push({
        id: createId(),
        name: 'My Notebook',
        pages: [{
          id: createId(),
          title: 'Imported notes',
          content: legacyNotes,
          subpages: []
        }]
      });
    }
    return {
      ...defaults,
      ...saved,
      profile: {
        ...defaults.profile,
        ...(saved.profile || {}),
        avatarPath: String(saved.profile?.avatarPath || '')
      },
      stats: { ...defaults.stats, ...(saved.stats || {}) },
      statsResetVersion: Number(saved.statsResetVersion) || 0,
      tasks: Array.isArray(saved.tasks) ? saved.tasks.map(task => ({
        ...task,
        id: String(task?.id || createId()),
        text: String(task?.text || ''),
        date: String(task?.date || ''),
        time: String(task?.time || ''),
        notes: String(task?.notes || ''),
        noteId: String(task?.noteId || ''),
        done: Boolean(task?.done),
        priority: ['Low', 'Medium', 'High'].includes(task?.priority) ? task.priority : 'Medium',
        category: task?.category == null ? 'Life' : String(task.category).trim(),
        repeat: ['daily', 'weekdays', 'weekends', 'weekly', 'monthly', 'custom'].includes(task?.repeat) ? task.repeat : 'none',
        repeatInterval: Number.isInteger(Number(task?.repeatInterval)) && Number(task.repeatInterval) >= 1 && Number(task.repeatInterval) <= 365
          ? Number(task.repeatInterval) : 1,
        repeatUnit: ['days', 'weeks', 'months'].includes(task?.repeatUnit) ? task.repeatUnit : 'days',
        stat: names.includes(task?.stat) ? task.stat : '',
        xpClaimed: Boolean(task?.xpClaimed),
        statClaimed: Boolean(task?.statClaimed),
        completedAt: String(task?.completedAt || ''),
        subtasks: Array.isArray(task?.subtasks) ? task.subtasks.map(item => typeof item === 'string'
          ? { text: item, done: false }
          : { text: String(item?.text || ''), done: Boolean(item?.done) }).filter(item => item.text) : []
      })).filter(task => task.text) : defaults.tasks,
      goals: normalizeGoals(saved.goals),
      financeTransactions: normalizeFinanceTransactions(saved.financeTransactions),
      financeCurrency: ['PHP', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY'].includes(saved.financeCurrency)
        ? saved.financeCurrency : defaults.financeCurrency,
      dismissedSuggestions: normalizeDismissedSuggestions(saved.dismissedSuggestions),
      events: saved.events && typeof saved.events === 'object' ? saved.events : defaults.events,
      diary: saved.diary && typeof saved.diary === 'object' && !Array.isArray(saved.diary)
        ? Object.fromEntries(Object.entries(saved.diary).map(([date, entry]) => [date, {
          feeling: String(entry?.feeling || ''),
          entry: String(entry?.entry || '')
        }]).filter(([, entry]) => entry.feeling || entry.entry))
        : defaults.diary,
      xp: Number.isFinite(Number(saved.xp)) ? Math.max(0, Number(saved.xp)) : defaults.xp,
      inventory: normalizeInventory(saved.inventory ?? defaults.inventory),
      shoppingList: normalizeShoppingList(saved.shoppingList),
      habits: normalizeHabits(saved.habits),
      notebooks,
      notesMigrationVersion: 1,
      notifications: '',
      skills: normalizeSkills(saved.skills ?? defaults.skills),
      pomodoro: {
        focusMinutes: Number.isInteger(Number(saved.pomodoro?.focusMinutes))
          && Number(saved.pomodoro.focusMinutes) >= 1 && Number(saved.pomodoro.focusMinutes) <= 180
          ? Number(saved.pomodoro.focusMinutes) : defaults.pomodoro.focusMinutes,
        breakMinutes: Number.isInteger(Number(saved.pomodoro?.breakMinutes))
          && Number(saved.pomodoro.breakMinutes) >= 1 && Number(saved.pomodoro.breakMinutes) <= 180
          ? Number(saved.pomodoro.breakMinutes) : defaults.pomodoro.breakMinutes
      },
      swot: Object.fromEntries(swotSections.map(section => [
        section,
        Array.isArray(saved.swot?.[section]) ? saved.swot[section] : defaults.swot[section]
      ]))
    };
  }

  function readLocalState() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE) || 'null');
    } catch (error) {
      console.warn('Could not read saved browser data:', error);
    }
    const localState = normalizeState(saved);
    for (const field of ['name', 'level', 'title', 'rank', 'motto']) {
      const value = localStorage.getItem(`life-${field}`);
      if (value !== null && (!saved?.profile || saved.profile[field] === undefined)) {
        localState.profile[field] = value;
      }
    }
    return localState;
  }

  const legacyImportState = readLocalState();
  let state = normalizeState(legacyImportState);
  let currentUser = null;
  let loadedUserId = null;
  let loadingUserId = null;
  let saveTimer = null;
  let remoteUpdatedAt = null;
  let syncConflict = null;
  let taskFilter = 'all';
  let editingTask = null;
  let selectedNote = { notebookId: '', pageId: '', subpageId: '' };
  let noteAutosaveTimer = null;
  let savedNoteSelection = null;
  let selectedTaskText = '';
  const noteAssetUrlCache = new Map();
  const inlineConfirmations = new WeakMap();
  let selectedDate = '';
  let editingFinanceId = '';
  let editingGoalId = '';
  let editingDirectoryHabitId = '';
  let pomodoroMode = 'focus';
  let pomodoroRemainingSeconds = 25 * 60;
  let pomodoroDeadline = 0;
  let pomodoroInterval = null;
  let pomodoroRunning = false;
  let pomodoroAudioContext = null;
  let pomodoroSoundInterval = null;
  let viewDate = new Date();
  const today = iso(new Date());
  selectedDate = today;
  let habitViewDate = today;
  let habitFilter = 'all';

  const config = window.LIFE_SYSTEM_SUPABASE_CONFIG || {};
  const authStorage = createAuthStorage(REMEMBER_KEY);
  localStorage.setItem(REMEMBER_KEY, localStorage.getItem(REMEMBER_KEY) ?? 'true');
  const makeConfiguredSupabaseClient = () => makeSupabaseClient(config, authStorage);
  let supabaseClient = makeConfiguredSupabaseClient();
  let supabaseAuthenticationStarted = false;

  function persistLocalState() {
    localStorage.setItem(STORAGE, JSON.stringify(state));
  }

  function save() {
    persistLocalState();
    scheduleCloudSave();
  }

  function scheduleCloudSave() {
    if (!currentUser || !supabaseClient || syncConflict) return;
    clearTimeout(saveTimer);
    $('syncStatus').textContent = 'Saving changes…';
    saveTimer = setTimeout(() => { void saveUserState(); }, 700);
  }

  function showSyncConflict(row, userId) {
    syncConflict = { row, userId };
    const status = $('syncStatus');
    const message = document.createElement('span');
    message.textContent = 'A newer cloud version is available.';
    const loadButton = document.createElement('button');
    loadButton.type = 'button';
    loadButton.className = 'sync-conflict-action';
    loadButton.textContent = 'Load newer version';
    loadButton.addEventListener('click', () => {
      if (currentUser?.id !== userId) return;
      state = normalizeState(row.data || defaultState());
      remoteUpdatedAt = row.updated_at || null;
      syncConflict = null;
      persistLocalState();
      applyStateToPage();
      status.textContent = 'Newer cloud version loaded.';
    });
    const keepButton = document.createElement('button');
    keepButton.type = 'button';
    keepButton.className = 'sync-conflict-action secondary-button';
    keepButton.textContent = 'Keep this device’s version';
    keepButton.addEventListener('click', () => {
      if (currentUser?.id !== userId) return;
      syncConflict = null;
      status.textContent = 'Saving this device’s version…';
      void saveUserState({ allowOverwrite: true, expectedUpdatedAt: row.updated_at || null });
    });
    status.replaceChildren(message, loadButton, keepButton);
  }

  async function saveUserState(options = {}) {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!currentUser || !supabaseClient || (syncConflict && !options.allowOverwrite)) return false;
    const userId = currentUser.id;
    const expectedUpdatedAt = options.allowOverwrite ? options.expectedUpdatedAt : remoteUpdatedAt;
    const snapshot = JSON.parse(JSON.stringify(state));
    persistLocalState();
    try {
      const { data: currentRow, error: readError } = await supabaseClient.from('life_states')
        .select('data, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (readError) throw readError;
      if (currentUser?.id !== userId) return false;
      if (options.allowOverwrite && currentRow && currentRow.updated_at !== expectedUpdatedAt) {
        showSyncConflict(currentRow, userId);
        return false;
      }
      if (!options.allowOverwrite && currentRow
        && isRemoteVersionNewer(currentRow.updated_at, expectedUpdatedAt)) {
        showSyncConflict(currentRow, userId);
        return false;
      }
      const updatedAt = new Date().toISOString();
      const { error } = await supabaseClient.from('life_states').upsert({
        user_id: userId,
        data: snapshot,
        updated_at: updatedAt
      });
      if (currentUser?.id !== userId) return false;
      if (error) throw error;
      remoteUpdatedAt = updatedAt;
      syncConflict = null;
      $('syncStatus').textContent = 'All changes synced.';
      return true;
    } catch (error) {
      console.error('Could not save data to Supabase:', error);
      if (currentUser?.id === userId) {
        $('syncStatus').textContent = 'Cloud save failed. Your latest changes remain in this browser.';
      }
      return false;
    }
  }

  function flushPendingCloudSave() {
    if (!saveTimer) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    void saveUserState();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingCloudSave();
  });
  window.addEventListener('pagehide', flushPendingCloudSave);

  function applyStateToPage() {
    for (const field of ['name', 'level', 'title', 'rank', 'motto']) {
      $(`${field}`).value = state.profile[field] ?? '';
    }
    for (const section of swotSections) {
      const list = $(`${section}-list`);
      list.replaceChildren(...state.swot[section].map(text => {
        const item = document.createElement('li');
        item.textContent = text;
        return item;
      }));
    }
    renderStats();
    renderDashboardSuggestions();
    renderTasks();
    renderCalendar();
    renderDiary();
    renderInventory();
    renderShoppingList();
    renderHabits();
    renderFinance();
    renderSkills();
    renderNotebooks();
    $('pomodoroFocusMinutes').value = state.pomodoro.focusMinutes;
    $('pomodoroBreakMinutes').value = state.pomodoro.breakMinutes;
    resetPomodoro('Ready when you are.');
    updateProgress();
    void updateProfileAvatar(currentUser);
  }

  function pomodoroDuration() {
    return getPomodoroDuration(pomodoroMode, state.pomodoro);
  }

  function paintPomodoro() {
    $('pomodoroTime').textContent = formatPomodoroTime(pomodoroRemainingSeconds);
    $('pomodoroMode').textContent = pomodoroMode === 'focus' ? 'Focus session' : 'Break';
    $('pomodoroToggle').textContent = pomodoroRunning
      ? 'Pause'
      : `Start ${pomodoroMode}`;
    $('pomodoroSwitch').textContent = `Switch to ${pomodoroMode === 'focus' ? 'break' : 'focus'}`;
  }

  function resetPomodoro(message = 'Timer reset.') {
    clearInterval(pomodoroInterval);
    pomodoroInterval = null;
    pomodoroRunning = false;
    pomodoroDeadline = 0;
    pomodoroRemainingSeconds = pomodoroDuration();
    paintPomodoro();
    $('pomodoroStatus').textContent = message;
  }

  function preparePomodoroAudio() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return false;
    try {
      pomodoroAudioContext ??= new AudioContextConstructor();
      if (pomodoroAudioContext.state === 'suspended') {
        void pomodoroAudioContext.resume().catch(error => {
          console.error('Could not enable the Pomodoro timer sound:', error);
        });
      }
      return true;
    } catch (error) {
      console.error('Could not initialize the Pomodoro timer sound:', error);
      return false;
    }
  }

  async function playPomodoroChime() {
    if (!pomodoroAudioContext) return false;
    if (pomodoroAudioContext.state === 'suspended') {
      await pomodoroAudioContext.resume();
    }
    if (pomodoroAudioContext.state !== 'running') return false;

    const notes = [784, 988, 1175];
    const startTime = pomodoroAudioContext.currentTime;
    notes.forEach((frequency, index) => {
      const start = startTime + index * 0.32;
      const oscillator = pomodoroAudioContext.createOscillator();
      const volume = pomodoroAudioContext.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.4, start + 0.025);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      oscillator.connect(volume);
      volume.connect(pomodoroAudioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.3);
    });
    return true;
  }

  async function startPomodoroSound() {
    const played = await playPomodoroChime();
    if (!played) return false;
    $('pomodoroStopSound').hidden = false;
    pomodoroSoundInterval = setInterval(() => {
      void playPomodoroChime().catch(error => {
        console.error('Could not continue the Pomodoro timer sound:', error);
        stopPomodoroSound();
        $('pomodoroStatus').textContent = 'Sound alert could not be played.';
      });
    }, 1300);
    return true;
  }

  function stopPomodoroSound() {
    clearInterval(pomodoroSoundInterval);
    pomodoroSoundInterval = null;
    $('pomodoroStopSound').hidden = true;
  }

  function tickPomodoro() {
    pomodoroRemainingSeconds = Math.max(0, Math.ceil((pomodoroDeadline - Date.now()) / 1000));
    paintPomodoro();
    if (pomodoroRemainingSeconds === 0) {
      clearInterval(pomodoroInterval);
      pomodoroInterval = null;
      pomodoroRunning = false;
      $('pomodoroStatus').textContent = pomodoroMode === 'focus'
        ? 'Focus session complete. Take a break or reset your timer.'
        : 'Break complete. Switch back to focus when you are ready.';
      paintPomodoro();
      void startPomodoroSound().then(played => {
        if (!played) $('pomodoroStatus').textContent += ' Sound alert is unavailable in this browser.';
      }).catch(error => {
        console.error('Could not play the Pomodoro timer sound:', error);
        $('pomodoroStatus').textContent += ' Sound alert could not be played.';
      });
    }
  }

  function initializePomodoro() {
    $('pomodoroStopSound').addEventListener('click', () => {
      stopPomodoroSound();
      $('pomodoroStatus').textContent = 'Sound stopped.';
    });
    $('pomodoroToggle').addEventListener('click', () => {
      if (pomodoroRunning) {
        tickPomodoro();
        if (!pomodoroRunning) return;
        clearInterval(pomodoroInterval);
        pomodoroInterval = null;
        pomodoroRunning = false;
        pomodoroRemainingSeconds = Math.max(0, Math.ceil((pomodoroDeadline - Date.now()) / 1000));
        $('pomodoroStatus').textContent = 'Timer paused.';
        paintPomodoro();
        return;
      }
      if (pomodoroRemainingSeconds === 0) pomodoroRemainingSeconds = pomodoroDuration();
      preparePomodoroAudio();
      pomodoroDeadline = Date.now() + pomodoroRemainingSeconds * 1000;
      pomodoroRunning = true;
      $('pomodoroStatus').textContent = `${pomodoroMode === 'focus' ? 'Focus' : 'Break'} session in progress.`;
      paintPomodoro();
      pomodoroInterval = setInterval(tickPomodoro, 1000);
    });
    $('pomodoroReset').addEventListener('click', () => resetPomodoro());
    $('pomodoroSwitch').addEventListener('click', () => {
      pomodoroMode = pomodoroMode === 'focus' ? 'break' : 'focus';
      resetPomodoro(`${pomodoroMode === 'focus' ? 'Focus' : 'Break'} timer ready.`);
    });
    [['pomodoroFocusMinutes', 'focusMinutes'], ['pomodoroBreakMinutes', 'breakMinutes']]
      .forEach(([id, setting]) => {
        $(id).addEventListener('change', event => {
          const input = event.currentTarget;
          if (!input.reportValidity()) {
            input.value = state.pomodoro[setting];
            return;
          }
          state.pomodoro[setting] = Number(input.value);
          save();
          resetPomodoro('Duration saved. Timer reset.');
        });
      });
    paintPomodoro();
  }

  document.querySelectorAll('[data-save]').forEach(element => {
    element.addEventListener('input', () => {
      state.profile[element.dataset.save] = element.value;
      save();
      if (element.dataset.save === 'name') renderTodayDashboard();
    });
  });
  swotSections.forEach(section => {
    $(`${section}-list`).addEventListener('input', event => {
      state.swot[section] = [...event.currentTarget.querySelectorAll('li')]
        .map(item => item.textContent.trim())
        .filter(Boolean);
      save();
    });
  });
  document.querySelectorAll('[data-page]').forEach(button => {
    button.addEventListener('click', () => showPage(button.dataset.page));
  });

  function showPage(id) {
    const page = $(`${id}-page`);
    if (!page) return;
    if (id === 'calendar') renderCalendar();
    if (id === 'diary') {
      $('diaryDate').value = selectedDate;
      renderDiary();
    }
    if (id === 'tasks' || id === 'today') renderTasks();
    if (id === 'inventory') renderInventory();
    if (id === 'habits') renderHabits();
    if (id === 'finance') renderFinance();
    if (id === 'journal') renderJournalDirectory();
    if (id === 'status') {
      renderSkills();
      renderStats();
    }
    if (id === 'notes') renderNotebooks();
    page.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if ('IntersectionObserver' in window) {
    const sectionObserver = new IntersectionObserver(entries => {
      const visibleSections = entries.filter(entry => entry.isIntersecting);
      visibleSections.forEach(entry => entry.target.classList.add('section-arrived'));
      const currentSection = visibleSections.sort((a, b) =>
        Math.abs(a.boundingClientRect.top - window.innerHeight * 0.2)
        - Math.abs(b.boundingClientRect.top - window.innerHeight * 0.2)
      )[0];
      if (currentSection) {
        const pageId = currentSection.target.id.replace('-page', '');
        const navPageId = ['status', 'diary', 'notes'].includes(pageId) ? 'journal' : pageId;
        document.querySelectorAll('.main-nav [data-page]').forEach(button => {
          button.classList.toggle('active', button.dataset.page === navPageId);
        });
      }
    }, { rootMargin: '-15% 0px -65% 0px' });
    document.querySelectorAll('.page').forEach(page => sectionObserver.observe(page));
  }

  function updateProgress() {
    const metrics = getProgressMetrics(state.xp, state.tasks);
    state.profile.level = String(metrics.level);
    state.profile.rank = metrics.rank;
    $('level').value = state.profile.level;
    $('rank').value = state.profile.rank;
    $('levelLabel').textContent = `Level ${metrics.level} · Rank ${metrics.rank}`;
    $('xpLabel').textContent = `${metrics.xpInLevel} / 60 XP`;
    $('xpBar').style.width = `${metrics.xpPercent}%`;
    $('taskSummary').textContent = `${metrics.completed}/${metrics.total}`;
    $('taskBar').style.width = metrics.total ? `${metrics.completed / metrics.total * 100}%` : '0%';
  }

  function toggleTask(index, done) {
    const task = state.tasks[index];
    if (!task) return;
    const wasDone = task.done;
    task.done = done;
    task.completedAt = done ? today : '';
    if (done && !wasDone && task.repeat !== 'none') {
      const [year, month, day] = (task.date || today).split('-').map(Number);
      const nextDate = new Date(year, month - 1, day);
      const repeatDay = nextDate.getDate();
      const advanceMonth = () => {
        nextDate.setDate(1);
        nextDate.setMonth(nextDate.getMonth() + 1);
        const lastDay = new Date(nextDate.getFullYear(), nextDate.getMonth() + 1, 0).getDate();
        nextDate.setDate(Math.min(repeatDay, lastDay));
      };
      const advanceRepeat = () => {
        if (task.repeat === 'daily') nextDate.setDate(nextDate.getDate() + 1);
        if (task.repeat === 'weekly') nextDate.setDate(nextDate.getDate() + 7);
        if (task.repeat === 'monthly') advanceMonth();
        if (task.repeat === 'weekdays' || task.repeat === 'weekends') {
          do {
            nextDate.setDate(nextDate.getDate() + 1);
          } while (task.repeat === 'weekdays'
            ? nextDate.getDay() === 0 || nextDate.getDay() === 6
            : nextDate.getDay() !== 0 && nextDate.getDay() !== 6);
        }
        if (task.repeat === 'custom') {
          const interval = task.repeatInterval || 1;
          if (task.repeatUnit === 'days') nextDate.setDate(nextDate.getDate() + interval);
          if (task.repeatUnit === 'weeks') nextDate.setDate(nextDate.getDate() + interval * 7);
          if (task.repeatUnit === 'months') {
            for (let step = 0; step < interval; step++) advanceMonth();
          }
        }
      };
      advanceRepeat();
      while (iso(nextDate) <= today) advanceRepeat();
      state.tasks.push({
        ...task,
        id: createId(),
        date: iso(nextDate),
        done: false,
        xpClaimed: false,
        statClaimed: false,
        completedAt: '',
        subtasks: task.subtasks.map(subtask => ({ ...subtask, done: false }))
      });
    }
    if (done && !task.xpClaimed) {
      state.xp += 10;
      task.xpClaimed = true;
    }
    if (done && !task.statClaimed && task.stat) {
      state.stats[task.stat] = (state.stats[task.stat] || 0) + 1;
      task.statClaimed = true;
    }
    renderTasks();
    renderStats();
    renderCalendar();
    updateProgress();
    save();
  }

  function visibleTasks() {
    return getVisibleTasks(state.tasks, taskFilter, today);
  }

  function renderTodayDashboard() {
    renderDashboardSuggestions();
    const priority = { High: 0, Medium: 1, Low: 2 };
    const todayTasks = state.tasks.map((task, index) => ({ task, index }))
      .filter(({ task }) => !task.done && task.date === today)
      .sort((a, b) => priority[a.task.priority] - priority[b.task.priority]
        || (a.task.time || '23:59').localeCompare(b.task.time || '23:59'));
    const overdueTasks = state.tasks.map((task, index) => ({ task, index }))
      .filter(({ task }) => !task.done && task.date && task.date < today)
      .sort((a, b) => a.task.date.localeCompare(b.task.date));
    const todayEvents = state.events[today] || [];
    const upcomingDate = new Date();
    upcomingDate.setDate(upcomingDate.getDate() + 7);
    const upcomingLimit = iso(upcomingDate);
    const upcoming = [
      ...state.tasks.map((task, index) => ({ type: 'task', task, index, date: task.date, time: task.time }))
        .filter(item => !item.task.done && item.date > today && item.date <= upcomingLimit),
      ...Object.entries(state.events).flatMap(([date, events]) =>
        date > today && date <= upcomingLimit && Array.isArray(events)
          ? events.map(event => ({ type: 'event', date, text: String(event) }))
          : [])
    ].sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
    const formatDate = date => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
    const renderTaskList = (listId, items, emptyText, showDate = false) => {
      const list = $(listId);
      if (!items.length) {
        const empty = document.createElement('li');
        empty.className = 'muted today-empty';
        empty.textContent = emptyText;
        list.replaceChildren(empty);
        return;
      }
      list.replaceChildren(...items.map(({ task, index }) => {
        const item = document.createElement('li');
        item.className = 'quick-task';
        const checkbox = document.createElement('input');
        checkbox.className = 'task-check';
        checkbox.type = 'checkbox';
        checkbox.setAttribute('aria-label', `Complete ${task.text}`);
        checkbox.addEventListener('change', () => toggleTask(index, checkbox.checked));
        const label = document.createElement('span');
        label.textContent = task.text;
        item.append(checkbox, label);
        if (showDate) {
          const date = document.createElement('small');
          date.className = 'today-item-date';
          date.textContent = `${formatDate(task.date)}${task.time ? ` · ${task.time}` : ''}`;
          item.appendChild(date);
        }
        return item;
      }));
    };

    const greeting = new Date().getHours() < 12 ? 'Good morning'
      : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';
    $('todayGreeting').textContent = `${greeting}, ${state.profile.name || 'friend'}`;
    $('todayTaskCount').textContent = String(todayTasks.length);
    $('overdueTaskCount').textContent = String(overdueTasks.length);
    $('todayEventCount').textContent = String(todayEvents.length);
    $('todayOverview').textContent = `${todayTasks.length} ${todayTasks.length === 1 ? 'priority' : 'priorities'}, ${overdueTasks.length} overdue, and ${todayEvents.length} ${todayEvents.length === 1 ? 'event' : 'events'} today. Take it one step at a time.`;
    renderTaskList('quickTasks', todayTasks, 'Nothing scheduled for today yet.');
    renderTaskList('overdueTasks', overdueTasks, 'You are all caught up.');

    const eventsList = $('todayEvents');
    const todayEventItems = todayEvents.map(event => {
      const item = document.createElement('li');
      item.textContent = String(event);
      return item;
    });
    if (!todayEventItems.length) {
      const empty = document.createElement('li');
      empty.className = 'muted today-empty';
      empty.textContent = 'No events on the calendar today.';
      todayEventItems.push(empty);
    }
    eventsList.replaceChildren(...todayEventItems);

    const upcomingList = $('upcomingItems');
    if (!upcoming.length) {
      const empty = document.createElement('li');
      empty.className = 'muted today-empty';
      empty.textContent = 'Nothing scheduled in the next seven days.';
      upcomingList.replaceChildren(empty);
      return;
    }
    upcomingList.replaceChildren(...upcoming.slice(0, 7).map(entry => {
      const item = document.createElement('li');
      const date = document.createElement('small');
      date.className = 'today-item-date';
      date.textContent = formatDate(entry.date);
      if (entry.type === 'task') {
        const checkbox = document.createElement('input');
        checkbox.className = 'task-check';
        checkbox.type = 'checkbox';
        checkbox.setAttribute('aria-label', `Complete ${entry.task.text}`);
        checkbox.addEventListener('change', () => toggleTask(entry.index, checkbox.checked));
        const label = document.createElement('span');
        label.textContent = entry.task.text;
        item.className = 'quick-task';
        item.append(checkbox, label, date);
      } else {
        const label = document.createElement('span');
        label.textContent = entry.text;
        const type = document.createElement('small');
        type.className = 'badge event-badge';
        type.textContent = 'Event';
        item.append(label, type, date);
      }
      return item;
    }));
  }

  function getDashboardSuggestions(sourceState, now = new Date(), limit = 3) {
    const dateKey = iso(now);
    const dismissed = new Set(sourceState.dismissedSuggestions?.[dateKey] || []);
    const suggestions = [];
    const addSuggestion = suggestion => {
      if (!dismissed.has(suggestion.id)) suggestions.push(suggestion);
    };

    if (now.getHours() >= 15) {
      sourceState.habits.filter(habit => habit.cadence === 'daily'
        && !habit.checkins.includes(dateKey)
        && (!habit.startDate || habit.startDate <= dateKey)
        && (!habit.endDate || habit.endDate >= dateKey))
        .forEach(habit => {
          let streak = 0;
          let previousDay = addDays(now, -1);
          while (habit.checkins.includes(iso(previousDay)) && streak < 365) {
            streak += 1;
            previousDay = addDays(previousDay, -1);
          }
          if (streak >= 3) {
            addSuggestion({
              id: `habit-streak-${habit.id}`,
              priority: 1,
              title: `Keep your ${streak}-day ${habit.name} streak going`,
              reason: 'You have checked in several days in a row; today is still open.',
              actionLabel: 'Check habit',
              actionType: 'complete-habit',
              targetId: habit.id
            });
          }
        });
    }

    const priority = { High: 0, Medium: 1, Low: 2 };
    const openTasks = sourceState.tasks.filter(task => !task.done)
      .sort((a, b) => {
        const dueA = a.date && a.date <= dateKey ? 0 : 1;
        const dueB = b.date && b.date <= dateKey ? 0 : 1;
        return dueA - dueB || priority[a.priority] - priority[b.priority]
          || (a.date || '9999-12-31').localeCompare(b.date || '9999-12-31');
      });
    const quickTask = openTasks.find(task =>
      task.text.length <= 60 && !task.notes && !task.subtasks.length) || openTasks[0];
    if (quickTask) {
      const task = quickTask;
      const isQuick = task.text.length <= 60 && !task.notes && !task.subtasks.length;
      addSuggestion({
        id: `quick-task-${task.id}`,
        priority: 2,
        title: `Start “${task.text}”`,
        reason: isQuick
          ? 'This short task has no notes or subtasks, so it is an easy place to begin.'
          : `${openTasks.length} open tasks are waiting; starting one keeps momentum going.`,
        actionLabel: 'Mark done',
        actionType: 'complete-task',
        targetId: task.id
      });
    }

    const keywords = [...new Set([
      ...sourceState.goals.map(goal => goal.name),
      ...sourceState.habits.map(habit => habit.name)
    ].flatMap(value => value.toLocaleLowerCase().match(/[a-z0-9]{4,}/g) || [])
      .filter(word => !['about', 'after', 'again', 'daily', 'every', 'goal', 'habit', 'make', 'more', 'that', 'their', 'this', 'with', 'your'].includes(word)))];
    const noteRecords = sourceState.notebooks.flatMap(notebook => notebook.pages.flatMap(page => [
      { note: page, notebookName: notebook.name },
      ...page.subpages.map(note => ({ note, notebookName: notebook.name }))
    ]));
    const noteText = note => `${note.title} ${note.tags.join(' ')} ${note.content}`
      .replace(/<[^>]*>/g, ' ')
      .toLocaleLowerCase();
    const unlinkedNote = noteRecords.find(({ note }) => {
      if (note.contentFormat === 'html' && /<a\b[^>]*data-note-id=/i.test(note.content)) return false;
      return keywords.some(word => noteText(note).includes(word));
    });
    if (unlinkedNote) {
      const goalOrHabit = [...sourceState.goals, ...sourceState.habits]
        .find(item => (item.name.toLocaleLowerCase().match(/[a-z0-9]{4,}/g) || [])
          .some(word => keywords.includes(word) && noteText(unlinkedNote.note).includes(word)));
      addSuggestion({
        id: `unlinked-note-${unlinkedNote.note.id}`,
        priority: 3,
        title: `Reconnect “${unlinkedNote.note.title}”`,
        reason: `This note may relate to ${goalOrHabit?.name || 'one of your goals or habits'} and has no note links yet.`,
        actionLabel: 'Open note',
        actionType: 'open-note',
        targetId: unlinkedNote.note.id
      });
    }

    const todayTaskCount = sourceState.tasks.filter(task =>
      !task.done && (!task.date || task.date === dateKey || task.date < dateKey)).length;
    if (todayTaskCount >= 6) {
      addSuggestion({
        id: `heavy-workload-${dateKey}`,
        priority: 4,
        title: 'Your open task list is heavy today',
        reason: `${todayTaskCount} unfinished tasks are due today, overdue, or unscheduled. Pick a realistic next step.`,
        actionLabel: 'Review tasks',
        actionType: 'open-tasks'
      });
    }

    const recentStart = iso(addDays(now, -29));
    const priorStart = iso(addDays(now, -59));
    const priorEnd = iso(addDays(now, -30));
    const recentSpend = sourceState.financeTransactions
      .filter(item => item.type === 'expense' && item.date >= recentStart && item.date <= dateKey)
      .reduce((sum, item) => sum + item.amount, 0);
    const priorSpend = sourceState.financeTransactions
      .filter(item => item.type === 'expense' && item.date >= priorStart && item.date <= priorEnd)
      .reduce((sum, item) => sum + item.amount, 0);
    if (priorSpend >= 10 && recentSpend > priorSpend * 1.25) {
      addSuggestion({
        id: `spending-trend-${dateKey}`,
        priority: 5,
        title: 'Recent spending is trending higher',
        reason: `Expenses are up ${Math.round((recentSpend / priorSpend - 1) * 100)}% versus the previous 30 days.`,
        actionLabel: 'Review money',
        actionType: 'open-finance'
      });
    }

    const ranked = suggestions.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
    return Number.isFinite(limit) ? ranked.slice(0, limit) : ranked;
  }

  function renderDashboardSuggestions() {
    const list = $('dashboardSuggestionList');
    if (!list) return;
    const suggestions = getDashboardSuggestions(state);
    if (!suggestions.length) {
      const empty = document.createElement('p');
      empty.className = 'suggestion-empty muted';
      empty.textContent = 'Nothing needs a nudge right now. You can refresh to check again.';
      list.replaceChildren(empty);
      $('dismissSuggestions').disabled = true;
      return;
    }
    $('dismissSuggestions').disabled = false;
    list.replaceChildren(...suggestions.map(suggestion => {
      const card = document.createElement('article');
      card.className = 'suggestion-item';
      const content = document.createElement('div');
      content.className = 'suggestion-copy';
      const title = document.createElement('h3');
      title.textContent = suggestion.title;
      const reason = document.createElement('p');
      reason.textContent = suggestion.reason;
      content.append(title, reason);
      const actions = document.createElement('div');
      actions.className = 'suggestion-item-actions';
      const action = document.createElement('button');
      action.type = 'button';
      action.textContent = suggestion.actionLabel;
      action.addEventListener('click', () => runDashboardSuggestion(suggestion));
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'text-button';
      dismiss.textContent = 'Dismiss';
      dismiss.setAttribute('aria-label', `Dismiss suggestion: ${suggestion.title}`);
      dismiss.addEventListener('click', () => dismissDashboardSuggestions([suggestion.id]));
      actions.append(action, dismiss);
      card.append(content, actions);
      return card;
    }));
  }

  function runDashboardSuggestion(suggestion) {
    if (suggestion.actionType === 'complete-habit') {
      const habit = state.habits.find(item => item.id === suggestion.targetId);
      if (habit && !habit.checkins.includes(today)) {
        habit.checkins.push(today);
        habit.checkins.sort();
        save();
        renderHabits();
      }
    } else if (suggestion.actionType === 'complete-task') {
      const index = state.tasks.findIndex(task => task.id === suggestion.targetId);
      if (index >= 0 && !state.tasks[index].done) toggleTask(index, true);
    } else if (suggestion.actionType === 'open-note') {
      openNoteById(suggestion.targetId);
    } else if (suggestion.actionType === 'open-tasks') {
      showPage('tasks');
    } else if (suggestion.actionType === 'open-finance') {
      showPage('finance');
    }
    renderDashboardSuggestions();
  }

  function dismissDashboardSuggestions(ids) {
    const dismissed = new Set(state.dismissedSuggestions[today] || []);
    ids.forEach(id => dismissed.add(id));
    state.dismissedSuggestions[today] = [...dismissed];
    save();
    renderDashboardSuggestions();
  }

  $('refreshSuggestions').addEventListener('click', renderDashboardSuggestions);
  $('dismissSuggestions').addEventListener('click', () => {
    dismissDashboardSuggestions(getDashboardSuggestions(state, new Date(), Number.POSITIVE_INFINITY)
      .map(suggestion => suggestion.id));
  });

  function getAllNoteRecords() {
    return state.notebooks.flatMap(notebook => notebook.pages.flatMap(page => [
      { note: page, notebookName: notebook.name },
      ...page.subpages.map(note => ({ note, notebookName: notebook.name }))
    ]));
  }

  function findNoteById(noteId) {
    return getAllNoteRecords().find(record => record.note.id === noteId)?.note;
  }

  function openNoteById(noteId) {
    for (const notebook of state.notebooks) {
      for (const page of notebook.pages) {
        if (page.id === noteId) {
          selectedNote = { notebookId: notebook.id, pageId: page.id, subpageId: '' };
          showPage('notes');
          return;
        }
        const subpage = page.subpages.find(entry => entry.id === noteId);
        if (subpage) {
          selectedNote = { notebookId: notebook.id, pageId: page.id, subpageId: subpage.id };
          showPage('notes');
          return;
        }
      }
    }
  }

  function renderTasks() {
    updateTaskCategorySuggestions();
    const list = $('taskList');
    list.replaceChildren();
    visibleTasks().forEach(({ task, index }) => {
      const item = document.createElement('li');
      item.className = 'task-item';
      const overdue = task.date && task.date < today && !task.done;
      if (task === editingTask) {
        item.classList.add('task-is-editing');
        const form = document.createElement('form');
        form.className = 'task-edit-form';
        form.innerHTML = `<div class="task-edit-title"><label>Task name<input name="text" value="${escapeHtml(task.text)}" required></label></div><div><label>Due date<input name="date" type="date" value="${escapeHtml(task.date)}"></label></div><div><label>Time<input name="time" type="time" value="${escapeHtml(task.time)}"></label></div><div><label>Priority<select name="priority">${['Low', 'Medium', 'High'].map(value => `<option${task.priority === value ? ' selected' : ''}>${value}</option>`).join('')}</select></label></div><div><label>Category<input name="category" list="taskCategories" value="${escapeHtml(task.category)}" placeholder="Name a category"></label></div><div><label>Repeat<select name="repeat">${[['none', 'Does not repeat'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekends', 'Weekends'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['custom', 'Custom interval']].map(([value, label]) => `<option value="${value}"${task.repeat === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label></div><div class="task-edit-custom-repeat" ${task.repeat === 'custom' ? '' : 'hidden'}><label>Every<input name="repeatInterval" type="number" min="1" max="365" step="1" value="${task.repeatInterval}" required ${task.repeat === 'custom' ? '' : 'disabled'}></label><label>Unit<select name="repeatUnit" ${task.repeat === 'custom' ? '' : 'disabled'}>${[['days', 'Days'], ['weeks', 'Weeks'], ['months', 'Months']].map(([value, label]) => `<option value="${value}"${task.repeatUnit === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label></div><div><label>Reward stat<select name="stat"><option value="">No stat</option>${names.map(value => `<option${task.stat === value ? ' selected' : ''}>${value}</option>`).join('')}</select></label></div><div class="task-edit-notes"><label>Notes<textarea name="notes" placeholder="Add notes…">${escapeHtml(task.notes)}</textarea></label></div><div class="task-edit-actions"><button type="submit">Save</button><button type="button" class="task-edit-cancel">Cancel</button></div>`;
        const linkedNoteField = document.createElement('div');
        const linkedNoteLabel = document.createElement('label');
        linkedNoteLabel.textContent = 'Linked note';
        const linkedNoteSelect = document.createElement('select');
        linkedNoteSelect.name = 'noteId';
        linkedNoteSelect.setAttribute('aria-label', 'Linked note');
        linkedNoteLabel.appendChild(linkedNoteSelect);
        linkedNoteField.appendChild(linkedNoteLabel);
        form.querySelector('.task-edit-notes').before(linkedNoteField);
        updateTaskNoteOptions(linkedNoteSelect, task.noteId);
        item.appendChild(form);
        form.elements.repeat.onchange = () => {
          const isCustom = form.elements.repeat.value === 'custom';
          const customFields = form.querySelector('.task-edit-custom-repeat');
          customFields.hidden = !isCustom;
          customFields.querySelectorAll('input, select').forEach(field => { field.disabled = !isCustom; });
        };
        form.onsubmit = event => {
          event.preventDefault();
          const text = form.elements.text.value.trim();
          if (!text) return;
          task.text = text;
          task.date = form.elements.date.value;
          task.time = form.elements.time.value;
          task.notes = form.elements.notes.value.trim();
          task.priority = form.elements.priority.value;
          task.category = form.elements.category.value.trim();
          task.repeat = form.elements.repeat.value;
          task.repeatInterval = Number(form.elements.repeatInterval.value);
          task.repeatUnit = form.elements.repeatUnit.value;
          task.stat = form.elements.stat.value;
          task.noteId = linkedNoteSelect.value;
          editingTask = null;
          save();
          updateTaskCategorySuggestions();
          renderTasks();
          renderCalendar();
        };
        form.querySelector('.task-edit-cancel').onclick = () => {
          editingTask = null;
          renderTasks();
        };
        list.appendChild(item);
        return;
      }
      const repeatLabels = { daily: 'Daily', weekdays: 'Weekdays', weekends: 'Weekends', weekly: 'Weekly', monthly: 'Monthly' };
      const repeatLabel = task.repeat === 'custom'
        ? `Every ${task.repeatInterval} ${task.repeatUnit.replace(/s$/, task.repeatInterval === 1 ? '' : 's')}`
        : repeatLabels[task.repeat];
      item.innerHTML = `<div class="task-main"><input class="task-check" type="checkbox" ${task.done ? 'checked' : ''} aria-label="Complete ${escapeHtml(task.text)}"><div class="task-content"><div class="task-title ${task.done ? 'completed' : ''}">${escapeHtml(task.text)}${task.date ? `<small class="task-date ${overdue ? 'overdue' : ''}">${overdue ? 'Overdue · ' : ''}${escapeHtml(task.date)}${task.time ? ` · ${escapeHtml(task.time)}` : ''}</small>` : task.time ? `<small class="task-date">${escapeHtml(task.time)}</small>` : ''}</div><div class="task-badges"><span class="badge priority-${task.priority.toLowerCase()}">${escapeHtml(task.priority)}</span>${task.category ? `<span class="badge category-tag">${escapeHtml(task.category)}</span>` : ''}${repeatLabel ? `<span class="badge">${escapeHtml(repeatLabel)}</span>` : ''}${task.stat ? `<span class="badge stat-badge">+1 ${escapeHtml(task.stat)}</span>` : ''}</div>${task.notes ? `<p class="task-notes">${escapeHtml(task.notes)}</p>` : ''}<div class="subtask-list">${task.subtasks.map((subtask, subIndex) => `<label class="subtask"><input type="checkbox" data-subtask="${subIndex}" ${subtask.done ? 'checked' : ''}><span class="${subtask.done ? 'completed' : ''}">${escapeHtml(subtask.text)}</span></label>`).join('')}<details class="subtask-add-details"><summary>${task.subtasks.length ? 'Add checklist item' : 'Add checklist'}</summary><form class="subtask-form"><input name="subtask" placeholder="Add checklist item" aria-label="Add checklist item"><button type="submit" aria-label="Add checklist item">+</button></form></details></div></div></div><div class="task-actions"><button class="icon task-edit" type="button" aria-label="Edit ${escapeHtml(task.text)}" title="Edit task">✎</button><button class="icon task-delete" type="button" aria-label="Delete ${escapeHtml(task.text)}">×</button></div>`;
      const linkedNote = findNoteById(task.noteId);
      if (linkedNote) {
        const noteLink = document.createElement('button');
        noteLink.type = 'button';
        noteLink.className = 'badge task-note-link';
        noteLink.textContent = `Note: ${linkedNote.title}`;
        noteLink.addEventListener('click', () => openNoteById(linkedNote.id));
        item.querySelector('.task-badges').appendChild(noteLink);
      }
      item.querySelector('.task-check').onchange = event => toggleTask(index, event.target.checked);
      item.querySelector('.task-edit').onclick = () => {
        editingTask = task;
        renderTasks();
        $('taskList').querySelector('.task-edit-form [name="text"]').focus();
      };
      item.querySelector('.task-delete').onclick = () => {
        state.tasks.splice(index, 1);
        save();
        renderTasks();
        renderCalendar();
        updateProgress();
      };
      item.querySelectorAll('[data-subtask]').forEach(input => {
        input.onchange = () => {
          task.subtasks[Number(input.dataset.subtask)].done = input.checked;
          save();
          renderTasks();
        };
      });
      item.querySelector('.subtask-form').onsubmit = event => {
        event.preventDefault();
        const input = event.currentTarget.elements.subtask;
        const text = input.value.trim();
        if (!text) return;
        task.subtasks.push({ text, done: false });
        save();
        renderTasks();
      };
      list.appendChild(item);
    });
    renderTodayDashboard();
    updateProgress();
  }

  document.querySelectorAll('[data-task-filter]').forEach(button => {
    button.onclick = () => {
      taskFilter = button.dataset.taskFilter;
      document.querySelectorAll('[data-task-filter]').forEach(filter => filter.setAttribute('aria-pressed', String(filter === button)));
      renderTasks();
    };
  });

  function updateTaskCategorySuggestions() {
    const categories = [...new Set(state.tasks.map(task => task.category).filter(Boolean))];
    $('taskCategories').innerHTML = categories.map(category => `<option value="${escapeHtml(category)}"></option>`).join('');
    const noteSelect = $('taskNoteId');
    if (noteSelect) updateTaskNoteOptions(noteSelect, noteSelect.value);
  }

  function updateTaskNoteOptions(select, selectedValue = '') {
    const options = [new Option('No linked note', '')];
    getAllNoteRecords().forEach(({ note, notebookName }) => {
      const option = new Option(`${notebookName} / ${note.title}`, note.id);
      option.selected = note.id === selectedValue;
      options.push(option);
    });
    select.replaceChildren(...options);
  }

  updateTaskCategorySuggestions();
  const taskNoteSelect = document.createElement('select');
  taskNoteSelect.id = 'taskNoteId';
  taskNoteSelect.setAttribute('aria-label', 'Link task to a note');
  const taskNoteLabel = document.createElement('label');
  taskNoteLabel.className = 'task-note-label';
  taskNoteLabel.textContent = 'Linked note';
  taskNoteLabel.appendChild(taskNoteSelect);
  $('taskStat').before(taskNoteLabel);
  updateTaskNoteOptions(taskNoteSelect);

  const updateCustomRepeatVisibility = () => {
    const isCustom = $('taskRepeat').value === 'custom';
    $('taskCustomRepeat').hidden = !isCustom;
    $('taskCustomRepeat').querySelectorAll('input, select').forEach(field => { field.disabled = !isCustom; });
  };
  $('taskRepeat').addEventListener('change', updateCustomRepeatVisibility);
  updateCustomRepeatVisibility();

  $('addTask').onclick = () => {
    const text = $('taskInput').value.trim();
    if (!text) return;
    const repeatInterval = Number($('taskRepeatInterval').value);
    if ($('taskRepeat').value === 'custom'
      && (!Number.isInteger(repeatInterval) || repeatInterval < 1 || repeatInterval > 365)) {
      $('taskRepeatInterval').focus();
      return;
    }
    state.tasks.push({
      id: createId(),
      text,
      date: $('taskDate').value,
      time: $('taskTime').value,
      notes: $('taskNotes').value.trim(),
      noteId: $('taskNoteId').value,
      done: false,
      priority: $('taskPriority').value,
      category: $('taskCategory').value.trim(),
      repeat: $('taskRepeat').value,
      repeatInterval,
      repeatUnit: $('taskRepeatUnit').value,
      stat: $('taskStat').value,
      xpClaimed: false,
      statClaimed: false,
      completedAt: '',
      subtasks: []
    });
    $('taskInput').value = '';
    $('taskTime').value = '';
    $('taskNotes').value = '';
    $('taskCategory').value = '';
    $('taskNoteId').value = '';
    $('taskRepeat').value = 'none';
    $('taskRepeatInterval').value = '1';
    $('taskRepeatUnit').value = 'days';
    updateCustomRepeatVisibility();
    save();
    updateTaskCategorySuggestions();
    renderTasks();
  };
  $('taskInput').onkeydown = event => {
    if (event.key === 'Enter') $('addTask').click();
  };
  $('clearCompleted').onclick = () => {
    state.tasks = state.tasks.filter(task => !task.done);
    editingTask = null;
    save();
    renderTasks();
  };

  function renderStats() {
    renderStatsView(state, names, $);
  }

  function renderCalendar() {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    $('monthLabel').textContent = viewDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const grid = $('calendarGrid');
    grid.innerHTML = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      .map(day => `<div class="day-name">${day}</div>`).join('');
    for (const date of buildMonthGridDates(year, month)) {
      const key = iso(date);
      const events = state.events[key] || [];
      const taskCount = state.tasks.filter(task => task.date === key).length;
      const hasDiary = hasDiaryEntry(state.diary[key]);
      const count = events.length + taskCount + Number(hasDiary);
      const day = document.createElement('div');
      day.className = `day ${date.getMonth() !== month ? 'other ' : ''}${key === today ? 'today ' : ''}${key === selectedDate ? 'selected' : ''}`;
      day.innerHTML = `<button type="button" aria-label="${date.toLocaleDateString(undefined, { dateStyle: 'full' })}${count ? `, ${count} items` : ''}${hasDiary ? ', diary logged' : ''}"><span class="day-number">${date.getDate()}</span>${count ? `<span class="day-indicator">${events.length ? `<i class="event-indicator">${events.length}</i>` : ''}${taskCount ? `<i class="task-indicator">${taskCount}</i>` : ''}${hasDiary ? '<i class="diary-indicator" aria-label="Diary logged">✓</i>' : ''}</span>` : ''}</button>`;
      day.onclick = () => {
        selectedDate = key;
        renderCalendar();
      };
      grid.appendChild(day);
    }
    $('selectedDateLabel').textContent = `Selected date: ${new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'long' })}`;
    const events = state.events[selectedDate] || [];
    const tasks = state.tasks.map((task, index) => ({ task, index })).filter(({ task }) => task.date === selectedDate);
    const diaryEntry = state.diary[selectedDate];
    $('diaryCalendarStatus').textContent = hasDiaryEntry(diaryEntry)
      ? `Diary: Logged${diaryEntry.feeling ? ` · Feeling ${diaryEntry.feeling.toLowerCase()}` : ''}`
      : 'Diary: Not logged yet';
    $('eventList').replaceChildren();
    if (hasDiaryEntry(diaryEntry)) {
      const item = document.createElement('li');
      item.className = 'calendar-diary';
      const details = document.createElement('span');
      const feeling = document.createElement('strong');
      feeling.textContent = `Diary${diaryEntry.feeling ? ` · Feeling ${diaryEntry.feeling.toLowerCase()}` : ''}`;
      const entry = document.createElement('span');
      entry.textContent = diaryEntry.entry;
      details.append(feeling, entry);
      const editButton = document.createElement('button');
      editButton.type = 'button';
      editButton.dataset.page = 'diary';
      editButton.textContent = 'Edit';
      editButton.addEventListener('click', () => showPage('diary'));
      item.append(details, editButton);
      $('eventList').appendChild(item);
    }
    events.forEach((event, index) => {
      const item = document.createElement('li');
      item.innerHTML = `<span>${escapeHtml(event)} <span class="badge event-badge">Event</span></span><button type="button" class="icon" aria-label="Delete event">×</button>`;
      item.querySelector('button').onclick = () => deleteEvent(index);
      $('eventList').appendChild(item);
    });
    tasks.forEach(({ task, index }) => {
      const item = document.createElement('li');
      item.className = 'calendar-task';
      item.innerHTML = `<label class="calendar-task-label"><input class="task-check" type="checkbox" ${task.done ? 'checked' : ''} aria-label="Complete ${escapeHtml(task.text)}"><span class="${task.done ? 'completed' : ''}">${escapeHtml(task.text)}</span></label><span class="badge priority-${task.priority.toLowerCase()}">${escapeHtml(task.priority)}</span>`;
      item.querySelector('input').onchange = event => toggleTask(index, event.target.checked);
      $('eventList').appendChild(item);
    });
    if (!events.length && !tasks.length && !diaryEntry?.feeling && !diaryEntry?.entry) {
      const empty = document.createElement('li');
      empty.className = 'muted';
      empty.textContent = 'No events or tasks on this date.';
      $('eventList').appendChild(empty);
    }
    renderTodayDashboard();
  }
  $('prevMonth').onclick = () => {
    viewDate.setMonth(viewDate.getMonth() - 1);
    renderCalendar();
  };
  $('nextMonth').onclick = () => {
    viewDate.setMonth(viewDate.getMonth() + 1);
    renderCalendar();
  };
  $('addEvent').onclick = () => {
    const event = $('eventInput').value.trim();
    if (!event) return;
    (state.events[selectedDate] ??= []).push(event);
    $('eventInput').value = '';
    save();
    renderCalendar();
  };
  function deleteEvent(index) {
    state.events[selectedDate].splice(index, 1);
    save();
    renderCalendar();
  }

  function renderDiary() {
    const date = $('diaryDate').value || selectedDate;
    const entry = state.diary[date] || { feeling: '', entry: '' };
    $('diaryDate').value = date;
    $('diaryDateLabel').textContent = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'long' });
    $('diaryFeeling').value = entry.feeling;
    $('diaryEntry').value = entry.entry;
    $('diaryStatus').textContent = entry.feeling && entry.entry
      ? 'Entry saved'
      : entry.feeling || entry.entry ? 'Draft saved' : 'No entry saved for this date';
  }

  function autosaveDiaryDraft() {
    const date = $('diaryDate').value;
    if (!date) return;
    const draft = {
      feeling: $('diaryFeeling').value,
      entry: $('diaryEntry').value
    };
    if (draft.feeling || draft.entry) {
      state.diary[date] = draft;
    } else {
      delete state.diary[date];
    }
    save();
    $('diaryStatus').textContent = draft.feeling && draft.entry
      ? 'Saved automatically'
      : draft.feeling || draft.entry ? 'Draft saved automatically' : 'Draft cleared';
  }

  $('diaryDate').addEventListener('change', () => {
    selectedDate = $('diaryDate').value || today;
    viewDate = new Date(`${selectedDate}T12:00:00`);
    renderDiary();
    renderCalendar();
  });
  $('diaryFeeling').addEventListener('change', autosaveDiaryDraft);
  $('diaryEntry').addEventListener('input', autosaveDiaryDraft);
  $('diaryForm').addEventListener('submit', event => {
    event.preventDefault();
    const date = $('diaryDate').value;
    state.diary[date] = {
      feeling: $('diaryFeeling').value,
      entry: $('diaryEntry').value.trim()
    };
    selectedDate = date;
    viewDate = new Date(`${date}T12:00:00`);
    save();
    renderDiary();
    renderCalendar();
  });

  function renderInventory() {
    const list = $('inventoryList');
    list.replaceChildren(...state.inventory.map((entry, index) => {
      const item = document.createElement('li');
      item.className = 'inventory-item';
      item.innerHTML = `<div><strong>${escapeHtml(entry.name)}</strong><span class="badge ${inventoryCategoryClass(entry.category)}">${escapeHtml(entry.category)}</span></div><button type="button" class="icon" aria-label="Remove ${escapeHtml(entry.name)}">×</button>`;
      item.querySelector('button').onclick = () => {
        state.inventory.splice(index, 1);
        save();
        renderInventory();
      };
      return item;
    }));
    $('inventoryCount').textContent = `${state.inventory.length} ${state.inventory.length === 1 ? 'item' : 'items'}`;
  }

  $('addInventoryItem').onclick = () => {
    const name = $('inventoryInput').value.trim();
    if (!name) return;
    state.inventory.push({ name, category: $('inventoryCategory').value });
    $('inventoryInput').value = '';
    save();
    renderInventory();
  };
  $('inventoryInput').onkeydown = event => {
    if (event.key === 'Enter') $('addInventoryItem').click();
  };

  function renderShoppingList() {
    const list = $('shoppingList');
    list.replaceChildren(...state.shoppingList.map((entry, index) => {
      const item = document.createElement('li');
      item.className = `shopping-item${entry.done ? ' completed' : ''}`;
      const label = document.createElement('label');
      label.className = 'shopping-check';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = entry.done;
      checkbox.setAttribute('aria-label', `Mark ${entry.name} ${entry.done ? 'not bought' : 'bought'}`);
      const name = document.createElement('span');
      name.textContent = entry.name;
      label.append(checkbox, name);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon';
      remove.setAttribute('aria-label', `Remove ${entry.name} from shopping list`);
      remove.textContent = '×';
      checkbox.addEventListener('change', () => {
        entry.done = checkbox.checked;
        save();
        renderShoppingList();
      });
      remove.addEventListener('click', () => {
        state.shoppingList.splice(index, 1);
        save();
        renderShoppingList();
      });
      item.append(label, remove);
      return item;
    }));
    $('shoppingCount').textContent = `${state.shoppingList.filter(item => !item.done).length} to buy`;
  }

  $('shoppingForm').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('shoppingInput').value.trim();
    if (!name) return;
    state.shoppingList.push({ id: createId(), name, done: false });
    $('shoppingInput').value = '';
    save();
    renderShoppingList();
  });

  function renderHabits() {
    renderDashboardSuggestions();
    if ($('goalGroups')) renderJournalDirectory();
    const reference = localDate(habitViewDate) || localDate(today);
    habitViewDate = iso(reference);
    const weekStart = addDays(reference, -((reference.getDay() + 6) % 7));
    const weekDates = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
    const weekKeys = weekDates.map(iso);
    const dailyTotals = weekKeys.map(date =>
      state.habits.filter(habit => habit.checkins.includes(date)).length);
    const maxDailyTotal = Math.max(...dailyTotals, 1);
    const weeklyCheckins = dailyTotals.reduce((total, count) => total + count, 0);
    const weeklyHabits = state.habits.filter(habit => habit.cadence === 'weekly');
    const goalsMet = weeklyHabits.filter(habit =>
      habit.checkins.filter(date => weekKeys.includes(date)).length >= habit.target).length;

    $('habitWeekLabel').textContent = `${weekDates[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${weekDates[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    $('habitWeekSummary').textContent = `${weeklyCheckins} ${weeklyCheckins === 1 ? 'check-in' : 'check-ins'} · ${goalsMet} of ${weeklyHabits.length} weekly goals reached`;
    $('habitWeekChart').setAttribute('aria-label', `Selected week: ${weeklyCheckins} check-ins across ${state.habits.length} habits`);
    $('habitWeekChart').replaceChildren(...weekDates.map((date, index) => {
      const column = document.createElement('div');
      column.className = `habit-chart-day${weekKeys[index] === today ? ' is-today' : ''}`;
      const count = document.createElement('strong');
      count.textContent = String(dailyTotals[index]);
      const track = document.createElement('div');
      track.className = 'habit-chart-track';
      const bar = document.createElement('i');
      bar.style.height = `${dailyTotals[index] ? dailyTotals[index] / maxDailyTotal * 100 : 0}%`;
      track.appendChild(bar);
      const label = document.createElement('span');
      label.textContent = date.toLocaleDateString(undefined, { weekday: 'short' });
      column.append(count, track, label);
      return column;
    }));

    $('habitViewDate').value = habitViewDate;
    $('habitViewDate').max = today;
    const selectedDateText = reference.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    $('habitViewRange').textContent = `Viewing periods around ${selectedDateText}.`;

    const list = $('habitList');
    if (!state.habits.length) {
      const empty = document.createElement('li');
      empty.className = 'habit-empty muted';
      empty.textContent = 'Add a habit to start tracking your routines.';
      list.replaceChildren(empty);
      return;
    }

    const query = $('habitSearch').value.trim().toLocaleLowerCase();
    const matchingHabits = state.habits.map((habit, index) => ({
      habit,
      index,
      range: getHabitRange(habit, habitViewDate, today)
    })).filter(({ habit }) =>
      (habitFilter === 'all' || habit.cadence === habitFilter)
      && (!query || habit.name.toLocaleLowerCase().includes(query)));

    if (!matchingHabits.length) {
      const empty = document.createElement('li');
      empty.className = 'habit-empty muted';
      empty.textContent = query ? 'No habits match your search.' : `No ${habitFilter} habits yet.`;
      list.replaceChildren(empty);
      return;
    }

    const formatDate = dateKey => localDate(dateKey)?.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }) || dateKey;
    list.replaceChildren(...matchingHabits.map(({ habit, index, range }) => {
      const periodCheckins = habit.checkins.filter(date =>
        date >= range.startKey && date <= range.endKey);
      const periodCount = periodCheckins.length;
      const item = document.createElement('li');
      item.className = 'habit-item';

      const heading = document.createElement('div');
      heading.className = 'habit-heading';
      const name = document.createElement('strong');
      name.className = 'habit-name';
      name.textContent = habit.name;
      const cadence = document.createElement('span');
      cadence.className = 'habit-cadence';
      cadence.textContent = habitCadenceLabel(habit);
      const editDetails = document.createElement('details');
      editDetails.className = 'habit-edit-details';
      const editSummary = document.createElement('summary');
      editSummary.textContent = 'Edit schedule';
      const editForm = document.createElement('form');
      editForm.className = 'habit-edit-form';
      editForm.innerHTML = `<label>Name<input name="name" value="${escapeHtml(habit.name)}" maxlength="80" required></label><label>Schedule<select name="cadence">${[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly'], ['custom', 'Custom interval']].map(([value, label]) => `<option value="${value}"${habit.cadence === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label><label>Goal<input name="target" type="number" min="1" max="10000" step="1" value="${habit.target}" required></label><div class="habit-edit-custom-fields" ${habit.cadence === 'custom' ? '' : 'hidden'}><label>Every<input name="interval" type="number" min="1" max="365" step="1" value="${habit.interval}" required ${habit.cadence === 'custom' ? '' : 'disabled'}></label><label>Interval<select name="intervalUnit" ${habit.cadence === 'custom' ? '' : 'disabled'}>${[['days', 'Days'], ['weeks', 'Weeks'], ['months', 'Months'], ['years', 'Years']].map(([value, label]) => `<option value="${value}"${habit.intervalUnit === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label></div><label>Starts<input name="startDate" type="date" value="${escapeHtml(habit.startDate)}"></label><label>Ends<input name="endDate" type="date" value="${escapeHtml(habit.endDate)}"></label><div class="habit-edit-actions"><button type="submit">Save schedule</button><button type="button" class="habit-edit-cancel">Cancel</button></div>`;
      const toggleEditCustomFields = () => {
        const isCustom = editForm.elements.cadence.value === 'custom';
        const customFields = editForm.querySelector('.habit-edit-custom-fields');
        customFields.hidden = !isCustom;
        customFields.querySelectorAll('input, select').forEach(field => { field.disabled = !isCustom; });
      };
      editForm.elements.cadence.addEventListener('change', toggleEditCustomFields);
      editForm.addEventListener('submit', event => {
        event.preventDefault();
        const startDate = editForm.elements.startDate.value;
        const endDate = editForm.elements.endDate.value;
        if (startDate && endDate && startDate > endDate) {
          editForm.elements.endDate.setCustomValidity('End date must be on or after the start date.');
          editForm.elements.endDate.reportValidity();
          return;
        }
        editForm.elements.endDate.setCustomValidity('');
        const target = Number(editForm.elements.target.value);
        const interval = Number(editForm.elements.interval.value);
        if (!Number.isInteger(target) || target < 1 || target > 10000) {
          editForm.elements.target.focus();
          return;
        }
        if (editForm.elements.cadence.value === 'custom'
          && (!Number.isInteger(interval) || interval < 1 || interval > 365)) {
          editForm.elements.interval.focus();
          return;
        }
        habit.name = editForm.elements.name.value.trim();
        habit.cadence = editForm.elements.cadence.value;
        habit.target = target;
        habit.interval = interval;
        habit.intervalUnit = editForm.elements.intervalUnit.value;
        habit.startDate = startDate;
        habit.endDate = endDate;
        save();
        renderHabits();
      });
      editForm.querySelector('.habit-edit-cancel').addEventListener('click', () => {
        editDetails.open = false;
      });
      editDetails.append(editSummary, editForm);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon habit-delete';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Delete ${habit.name}`);
      remove.addEventListener('click', () => requestInlineConfirmation(remove, () => {
        state.habits.splice(index, 1);
        save();
        renderHabits();
      }));
      heading.append(name, cadence, editDetails, remove);

      const count = document.createElement('p');
      count.className = 'habit-progress-label muted';
      const periodName = habit.cadence === 'custom'
        ? 'interval' : { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[habit.cadence];
      count.textContent = !range.active
        ? `Not active on ${formatDate(habitViewDate)} · ${formatDate(range.startKey)} – ${formatDate(range.endKey)}`
        : periodCount >= habit.target
          ? `${periodCount} check-ins · Goal reached · ${formatDate(range.startKey)} – ${formatDate(range.endKey)}`
          : `${periodCount} of ${habit.target} this ${periodName} · ${habit.target - periodCount} to go · ${formatDate(range.startKey)} – ${formatDate(range.endKey)}`;
      const progress = document.createElement('div');
      progress.className = 'bar habit-progress';
      progress.setAttribute('role', 'progressbar');
      progress.setAttribute('aria-label', `${habit.name} ${habitCadenceLabel(habit)} goal progress`);
      progress.setAttribute('aria-valuemin', '0');
      progress.setAttribute('aria-valuemax', String(habit.target));
      progress.setAttribute('aria-valuenow', String(Math.min(periodCount, habit.target)));
      const fill = document.createElement('i');
      fill.style.width = `${Math.min(periodCount / habit.target * 100, 100)}%`;
      progress.appendChild(fill);

      const days = document.createElement('div');
      days.className = `habit-checkin-grid${habit.cadence === 'monthly' ? ' is-month' : ''}`;
      const dayButtons = [];
      if (habit.cadence === 'daily') {
        dayButtons.push(reference);
      } else if (habit.cadence === 'weekly') {
        weekDates.forEach(date => dayButtons.push(date));
      } else if (habit.cadence === 'monthly') {
        const monthStart = new Date(reference.getFullYear(), reference.getMonth(), 1);
        const monthLength = new Date(reference.getFullYear(), reference.getMonth() + 1, 0).getDate();
        ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach(day => {
          const label = document.createElement('span');
          label.className = 'habit-calendar-weekday';
          label.textContent = day;
          days.appendChild(label);
        });
        for (let index = 0; index < monthStart.getDay(); index++) {
          const blank = document.createElement('span');
          blank.className = 'habit-calendar-empty';
          days.appendChild(blank);
        }
        for (let day = 1; day <= monthLength; day++) {
          dayButtons.push(new Date(reference.getFullYear(), reference.getMonth(), day));
        }
      } else if (habit.cadence === 'custom') {
        const intervalDays = Math.round((range.end.getTime() - range.start.getTime()) / 86400000) + 1;
        if (intervalDays <= 31) {
          for (let offset = 0; offset < intervalDays; offset++) {
            dayButtons.push(addDays(range.start, offset));
          }
        }
      } else {
        days.classList.add('is-year');
        for (let month = 0; month < 12; month++) {
          const monthStart = new Date(reference.getFullYear(), month, 1);
          const monthEnd = new Date(reference.getFullYear(), month + 1, 0);
          const monthCount = habit.checkins.filter(date =>
            date >= iso(monthStart) && date <= iso(monthEnd)
            && date >= range.startKey && date <= range.endKey).length;
          const summary = document.createElement('span');
          summary.className = 'habit-month-summary';
          summary.textContent = `${monthStart.toLocaleDateString(undefined, { month: 'short' })} · ${monthCount}`;
          days.appendChild(summary);
        }
      }

      dayButtons.forEach(date => {
        const dateKey = iso(date);
        const complete = habit.checkins.includes(dateKey);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `habit-day-toggle${complete ? ' is-complete' : ''}${dateKey === today ? ' is-today' : ''}`;
        button.disabled = dateKey > today || dateKey < range.startKey || dateKey > range.endKey;
        button.setAttribute('aria-pressed', String(complete));
        button.setAttribute('aria-label', `${complete ? 'Remove' : 'Log'} ${habit.name} for ${date.toLocaleDateString(undefined, { dateStyle: 'full' })}`);
        const mark = document.createElement('strong');
        if (habit.cadence === 'monthly') {
          mark.textContent = complete ? '✓' : date.getDate().toString();
        } else {
          const dayLabel = document.createElement('span');
          dayLabel.textContent = date.toLocaleDateString(undefined, { weekday: 'short' });
          mark.textContent = complete ? '✓' : date.getDate().toString();
          button.appendChild(dayLabel);
        }
        button.appendChild(mark);
        button.addEventListener('click', () => {
          if (complete) {
            habit.checkins = habit.checkins.filter(entry => entry !== dateKey);
          } else {
            habit.checkins.push(dateKey);
          }
          save();
          renderHabits();
        });
        days.appendChild(button);
      });

      const logForm = document.createElement('form');
      logForm.className = 'habit-log-form';
      logForm.innerHTML = '<label>Log date<input name="date" type="date" required></label><button type="submit">Log check-in</button>';
      const logDate = logForm.elements.date;
      const maxLogDate = range.endKey < today ? range.endKey : today;
      logDate.min = range.startKey;
      logDate.max = maxLogDate;
      logDate.value = habitViewDate >= range.startKey && habitViewDate <= maxLogDate
        ? habitViewDate : range.startKey;
      const canLogInRange = range.active && maxLogDate >= range.startKey;
      logDate.disabled = !canLogInRange;
      logForm.querySelector('button').disabled = !canLogInRange;
      logForm.addEventListener('submit', event => {
        event.preventDefault();
        const date = logDate.value;
        if (!date || date < range.startKey || date > range.endKey || date > today) return;
        if (!habit.checkins.includes(date)) {
          habit.checkins.push(date);
          habit.checkins.sort();
          save();
          renderHabits();
        }
      });

      item.append(heading, count, progress, days, logForm);
      return item;
    }));
  }

  function updateHabitFormFields() {
    const cadence = $('habitCadence').value;
    const isCustom = cadence === 'custom';
    $('habitCustomFields').hidden = !isCustom;
    $('habitCustomFields').querySelectorAll('input, select').forEach(field => { field.disabled = !isCustom; });
    $('habitTargetUnit').textContent = isCustom
      ? 'times / interval'
      : `times / ${{ daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[cadence]}`;
  }

  $('newHabitButton').addEventListener('click', () => {
    $('habitForm').hidden = false;
    $('habitName').focus();
  });
  $('cancelHabitForm').addEventListener('click', () => {
    $('habitForm').reset();
    $('habitTarget').value = '3';
    $('habitForm').hidden = true;
    updateHabitFormFields();
  });
  $('habitCadence').addEventListener('change', updateHabitFormFields);
  updateHabitFormFields();
  document.querySelectorAll('[data-habit-filter]').forEach(button => {
    button.addEventListener('click', () => {
      habitFilter = button.dataset.habitFilter;
      document.querySelectorAll('[data-habit-filter]').forEach(filter =>
        filter.setAttribute('aria-pressed', String(filter === button)));
      renderHabits();
    });
  });
  $('habitSearch').addEventListener('input', renderHabits);
  $('habitViewDate').addEventListener('change', () => {
    habitViewDate = $('habitViewDate').value || today;
    renderHabits();
  });

  $('habitForm').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('habitName').value.trim();
    if (!name) return;
    const cadence = $('habitCadence').value;
    const target = Number($('habitTarget').value);
    const interval = Number($('habitInterval').value);
    const startDate = $('habitStartDate').value || (cadence === 'custom' ? today : '');
    const endDate = $('habitEndDate').value;
    if (!Number.isInteger(target) || target < 1 || target > 10000) {
      $('habitTarget').focus();
      return;
    }
    if (cadence === 'custom' && (!Number.isInteger(interval) || interval < 1 || interval > 365)) {
      $('habitInterval').focus();
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      $('habitEndDate').setCustomValidity('End date must be on or after the start date.');
      $('habitEndDate').reportValidity();
      return;
    }
    $('habitEndDate').setCustomValidity('');
    state.habits.push({
      id: createId(),
      name,
      cadence,
      target,
      interval,
      intervalUnit: $('habitIntervalUnit').value,
      startDate,
      endDate,
      checkins: []
    });
    $('habitForm').reset();
    $('habitTarget').value = '3';
    $('habitForm').hidden = true;
    updateHabitFormFields();
    save();
    renderHabits();
  });

  function renderJournalDirectory() {
    renderDashboardSuggestions();
    const goalPeriods = [['daily', 'Daily goals'], ['weekly', 'Weekly goals'], ['monthly', 'Monthly goals'], ['yearly', 'Yearly goals']];
    $('goalGroups').replaceChildren(...goalPeriods.map(([period, title]) => {
      const section = document.createElement('section');
      section.className = 'directory-group';
      const heading = document.createElement('h3');
      heading.textContent = title;
      const list = document.createElement('ul');
      list.className = 'directory-list';
      const goals = state.goals.filter(goal => goal.period === period);
      if (!goals.length) {
        const empty = document.createElement('li');
        empty.className = 'directory-empty';
        empty.textContent = 'No goals here yet.';
        list.append(empty);
      }
      goals.forEach(goal => {
        const item = document.createElement('li');
        item.className = 'directory-item';
        const details = document.createElement('div');
        details.className = 'directory-item-details';
        const name = document.createElement('strong');
        name.textContent = goal.name;
        details.append(name);
        if (goal.category || goal.target) {
          const extra = document.createElement('span');
          extra.textContent = [goal.category, goal.target].filter(Boolean).join(' · ');
          details.append(extra);
        }
        const actions = document.createElement('div');
        actions.className = 'directory-actions';
        actions.append(
          createDirectoryAction('Edit goal', 'Edit', () => editGoal(goal)),
          createDirectoryAction('Delete goal', 'Delete', button => requestInlineConfirmation(button, () => {
            state.goals = state.goals.filter(item => item.id !== goal.id);
            save();
            renderJournalDirectory();
          }))
        );
        item.append(details, actions);
        list.append(item);
      });
      section.append(heading, list);
      return section;
    }));

    const habitPeriods = [['daily', 'Daily habits'], ['weekly', 'Weekly habits'], ['monthly', 'Monthly habits'], ['yearly', 'Yearly habits'], ['custom', 'Custom interval habits']];
    $('journalHabitGroups').replaceChildren(...habitPeriods.map(([period, title]) => {
      const section = document.createElement('section');
      section.className = 'directory-group';
      const heading = document.createElement('h3');
      heading.textContent = title;
      const list = document.createElement('ul');
      list.className = 'directory-list';
      const habits = state.habits.filter(habit => habit.cadence === period);
      if (!habits.length) {
        const empty = document.createElement('li');
        empty.className = 'directory-empty';
        empty.textContent = 'No habits here yet.';
        list.append(empty);
      }
      habits.forEach(habit => {
        const item = document.createElement('li');
        item.className = 'directory-item';
        const details = document.createElement('div');
        details.className = 'directory-item-details';
        const name = document.createElement('strong');
        name.textContent = habit.name;
        const cadence = habit.cadence === 'custom'
          ? `Every ${habit.interval} ${habit.intervalUnit}`
          : { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }[habit.cadence];
        const target = document.createElement('span');
        target.textContent = `${cadence} · ${habit.target} ${habit.target === 1 ? 'time' : 'times'}`;
        details.append(name, target);
        if (habit.category) {
          const category = document.createElement('span');
          category.className = 'directory-category';
          category.textContent = habit.category;
          details.append(category);
        }
        const actions = document.createElement('div');
        actions.className = 'directory-actions';
        actions.append(
          createDirectoryAction('Edit habit', 'Edit', () => editDirectoryHabit(habit)),
          createDirectoryAction('Delete habit', 'Delete', button => requestInlineConfirmation(button, () => {
            state.habits = state.habits.filter(item => item.id !== habit.id);
            save();
            renderJournalDirectory();
            renderHabits();
          }))
        );
        item.append(details, actions);
        list.append(item);
      });
      section.append(heading, list);
      return section;
    }));
  }

  function createDirectoryAction(label, text, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button';
    button.textContent = text;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => action(button));
    return button;
  }

  function editGoal(goal) {
    editingGoalId = goal.id;
    $('goalName').value = goal.name;
    $('goalPeriod').value = goal.period;
    $('goalCategory').value = goal.category;
    $('goalTarget').value = goal.target;
    $('goalForm').hidden = false;
    $('goalSaveButton').textContent = 'Save goal';
    $('goalName').focus();
  }

  function editDirectoryHabit(habit) {
    editingDirectoryHabitId = habit.id;
    $('directoryHabitName').value = habit.name;
    $('directoryHabitCadence').value = habit.cadence;
    $('directoryHabitTarget').value = habit.target;
    $('directoryHabitCategory').value = habit.category;
    $('directoryHabitIntervalCount').value = habit.interval;
    $('directoryHabitIntervalUnit').value = habit.intervalUnit;
    $('directoryHabitForm').hidden = false;
    $('directoryHabitSaveButton').textContent = 'Save habit';
    updateDirectoryHabitFields();
    $('directoryHabitName').focus();
  }

  function updateDirectoryHabitFields() {
    const custom = $('directoryHabitCadence').value === 'custom';
    $('directoryHabitCustomFields').hidden = !custom;
    $('directoryHabitCustomFields').querySelectorAll('input, select').forEach(field => { field.disabled = !custom; });
  }

  function financeCurrency(amount) {
    return formatCurrency(amount, state.financeCurrency);
  }

  function renderFinanceChart(periods) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    const width = 720;
    const height = 300;
    const left = 64;
    const right = 18;
    const top = 18;
    const bottom = 42;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const values = periods.map(period => {
      const entries = state.financeTransactions.filter(item => item.date >= period.start && item.date <= period.end);
      return {
        ...period,
        income: entries.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0),
        expenses: entries.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0)
      };
    });
    const maximum = Math.max(1, ...values.flatMap(item => [item.income, item.expenses]));
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Income and expenses over time');
    for (let index = 0; index <= 4; index += 1) {
      const y = top + plotHeight * index / 4;
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', left);
      line.setAttribute('x2', width - right);
      line.setAttribute('y1', y);
      line.setAttribute('y2', y);
      line.setAttribute('class', 'finance-grid-line');
      svg.append(line);
      const label = document.createElementNS(svgNS, 'text');
      label.setAttribute('x', left - 8);
      label.setAttribute('y', y + 4);
      label.setAttribute('text-anchor', 'end');
      label.setAttribute('class', 'finance-axis-label');
      label.textContent = (maximum * (4 - index) / 4).toLocaleString(undefined, { maximumFractionDigits: 0 });
      svg.append(label);
    }
    const slot = plotWidth / values.length;
    const barWidth = Math.min(24, slot * 0.28);
    values.forEach((item, index) => {
      const center = left + slot * (index + 0.5);
      [
        { value: item.income, offset: -barWidth / 2, className: 'finance-income-bar' },
        { value: item.expenses, offset: barWidth / 2, className: 'finance-expense-bar' }
      ].forEach(bar => {
        const barHeight = bar.value / maximum * plotHeight;
        const rect = document.createElementNS(svgNS, 'rect');
        rect.setAttribute('x', center + bar.offset);
        rect.setAttribute('y', top + plotHeight - barHeight);
        rect.setAttribute('width', barWidth);
        rect.setAttribute('height', Math.max(barHeight, 1));
        rect.setAttribute('rx', 4);
        rect.setAttribute('class', bar.className);
        svg.append(rect);
      });
      const label = document.createElementNS(svgNS, 'text');
      label.setAttribute('x', center);
      label.setAttribute('y', height - 12);
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('class', 'finance-axis-label');
      label.textContent = item.label;
      svg.append(label);
    });
    return svg;
  }

  function renderFinanceProjects(transactions) {
    const projects = new Map();
    transactions.filter(item => item.project.trim()).forEach(transaction => {
      const name = transaction.project.trim();
      if (!projects.has(name)) projects.set(name, { name, income: 0, expenses: 0 });
      projects.get(name)[transaction.type === 'income' ? 'income' : 'expenses'] += transaction.amount;
    });
    const entries = Array.from(projects.values()).sort((a, b) => (b.income - b.expenses) - (a.income - a.expenses));
    const list = $('financeProjectList');
    if (!entries.length) {
      list.innerHTML = '<p class="finance-empty">Add a project or venture to an entry to see its ROI.</p>';
      return;
    }
    list.replaceChildren(...entries.map(project => {
      const card = document.createElement('article');
      card.className = 'finance-project';
      const roi = project.expenses ? (project.income - project.expenses) / project.expenses * 100 : null;
      const heading = document.createElement('div');
      heading.className = 'finance-project-summary';
      const name = document.createElement('strong');
      name.textContent = project.name;
      const returnLabel = document.createElement('span');
      returnLabel.className = roi !== null && roi < 0 ? 'negative' : 'positive';
      returnLabel.textContent = roi === null ? 'No expenses' : `${roi >= 0 ? '+' : ''}${roi.toFixed(1)}% ROI`;
      heading.append(name, returnLabel);
      const totals = document.createElement('p');
      totals.textContent = `${financeCurrency(project.income)} income · ${financeCurrency(project.expenses)} expenses`;
      const net = document.createElement('span');
      net.className = 'finance-project-net';
      net.textContent = `Net ${financeCurrency(project.income - project.expenses)}`;
      card.append(heading, totals, net);
      return card;
    }));
  }

  function renderFinance() {
    renderDashboardSuggestions();
    const monthInput = $('financeMonth');
    const month = monthInput.value || today.slice(0, 7);
    monthInput.value = month;
    $('financeCurrency').value = state.financeCurrency;
    const transactions = state.financeTransactions.filter(item => item.date.startsWith(month));
    const income = transactions.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0);
    const expenses = transactions.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0);
    const net = income - expenses;
    const roi = expenses ? net / expenses * 100 : null;
    $('financeTotalIncome').textContent = financeCurrency(income);
    $('financeTotalExpenses').textContent = financeCurrency(expenses);
    $('financeNetProfit').textContent = financeCurrency(net);
    $('financeROI').textContent = roi === null ? '—' : `${roi >= 0 ? '+' : ''}${roi.toFixed(1)}%`;
    $('financeROI').className = roi !== null && roi < 0 ? 'negative' : 'positive';
    $('financeExpenseRatio').textContent = income ? `${(expenses / income * 100).toFixed(1)}% of income` : 'No income recorded';

    const categoryFilter = $('financeCategoryFilter');
    const selectedCategory = categoryFilter.value;
    const categories = [...new Set(state.financeTransactions.map(item => item.category).filter(Boolean))].sort();
    categoryFilter.replaceChildren(new Option('All categories', ''));
    categories.forEach(category => categoryFilter.add(new Option(category, category)));
    if (categories.includes(selectedCategory)) categoryFilter.value = selectedCategory;
    const query = $('financeSearch').value.trim().toLowerCase();
    const filtered = transactions.filter(item =>
      (!categoryFilter.value || item.category === categoryFilter.value) &&
      (!query || `${item.description} ${item.category} ${item.project}`.toLowerCase().includes(query)));
    const table = $('financeTransactionList');
    if (!filtered.length) {
      const row = document.createElement('tr');
      const empty = document.createElement('td');
      empty.colSpan = 7;
      empty.className = 'finance-empty';
      empty.textContent = transactions.length ? 'No entries match those filters.' : 'No transactions this month yet.';
      row.append(empty);
      table.replaceChildren(row);
    } else {
      table.replaceChildren(...filtered.sort((a, b) => b.date.localeCompare(a.date)).map(transaction => {
        const row = document.createElement('tr');
        const projectItems = transactions.filter(item => item.project && item.project === transaction.project);
        const projectIncome = projectItems.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0);
        const projectExpenses = projectItems.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0);
        const projectROI = projectExpenses ? (projectIncome - projectExpenses) / projectExpenses * 100 : null;
        row.innerHTML = `
          <td>${escapeHtml(new Date(`${transaction.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }))}</td>
          <td><span class="finance-type ${transaction.type}">${transaction.type === 'income' ? 'Income' : 'Expense'}</span></td>
          <td>${escapeHtml(transaction.description)}</td>
          <td>${escapeHtml(transaction.category || '—')}</td>
          <td class="${transaction.type === 'income' ? 'positive' : 'negative'}">${transaction.type === 'income' ? '+' : '−'}${escapeHtml(financeCurrency(transaction.amount))}</td>
          <td>${projectROI === null ? '—' : `${projectROI >= 0 ? '+' : ''}${projectROI.toFixed(1)}%`}</td>
          <td class="finance-row-actions">
            <button type="button" class="text-button" data-finance-edit="${escapeHtml(transaction.id)}">Edit</button>
            <button type="button" class="text-button danger" data-finance-delete="${escapeHtml(transaction.id)}">Delete</button>
          </td>`;
        return row;
      }));
      table.querySelectorAll('[data-finance-edit]').forEach(button => button.addEventListener('click', () =>
        editFinanceTransaction(state.financeTransactions.find(item => item.id === button.dataset.financeEdit))));
      table.querySelectorAll('[data-finance-delete]').forEach(button => button.addEventListener('click', () => {
        const item = state.financeTransactions.find(transaction => transaction.id === button.dataset.financeDelete);
        if (!item) return;
        requestInlineConfirmation(button, () => {
          state.financeTransactions = state.financeTransactions.filter(transaction => transaction.id !== item.id);
          save();
          renderFinance();
        });
      }));
    }
    $('financeChart').replaceChildren(renderFinanceChart(getFinancePeriods($('financeChartRange').value || 'monthly', month)));
    const monthHistory = getFinancePeriods('monthly', month);
    $('financeMonthHistory').replaceChildren(...monthHistory.map(period => {
      const entries = state.financeTransactions.filter(item => item.date >= period.start && item.date <= period.end);
      const monthIncome = entries.filter(item => item.type === 'income').reduce((sum, item) => sum + item.amount, 0);
      const monthExpenses = entries.filter(item => item.type === 'expense').reduce((sum, item) => sum + item.amount, 0);
      const monthROI = monthExpenses ? (monthIncome - monthExpenses) / monthExpenses * 100 : null;
      const row = document.createElement('tr');
      if (period.start.startsWith(month)) row.className = 'is-selected-month';
      row.innerHTML = `
        <td>${escapeHtml(new Date(`${period.start}T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }))}</td>
        <td class="positive">${escapeHtml(financeCurrency(monthIncome))}</td>
        <td class="negative">${escapeHtml(financeCurrency(monthExpenses))}</td>
        <td class="${monthROI !== null && monthROI < 0 ? 'negative' : 'positive'}">${monthROI === null ? '—' : `${monthROI >= 0 ? '+' : ''}${monthROI.toFixed(1)}%`}</td>`;
      return row;
    }));
    renderFinanceProjects(transactions);
  }

  function editFinanceTransaction(transaction) {
    if (!transaction) return;
    editingFinanceId = transaction.id;
    $('financeEntryType').value = transaction.type;
    $('financeEntryDate').value = transaction.date;
    $('financeEntryDescription').value = transaction.description;
    $('financeEntryAmount').value = transaction.amount;
    $('financeEntryCategory').value = transaction.category;
    $('financeEntryProject').value = transaction.project;
    $('financeEntryNotes').value = transaction.notes;
    $('financeEntryForm').hidden = false;
    $('financeEntrySaveButton').textContent = 'Save entry';
    $('financeEntryDescription').focus();
  }

  function initializeFinance() {
    $('financeMonth').value = today.slice(0, 7);
    $('financeEntryDate').value = today;
    $('financeNewEntry').addEventListener('click', () => {
      editingFinanceId = '';
      $('financeEntryForm').reset();
      $('financeEntryDate').value = today;
      $('financeEntrySaveButton').textContent = 'Add entry';
      $('financeEntryForm').hidden = false;
      $('financeEntryDescription').focus();
    });
    $('financeEntryCancel').addEventListener('click', () => {
      editingFinanceId = '';
      $('financeEntryForm').reset();
      $('financeEntryDate').value = today;
      $('financeEntryForm').hidden = true;
      $('financeEntrySaveButton').textContent = 'Add entry';
    });
    $('financeEntryForm').addEventListener('submit', event => {
      event.preventDefault();
      const amount = Number($('financeEntryAmount').value);
      if (!Number.isFinite(amount) || amount <= 0) {
        $('financeEntryAmount').focus();
        return;
      }
      const entry = {
        id: editingFinanceId || createId(),
        type: $('financeEntryType').value,
        date: $('financeEntryDate').value,
        description: $('financeEntryDescription').value.trim(),
        amount,
        category: $('financeEntryCategory').value.trim(),
        project: $('financeEntryProject').value.trim(),
        notes: $('financeEntryNotes').value.trim()
      };
      if (!entry.date || !entry.description) return;
      if (editingFinanceId) {
        state.financeTransactions = state.financeTransactions.map(item => item.id === editingFinanceId ? entry : item);
      } else {
        state.financeTransactions.push(entry);
      }
      $('financeMonth').value = entry.date.slice(0, 7);
      editingFinanceId = '';
      $('financeEntryForm').reset();
      $('financeEntryDate').value = today;
      $('financeEntryForm').hidden = true;
      $('financeEntrySaveButton').textContent = 'Add entry';
      save();
      renderFinance();
    });
    $('financeMonth').addEventListener('change', renderFinance);
    $('financeCurrency').addEventListener('change', () => {
      state.financeCurrency = $('financeCurrency').value;
      save();
      renderFinance();
    });
    $('financeChartRange').addEventListener('change', renderFinance);
    $('financeSearch').addEventListener('input', renderFinance);
    $('financeCategoryFilter').addEventListener('change', renderFinance);
    $('financeExport').addEventListener('click', () => {
      const month = $('financeMonth').value;
      const query = $('financeSearch').value.trim().toLowerCase();
      const category = $('financeCategoryFilter').value;
      const entries = state.financeTransactions.filter(item =>
        item.date.startsWith(month) &&
        (!category || item.category === category) &&
        (!query || `${item.description} ${item.category} ${item.project}`.toLowerCase().includes(query)));
      const columns = ['Date', 'Type', 'Description', 'Category', 'Amount', 'Project', 'Notes'];
      const csvCell = value => {
        const text = String(value);
        const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
        return `"${safeText.replace(/"/g, '""')}"`;
      };
      const csv = [columns, ...entries.map(item => [
        item.date, item.type, item.description, item.category, item.amount, item.project, item.notes
      ])].map(row => row.map(csvCell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `daylight-finances-${month}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  function initializeJournalDirectory() {
    if (!$('goalGroups')) return;
    $('newGoalButton').addEventListener('click', () => {
      editingGoalId = '';
      $('goalForm').reset();
      $('goalSaveButton').textContent = 'Add goal';
      $('goalForm').hidden = false;
      $('goalName').focus();
    });
    $('goalCancelButton').addEventListener('click', () => {
      editingGoalId = '';
      $('goalForm').reset();
      $('goalForm').hidden = true;
      $('goalSaveButton').textContent = 'Add goal';
    });
    $('goalForm').addEventListener('submit', event => {
      event.preventDefault();
      const goal = {
        id: editingGoalId || createId(),
        name: $('goalName').value.trim(),
        period: $('goalPeriod').value,
        category: $('goalCategory').value.trim(),
        target: $('goalTarget').value.trim()
      };
      if (!goal.name) return;
      if (editingGoalId) state.goals = state.goals.map(item => item.id === editingGoalId ? goal : item);
      else state.goals.push(goal);
      editingGoalId = '';
      $('goalForm').reset();
      $('goalForm').hidden = true;
      $('goalSaveButton').textContent = 'Add goal';
      save();
      renderJournalDirectory();
    });
    $('newDirectoryHabitButton').addEventListener('click', () => {
      editingDirectoryHabitId = '';
      $('directoryHabitForm').reset();
      $('directoryHabitTarget').value = '3';
      $('directoryHabitForm').hidden = false;
      $('directoryHabitSaveButton').textContent = 'Add habit';
      updateDirectoryHabitFields();
      $('directoryHabitName').focus();
    });
    $('directoryHabitCancelButton').addEventListener('click', () => {
      editingDirectoryHabitId = '';
      $('directoryHabitForm').reset();
      $('directoryHabitForm').hidden = true;
      $('directoryHabitTarget').value = '3';
      $('directoryHabitSaveButton').textContent = 'Add habit';
      updateDirectoryHabitFields();
    });
    $('directoryHabitCadence').addEventListener('change', updateDirectoryHabitFields);
    $('directoryHabitForm').addEventListener('submit', event => {
      event.preventDefault();
      const name = $('directoryHabitName').value.trim();
      const target = Number($('directoryHabitTarget').value);
      const cadence = $('directoryHabitCadence').value;
      const interval = Number($('directoryHabitIntervalCount').value);
      if (!name || !Number.isInteger(target) || target < 1 || target > 10000) return;
      if (cadence === 'custom' && (!Number.isInteger(interval) || interval < 1 || interval > 365)) return;
      const current = state.habits.find(item => item.id === editingDirectoryHabitId);
      const habit = {
        id: editingDirectoryHabitId || createId(),
        name,
        category: $('directoryHabitCategory').value.trim(),
        cadence,
        target,
        interval: cadence === 'custom' ? interval : 1,
        intervalUnit: $('directoryHabitIntervalUnit').value,
        startDate: current?.startDate || (cadence === 'custom' ? today : ''),
        endDate: current?.endDate || '',
        checkins: current?.checkins || []
      };
      if (editingDirectoryHabitId) state.habits = state.habits.map(item => item.id === editingDirectoryHabitId ? habit : item);
      else state.habits.push(habit);
      editingDirectoryHabitId = '';
      $('directoryHabitForm').reset();
      $('directoryHabitTarget').value = '3';
      $('directoryHabitForm').hidden = true;
      $('directoryHabitSaveButton').textContent = 'Add habit';
      updateDirectoryHabitFields();
      save();
      renderJournalDirectory();
      renderHabits();
    });
    renderJournalDirectory();
  }

  function renderSkills() {
    const list = $('skillList');
    list.replaceChildren(...state.skills.map((skill, index) => {
      const item = document.createElement('li');
      item.innerHTML = `<span>${escapeHtml(skill)}</span><button type="button" class="icon" aria-label="Remove ${escapeHtml(skill)}">×</button>`;
      item.querySelector('button').onclick = () => {
        state.skills.splice(index, 1);
        save();
        renderSkills();
      };
      return item;
    }));
  }

  $('addSkill').onclick = () => {
    const skill = $('skillInput').value.trim();
    if (!skill) return;
    state.skills.push(skill);
    $('skillInput').value = '';
    save();
    renderSkills();
  };
  $('skillInput').onkeydown = event => {
    if (event.key === 'Enter') $('addSkill').click();
  };

  function getSelectedNote() {
    const notebook = state.notebooks.find(entry => entry.id === selectedNote.notebookId);
    const page = notebook?.pages.find(entry => entry.id === selectedNote.pageId);
    const note = selectedNote.subpageId
      ? page?.subpages.find(entry => entry.id === selectedNote.subpageId)
      : page;
    return { notebook, page, note };
  }

  function getNoteContentHtml(note) {
    if (note.contentFormat === 'html') return sanitizeNoteContent(note.content, note.attachments);
    return note.content.split(/\r?\n/).map(line => `<p>${escapeHtml(line) || '<br>'}</p>`).join('');
  }

  const sanitizeNoteContent = createNoteSanitizer(findNoteById);

  function parseNoteTags(value) {
    return [...new Set(String(value || '').split(',').map(tag => tag.trim().replace(/^#/, '')).filter(Boolean))];
  }

  function renderNoteTags(note) {
    const list = $('noteTagList');
    list.replaceChildren(...note.tags.map(tag => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'note-tag';
      button.textContent = `#${tag}`;
      button.addEventListener('click', () => {
        $('noteSearch').value = `#${tag}`;
        renderNoteSearch();
        $('noteSearch').focus();
      });
      return button;
    }));
  }

  function renderNoteSearch() {
    const query = $('noteSearch').value.trim().toLocaleLowerCase();
    const results = $('noteSearchResults');
    results.replaceChildren();
    results.hidden = !query;
    if (!query) return;
    const terms = query.split(/\s+/).filter(Boolean);
    const matches = getAllNoteRecords().filter(({ note, notebookName }) => {
      const body = note.contentFormat === 'html'
        ? new DOMParser().parseFromString(getNoteContentHtml(note), 'text/html').body.textContent
        : note.content;
      const searchable = `${notebookName} ${note.title} ${note.tags.join(' ')} ${note.tags.map(tag => `#${tag}`).join(' ')} ${body}`
        .toLocaleLowerCase();
      return terms.every(term => searchable.includes(term));
    }).slice(0, 30);
    if (!matches.length) {
      const empty = document.createElement('li');
      empty.className = 'muted';
      empty.textContent = 'No notes match that search.';
      results.appendChild(empty);
      return;
    }
    matches.forEach(({ note, notebookName }) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'option');
      const title = document.createElement('strong');
      title.textContent = note.title;
      const details = document.createElement('span');
      details.textContent = `${notebookName}${note.tags.length ? ` · ${note.tags.map(tag => `#${tag}`).join(' ')}` : ''}`;
      button.append(title, details);
      button.addEventListener('click', () => {
        openNoteById(note.id);
        results.hidden = true;
      });
      item.appendChild(button);
      results.appendChild(item);
    });
  }

  function getNoteReferences(note) {
    const content = getNoteContentHtml(note);
    const parsed = new DOMParser().parseFromString(content, 'text/html');
    return [...parsed.querySelectorAll('a[data-note-id]')].map(link => link.dataset.noteId);
  }

  function renderNoteContext(note) {
    const backlinks = $('noteBacklinks');
    const backlinkedNotes = getAllNoteRecords().filter(({ note: candidate }) =>
      candidate.id !== note.id && getNoteReferences(candidate).includes(note.id));
    if (!backlinkedNotes.length) {
      const empty = document.createElement('li');
      empty.className = 'muted';
      empty.textContent = 'No backlinks yet. Link another note to see it here.';
      backlinks.replaceChildren(empty);
    } else {
      backlinks.replaceChildren(...backlinkedNotes.map(({ note: source, notebookName }) => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = source.title;
        button.addEventListener('click', () => openNoteById(source.id));
        const location = document.createElement('span');
        location.textContent = notebookName;
        item.append(button, location);
        return item;
      }));
    }

    const linkedTasks = $('noteLinkedTasks');
    const tasks = state.tasks.filter(task => task.noteId === note.id);
    if (!tasks.length) {
      const empty = document.createElement('li');
      empty.className = 'muted';
      empty.textContent = 'No tasks linked to this note.';
      linkedTasks.replaceChildren(empty);
    } else {
      linkedTasks.replaceChildren(...tasks.map(task => {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = task.text;
        button.addEventListener('click', () => showPage('tasks'));
        const status = document.createElement('span');
        status.textContent = task.done ? 'Completed' : task.date ? `Due ${task.date}` : 'Open';
        item.append(button, status);
        return item;
      }));
    }
  }

  async function getNoteAssetUrl(attachment) {
    const cached = noteAssetUrlCache.get(attachment.path);
    if (cached && cached.expiresAt > Date.now() + 30000) return cached.url;
    if (!supabaseClient || !currentUser || !attachment.path.startsWith(`${currentUser.id}/`)) {
      $('noteSaveStatus').textContent = 'Sign in to load this private attachment.';
      return '';
    }
    try {
      const { data, error } = await supabaseClient.storage.from(NOTE_ASSET_BUCKET)
        .createSignedUrl(attachment.path, 3600);
      if (error) {
        console.error('Could not load note attachment:', error);
        $('noteSaveStatus').textContent = `Could not load ${attachment.name}: ${error.message}`;
        return '';
      }
      noteAssetUrlCache.set(attachment.path, { url: data.signedUrl, expiresAt: Date.now() + 3500000 });
      return data.signedUrl;
    } catch (error) {
      console.error('Could not load note attachment:', error);
      const message = error instanceof Error ? error.message : String(error);
      $('noteSaveStatus').textContent = `Could not load ${attachment.name}: ${message}`;
      return '';
    }
  }

  async function renderNoteAssets(note) {
    const editor = $('noteContent');
    const references = [...editor.querySelectorAll('[data-attachment-id]')];
    for (const reference of references) {
      const attachment = note.attachments.find(item => item.id === reference.dataset.attachmentId);
      if (!attachment) continue;
      const url = await getNoteAssetUrl(attachment);
      if (!url || (selectedNote.pageId !== note.id && selectedNote.subpageId !== note.id)) continue;
      if (reference.tagName === 'IMG') reference.src = url;
      if (reference.tagName === 'A') {
        reference.href = url;
        reference.target = '_blank';
        reference.rel = 'noopener noreferrer';
      }
    }

    const list = $('noteAttachments');
    list.replaceChildren(...note.attachments.map(attachment => {
      const item = document.createElement('div');
      item.className = 'note-attachment';
      const name = document.createElement('span');
      name.textContent = `${attachment.name} · ${(attachment.size / 1024 / 1024).toFixed(1)} MB`;
      item.appendChild(name);
      if (attachment.type.startsWith('image/')) {
        const image = document.createElement('img');
        image.alt = attachment.name;
        item.prepend(image);
        void getNoteAssetUrl(attachment).then(url => {
          if (url && image.isConnected) image.src = url;
        });
      }
      const link = document.createElement('a');
      link.textContent = 'Open attachment';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      void getNoteAssetUrl(attachment).then(url => {
        if (url && link.isConnected) link.href = url;
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () =>
        requestInlineConfirmation(remove, () => void removeNoteAttachment(note, attachment)));
      item.append(link, remove);
      return item;
    }));
  }

  async function removeStoredNoteAttachments(attachments) {
    if (!attachments.length) return true;
    if (!supabaseClient || !currentUser) {
      $('noteSaveStatus').textContent = 'Sign in before deleting synced attachments.';
      return false;
    }
    const paths = attachments.map(attachment => attachment.path);
    if (paths.some(path => !path.startsWith(`${currentUser.id}/`))) {
      $('noteSaveStatus').textContent = 'Attachment ownership could not be verified; nothing was deleted.';
      return false;
    }
    try {
      const { error } = await supabaseClient.storage.from(NOTE_ASSET_BUCKET).remove(paths);
      if (error) {
        console.error('Could not delete note attachments:', error);
        $('noteSaveStatus').textContent = `Could not delete attachments: ${error.message}`;
        return false;
      }
    } catch (error) {
      console.error('Could not delete note attachments:', error);
      const message = error instanceof Error ? error.message : String(error);
      $('noteSaveStatus').textContent = `Could not delete attachments: ${message}`;
      return false;
    }
    paths.forEach(path => noteAssetUrlCache.delete(path));
    return true;
  }

  function createNoteRecord(title) {
    return { id: createId(), title, content: '', contentFormat: 'html', tags: [], attachments: [] };
  }

  function scheduleNoteAutosave(note) {
    if (selectedNote.pageId !== note.id && selectedNote.subpageId !== note.id) return;
    $('noteContent').querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
      checkbox.toggleAttribute('checked', checkbox.checked);
    });
    note.content = sanitizeNoteContent($('noteContent').innerHTML, note.attachments);
    note.contentFormat = 'html';
    note.tags = parseNoteTags($('noteTags').value);
    renderNoteTags(note);
    renderNoteContext(note);
    renderNoteSearch();
    $('noteSaveStatus').textContent = 'Saving…';
    clearTimeout(noteAutosaveTimer);
    noteAutosaveTimer = setTimeout(() => {
      save();
      renderDashboardSuggestions();
      if (selectedNote.pageId === note.id || selectedNote.subpageId === note.id) {
        $('noteSaveStatus').textContent = 'Saved';
      }
    }, 500);
  }

  function restoreNoteSelection() {
    const editor = $('noteContent');
    editor.focus();
    const selection = window.getSelection();
    if (savedNoteSelection && editor.contains(savedNoteSelection.commonAncestorContainer)) {
      selection.removeAllRanges();
      selection.addRange(savedNoteSelection);
      return;
    }
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function insertNoteHtml(html) {
    restoreNoteSelection();
    document.execCommand('insertHTML', false, html);
    scheduleNoteAutosave(getSelectedNote().note);
  }

  function insertInternalNoteLink() {
    const linkedNote = findNoteById($('noteLinkTarget').value);
    const currentNote = getSelectedNote().note;
    if (!linkedNote || !currentNote) return;
    const anchor = document.createElement('a');
    anchor.dataset.noteId = linkedNote.id;
    anchor.textContent = linkedNote.title;
    const wrapper = document.createElement('div');
    wrapper.appendChild(anchor);
    insertNoteHtml(wrapper.innerHTML);
    $('noteLinkTarget').value = '';
  }

  function convertWikiLinks(note) {
    const editor = $('noteContent');
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) {
      if (!walker.currentNode.parentElement.closest('a, code, pre')) textNodes.push(walker.currentNode);
    }
    let changed = false;
    let unresolved = 0;
    textNodes.forEach(textNode => {
      const source = textNode.nodeValue;
      const pattern = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
      const matches = [...source.matchAll(pattern)];
      if (!matches.length) return;
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      let converted = false;
      matches.forEach(match => {
        const [markup, title, alias] = match;
        const start = match.index;
        const targets = getAllNoteRecords().filter(({ note: candidate }) =>
          candidate.title.toLocaleLowerCase() === title.trim().toLocaleLowerCase());
        if (targets.length !== 1) {
          unresolved++;
          return;
        }
        fragment.appendChild(document.createTextNode(source.slice(cursor, start)));
        const link = document.createElement('a');
        link.dataset.noteId = targets[0].note.id;
        link.textContent = alias?.trim() || title.trim();
        fragment.appendChild(link);
        cursor = start + markup.length;
        converted = true;
        changed = true;
      });
      if (!converted) return;
      fragment.appendChild(document.createTextNode(source.slice(cursor)));
      textNode.replaceWith(fragment);
    });
    if (changed) scheduleNoteAutosave(note);
    if (unresolved) {
      $('noteSaveStatus').textContent = `${unresolved} wiki link${unresolved === 1 ? '' : 's'} could not be matched to a unique note title.`;
    }
  }

  function convertWikiLinkAtCaret(note) {
    const editor = $('noteContent');
    const selection = window.getSelection();
    if (!selection?.rangeCount) return false;
    const range = selection.getRangeAt(0);
    const textNode = range.startContainer;
    if (!range.collapsed || textNode.nodeType !== Node.TEXT_NODE
      || !editor.contains(textNode) || textNode.parentElement.closest('a, code, pre')) return false;
    const prefix = textNode.nodeValue.slice(0, range.startOffset);
    const match = prefix.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    if (!match) return false;
    const title = match[1].trim();
    const targets = getAllNoteRecords().filter(({ note: candidate }) =>
      candidate.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    if (targets.length !== 1) return false;

    const start = range.startOffset - match[0].length;
    const fragment = document.createDocumentFragment();
    if (start) fragment.appendChild(document.createTextNode(textNode.nodeValue.slice(0, start)));
    const link = document.createElement('a');
    link.dataset.noteId = targets[0].note.id;
    link.textContent = match[2]?.trim() || title;
    fragment.appendChild(link);
    const suffix = textNode.nodeValue.slice(range.startOffset);
    if (suffix) fragment.appendChild(document.createTextNode(suffix));
    textNode.replaceWith(fragment);

    const caret = document.createRange();
    caret.setStartAfter(link);
    caret.collapse(true);
    selection.removeAllRanges();
    selection.addRange(caret);
    scheduleNoteAutosave(note);
    return true;
  }

  function noteAssetType(file) {
    const byExtension = {
      csv: 'text/csv',
      doc: 'application/msword',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      gif: 'image/gif',
      jpeg: 'image/jpeg',
      jpg: 'image/jpeg',
      pdf: 'application/pdf',
      png: 'image/png',
      txt: 'text/plain',
      webp: 'image/webp',
      xls: 'application/vnd.ms-excel',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    };
    const extension = file.name.split('.').pop().toLowerCase();
    return file.type || byExtension[extension] || 'application/octet-stream';
  }

  async function uploadNoteAssets(files, note) {
    if (!files.length) return;
    if (!supabaseClient || !currentUser) {
      $('noteSaveStatus').textContent = 'Sign in to upload attachments to your private storage.';
      return;
    }
    const allowedTypes = new Set([
      'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/csv',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]);
    const uploadButton = $('uploadNoteAssets');
    uploadButton.disabled = true;
    let uploaded = 0;
    const errors = [];
    for (const file of files) {
      const type = noteAssetType(file);
      if (file.size > NOTE_ASSET_MAX_SIZE) {
        errors.push(`${file.name}: exceeds the 10 MB limit`);
        continue;
      }
      if (!allowedTypes.has(type)) {
        errors.push(`${file.name}: unsupported file type`);
        continue;
      }
      const assetId = createId();
      const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 100) || 'attachment';
      const notePathSegment = note.id.replace(/[^A-Za-z0-9_-]/g, '_');
      const path = `${currentUser.id}/${notePathSegment}/${assetId}-${safeName}`;
      let uploadError = null;
      try {
        const { error } = await supabaseClient.storage.from(NOTE_ASSET_BUCKET).upload(path, file, {
          cacheControl: '3600',
          contentType: type,
          upsert: false
        });
        uploadError = error;
      } catch (error) {
        console.error(`Could not upload ${file.name}:`, error);
        errors.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      if (uploadError) {
        console.error(`Could not upload ${file.name}:`, uploadError);
        errors.push(`${file.name}: ${uploadError.message}`);
        continue;
      }
      const attachment = { id: assetId, path, name: file.name, type, size: file.size };
      if (findNoteById(note.id) !== note) {
        await removeStoredNoteAttachments([attachment]);
        errors.push(`${file.name}: the note was removed before the upload finished`);
        continue;
      }
      note.attachments.push(attachment);
      const content = document.createElement('div');
      content.innerHTML = getNoteContentHtml(note);
      if (type.startsWith('image/')) {
        const image = document.createElement('img');
        image.dataset.attachmentId = assetId;
        image.alt = file.name;
        content.appendChild(image);
      } else {
        const paragraph = document.createElement('p');
        const link = document.createElement('a');
        link.dataset.attachmentId = assetId;
        link.textContent = file.name;
        paragraph.appendChild(link);
        content.appendChild(paragraph);
      }
      note.content = sanitizeNoteContent(content.innerHTML, note.attachments);
      note.contentFormat = 'html';
      save();
      uploaded++;
    }
    uploadButton.disabled = false;
    if (selectedNote.pageId === note.id || selectedNote.subpageId === note.id) {
      renderNotebooks();
    } else {
      renderNoteSearch();
    }
    $('noteSaveStatus').textContent = errors.length
      ? `${uploaded} uploaded. ${errors.join('; ')}`
      : `${uploaded} ${uploaded === 1 ? 'file' : 'files'} uploaded.`;
  }

  $('noteContent').addEventListener('input', event => {
    const { note } = getSelectedNote();
    if (!note) return;
    const converted = event.data === ']' && convertWikiLinkAtCaret(note);
    if (!converted) scheduleNoteAutosave(note);
  });
  $('noteContent').addEventListener('change', () => {
    const { note } = getSelectedNote();
    if (note) scheduleNoteAutosave(note);
  });
  $('noteContent').addEventListener('blur', () => {
    const { note } = getSelectedNote();
    if (note) convertWikiLinks(note);
  });
  $('noteContent').addEventListener('click', event => {
    const link = event.target.closest('a[data-note-id]');
    if (!link) return;
    event.preventDefault();
    openNoteById(link.dataset.noteId);
  });
  $('noteContent').addEventListener('paste', event => {
    const { note } = getSelectedNote();
    if (!note) return;
    event.preventDefault();
    const pastedHtml = event.clipboardData.getData('text/html');
    const pastedText = event.clipboardData.getData('text/plain');
    if (pastedHtml) insertNoteHtml(sanitizeNoteContent(pastedHtml, note.attachments));
    else insertNoteHtml(escapeHtml(pastedText).replace(/\r?\n/g, '<br>'));
  });
  document.addEventListener('selectionchange', () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && $('noteContent').contains(selection.anchorNode)) {
      savedNoteSelection = selection.getRangeAt(0).cloneRange();
    }
  });
  document.querySelectorAll('[data-note-command]').forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      restoreNoteSelection();
      document.execCommand(button.dataset.noteCommand);
      scheduleNoteAutosave(getSelectedNote().note);
    });
  });
  $('noteBlockStyle').addEventListener('mousedown', () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && $('noteContent').contains(selection.anchorNode)) {
      savedNoteSelection = selection.getRangeAt(0).cloneRange();
    }
  });
  $('noteBlockStyle').addEventListener('change', () => {
    if (!$('noteBlockStyle').value) return;
    restoreNoteSelection();
    document.execCommand('formatBlock', false, $('noteBlockStyle').value);
    $('noteBlockStyle').value = '';
    scheduleNoteAutosave(getSelectedNote().note);
  });
  $('insertChecklist').addEventListener('mousedown', event => event.preventDefault());
  $('insertChecklist').addEventListener('click', () => {
    insertNoteHtml('<ul><li><input type="checkbox" data-checklist="true"> New checklist item</li></ul>');
  });
  $('insertNoteTable').addEventListener('mousedown', event => event.preventDefault());
  $('insertNoteTable').addEventListener('click', () => {
    insertNoteHtml('<table><tbody><tr><th>Heading</th><th>Heading</th></tr><tr><td>Cell</td><td>Cell</td></tr></tbody></table><p><br></p>');
  });
  $('noteLinkTarget').addEventListener('mousedown', () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && $('noteContent').contains(selection.anchorNode)) {
      savedNoteSelection = selection.getRangeAt(0).cloneRange();
    }
  });
  $('insertNoteLink').addEventListener('mousedown', event => event.preventDefault());
  $('insertNoteLink').addEventListener('click', insertInternalNoteLink);
  $('uploadNoteAssets').addEventListener('click', () => $('noteAssetInput').click());
  $('noteAssetInput').addEventListener('change', () => {
    const { note } = getSelectedNote();
    const files = [...$('noteAssetInput').files];
    $('noteAssetInput').value = '';
    if (note) void uploadNoteAssets(files, note);
  });
  $('noteSearch').addEventListener('input', renderNoteSearch);
  document.addEventListener('click', event => {
    if (!event.target.closest('.notebook-search') && !event.target.closest('.note-tag')) {
      $('noteSearchResults').hidden = true;
    }
  });
  $('noteTags').addEventListener('input', () => {
    const { note } = getSelectedNote();
    if (note) scheduleNoteAutosave(note);
  });
  $('createTaskFromSelection').addEventListener('mousedown', () => {
    const selection = window.getSelection();
    selectedTaskText = selection?.rangeCount && $('noteContent').contains(selection.anchorNode)
      ? selection.toString().trim()
      : '';
  });
  $('createTaskFromSelection').addEventListener('click', () => {
    const { note } = getSelectedNote();
    const selection = window.getSelection();
    const text = selectedTaskText || selection?.toString().trim();
    selectedTaskText = '';
    if (!note || !text) {
      $('noteSaveStatus').textContent = 'Select some note text first.';
      return;
    }
    state.tasks.push({
      id: createId(),
      text,
      date: '',
      time: '',
      notes: '',
      noteId: note.id,
      done: false,
      priority: 'Medium',
      category: 'Life',
      repeat: 'none',
      repeatInterval: 1,
      repeatUnit: 'days',
      stat: '',
      xpClaimed: false,
      statClaimed: false,
      completedAt: '',
      subtasks: []
    });
    save();
    renderTasks();
    renderCalendar();
    renderNoteContext(note);
    renderNotebooks();
    $('noteSaveStatus').textContent = 'Task created and linked to this note.';
  });
  $('noteTitle').addEventListener('change', () => {
    const { note } = getSelectedNote();
    if (!note) return;
    note.title = $('noteTitle').value.trim() || (selectedNote.subpageId ? 'Untitled subpage' : 'Untitled page');
    save();
    renderNotebooks();
    renderTasks();
  });

  function unlinkDeletedNoteTasks(noteIds) {
    const deletedIds = new Set(noteIds);
    state.tasks.forEach(task => {
      if (deletedIds.has(task.noteId)) task.noteId = '';
    });
    getAllNoteRecords().forEach(({ note }) => {
      if (note.contentFormat !== 'html') return;
      const content = document.createElement('div');
      content.innerHTML = getNoteContentHtml(note);
      content.querySelectorAll('a[data-note-id]').forEach(link => {
        if (!deletedIds.has(link.dataset.noteId)) return;
        link.replaceWith(...link.childNodes);
      });
      note.content = sanitizeNoteContent(content.innerHTML, note.attachments);
    });
  }

  async function removeNoteAttachment(note, attachment) {
    if (!await removeStoredNoteAttachments([attachment])) return;
    note.attachments = note.attachments.filter(item => item.id !== attachment.id);
    const content = document.createElement('div');
    content.innerHTML = getNoteContentHtml(note);
    content.querySelectorAll('[data-attachment-id]').forEach(reference => {
      if (reference.dataset.attachmentId === attachment.id) reference.remove();
    });
    note.content = sanitizeNoteContent(content.innerHTML, note.attachments);
    note.contentFormat = 'html';
    save();
    renderNotebooks();
  }

  function renderNotebooks() {
    renderDashboardSuggestions();
    const tree = $('notebookTree');
    tree.replaceChildren();
    if (!state.notebooks.some(notebook => notebook.id === selectedNote.notebookId)) {
      selectedNote = { notebookId: state.notebooks[0]?.id || '', pageId: '', subpageId: '' };
    }
    const selectedNotebook = state.notebooks.find(notebook => notebook.id === selectedNote.notebookId);
    if (!selectedNotebook?.pages.some(page => page.id === selectedNote.pageId)) {
      selectedNote.pageId = selectedNotebook?.pages[0]?.id || '';
      selectedNote.subpageId = '';
    }
    const selectedPage = selectedNotebook?.pages.find(page => page.id === selectedNote.pageId);
    if (!selectedPage?.subpages.some(page => page.id === selectedNote.subpageId)) {
      selectedNote.subpageId = '';
    }

    state.notebooks.forEach(notebook => {
      const group = document.createElement('section');
      group.className = 'notebook-group';
      const header = document.createElement('div');
      header.className = 'notebook-heading';
      const name = document.createElement('input');
      name.value = notebook.name;
      name.setAttribute('aria-label', 'Notebook name');
      name.addEventListener('change', () => {
        notebook.name = name.value.trim() || 'Untitled notebook';
        save();
        renderNotebooks();
      });
      const notebookNoteIds = new Set(notebook.pages.flatMap(page =>
        [page.id, ...page.subpages.map(subpage => subpage.id)]));
      const projectTasks = state.tasks.filter(task => notebookNoteIds.has(task.noteId));
      const nextDeadline = projectTasks.filter(task => !task.done && task.date >= today)
        .map(task => task.date).sort()[0];
      const projectSummary = document.createElement('span');
      projectSummary.className = 'note-project-progress';
      projectSummary.textContent = `${projectTasks.filter(task => task.done).length}/${projectTasks.length} linked tasks${nextDeadline ? ` · next ${nextDeadline}` : ''}`;
      const addPage = document.createElement('button');
      addPage.type = 'button';
      addPage.className = 'icon';
      addPage.textContent = '+';
      addPage.title = 'Add page';
      addPage.setAttribute('aria-label', `Add page to ${notebook.name}`);
      addPage.addEventListener('click', () => {
        const page = { ...createNoteRecord('Untitled page'), subpages: [] };
        notebook.pages.push(page);
        selectedNote = { notebookId: notebook.id, pageId: page.id, subpageId: '' };
        save();
        renderNotebooks();
      });
      const removeNotebook = document.createElement('button');
      removeNotebook.type = 'button';
      removeNotebook.className = 'icon';
      removeNotebook.textContent = '×';
      removeNotebook.title = 'Delete notebook';
      removeNotebook.setAttribute('aria-label', `Delete ${notebook.name}`);
      removeNotebook.addEventListener('click', () => requestInlineConfirmation(removeNotebook, async () => {
        const noteRecords = notebook.pages.flatMap(page => [page, ...page.subpages]);
        const attachments = noteRecords.flatMap(note => note.attachments);
        if (!await removeStoredNoteAttachments(attachments)) return;
        state.notebooks = state.notebooks.filter(entry => entry.id !== notebook.id);
        unlinkDeletedNoteTasks(noteRecords.map(note => note.id));
        if (selectedNote.notebookId === notebook.id) {
          selectedNote = { notebookId: '', pageId: '', subpageId: '' };
        }
        save();
        renderNotebooks();
        renderTasks();
      }));
      header.append(name, projectSummary, addPage, removeNotebook);
      group.appendChild(header);

      notebook.pages.forEach(page => {
        const row = document.createElement('div');
        row.className = 'note-tree-row';
        const selectPage = document.createElement('button');
        selectPage.type = 'button';
        selectPage.className = `note-tree-select${selectedNote.pageId === page.id && !selectedNote.subpageId ? ' active' : ''}`;
        selectPage.dataset.noteId = page.id;
        selectPage.textContent = page.title;
        selectPage.addEventListener('click', () => {
          selectedNote = { notebookId: notebook.id, pageId: page.id, subpageId: '' };
          renderNotebooks();
        });
        const addSubpage = document.createElement('button');
        addSubpage.type = 'button';
        addSubpage.className = 'icon';
        addSubpage.textContent = '+';
        addSubpage.title = 'Add subpage';
        addSubpage.setAttribute('aria-label', `Add subpage to ${page.title}`);
        addSubpage.addEventListener('click', () => {
          const subpage = createNoteRecord('Untitled subpage');
          page.subpages.push(subpage);
          selectedNote = { notebookId: notebook.id, pageId: page.id, subpageId: subpage.id };
          save();
          renderNotebooks();
        });
        const removePage = document.createElement('button');
        removePage.type = 'button';
        removePage.className = 'icon';
        removePage.textContent = '×';
        removePage.title = 'Delete page';
        removePage.setAttribute('aria-label', `Delete ${page.title}`);
        removePage.addEventListener('click', () => requestInlineConfirmation(removePage, async () => {
          const noteRecords = [page, ...page.subpages];
          const attachments = noteRecords.flatMap(note => note.attachments);
          if (!await removeStoredNoteAttachments(attachments)) return;
          notebook.pages = notebook.pages.filter(entry => entry.id !== page.id);
          unlinkDeletedNoteTasks(noteRecords.map(note => note.id));
          if (selectedNote.pageId === page.id) {
            selectedNote = { notebookId: notebook.id, pageId: '', subpageId: '' };
          }
          save();
          renderNotebooks();
          renderTasks();
        }));
        row.append(selectPage, addSubpage, removePage);
        group.appendChild(row);

        page.subpages.forEach(subpage => {
          const subpageRow = document.createElement('div');
          subpageRow.className = 'note-tree-row note-subpage-row';
          const selectSubpage = document.createElement('button');
          selectSubpage.type = 'button';
          selectSubpage.className = `note-tree-select${selectedNote.subpageId === subpage.id ? ' active' : ''}`;
          selectSubpage.dataset.noteId = subpage.id;
          selectSubpage.textContent = `↳ ${subpage.title}`;
          selectSubpage.addEventListener('click', () => {
            selectedNote = { notebookId: notebook.id, pageId: page.id, subpageId: subpage.id };
            renderNotebooks();
          });
          const removeSubpage = document.createElement('button');
          removeSubpage.type = 'button';
          removeSubpage.className = 'icon';
          removeSubpage.textContent = '×';
          removeSubpage.title = 'Delete subpage';
          removeSubpage.setAttribute('aria-label', `Delete ${subpage.title}`);
          removeSubpage.addEventListener('click', () => requestInlineConfirmation(removeSubpage, async () => {
            if (!await removeStoredNoteAttachments(subpage.attachments)) return;
            page.subpages = page.subpages.filter(entry => entry.id !== subpage.id);
            unlinkDeletedNoteTasks([subpage.id]);
            if (selectedNote.subpageId === subpage.id) selectedNote.subpageId = '';
            save();
            renderNotebooks();
            renderTasks();
          }));
          subpageRow.append(selectSubpage, removeSubpage);
          group.appendChild(subpageRow);
        });
      });
      tree.appendChild(group);
    });

    const { notebook, page, note } = getSelectedNote();
    updateTaskNoteOptions(taskNoteSelect, taskNoteSelect.value);
    const linkTarget = $('noteLinkTarget');
    const noteOptions = [new Option('Choose a note…', '')];
    getAllNoteRecords().filter(({ note: candidate }) => candidate.id !== note?.id)
      .forEach(({ note: candidate, notebookName }) => {
        noteOptions.push(new Option(`${notebookName} / ${candidate.title}`, candidate.id));
      });
    linkTarget.replaceChildren(...noteOptions);
    renderNoteSearch();
    const editor = $('noteEditor');
    editor.hidden = !note;
    $('noteEmpty').hidden = Boolean(note);
    if (!note) return;
    $('noteBreadcrumb').textContent = `${[notebook.name, page.title, selectedNote.subpageId ? note.title : ''].filter(Boolean).join(' / ')} · ${note.id.replace(/-/g, '').slice(0, 8)}`;
    $('noteTitle').value = note.title;
    $('noteTags').value = note.tags.join(', ');
    savedNoteSelection = null;
    $('noteContent').innerHTML = getNoteContentHtml(note);
    $('noteSaveStatus').textContent = 'Saved';
    renderNoteTags(note);
    renderNoteContext(note);
    void renderNoteAssets(note);
  }

  $('notebookForm').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('notebookInput').value.trim();
    if (!name) return;
    const notebook = { id: createId(), name, pages: [] };
    state.notebooks.push(notebook);
    $('notebookInput').value = '';
    selectedNote = { notebookId: notebook.id, pageId: '', subpageId: '' };
    save();
    renderNotebooks();
    renderTasks();
  });
  function resetInlineConfirmation(button) {
    const pending = inlineConfirmations.get(button);
    if (!pending) return;
    clearTimeout(pending.timer);
    inlineConfirmations.delete(button);
    button.textContent = pending.text;
    if (pending.ariaLabel === null) button.removeAttribute('aria-label');
    else button.setAttribute('aria-label', pending.ariaLabel);
    button.classList.remove('inline-confirm-pending');
    pending.cancel.remove();
  }

  function requestInlineConfirmation(button, action) {
    if (inlineConfirmations.has(button)) {
      resetInlineConfirmation(button);
      action();
      return;
    }
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'text-button inline-confirm-cancel';
    cancel.textContent = 'Cancel';
    cancel.setAttribute('aria-label', 'Cancel deletion');
    const pending = {
      text: button.textContent,
      ariaLabel: button.getAttribute('aria-label'),
      cancel,
      timer: 0
    };
    inlineConfirmations.set(button, pending);
    button.textContent = 'Confirm?';
    button.setAttribute('aria-label', 'Confirm deletion');
    button.classList.add('inline-confirm-pending');
    button.after(cancel);
    cancel.addEventListener('click', () => resetInlineConfirmation(button), { once: true });
    pending.timer = window.setTimeout(() => resetInlineConfirmation(button), 6000);
  }

  function setAuthMessage(message) {
    $('authMessage').textContent = message;
  }

  function updateProfileAvatar(user) {
    const email = String(user?.email || '').trim();
    const photoUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture;
    const userId = user?.id;
    const initialsText = email ? email[0].toUpperCase() : 'D';
    const paint = url => {
      const image = $('profileAvatarImage');
      const initials = $('profileInitials');
      initials.textContent = initialsText;
      image.hidden = true;
      initials.hidden = false;
      image.onerror = () => {
        image.hidden = true;
        initials.hidden = false;
      };
      if (url) {
        image.onload = () => {
          image.hidden = false;
          initials.hidden = true;
        };
        image.src = url;
      } else {
        image.removeAttribute('src');
      }
    };
    paint(photoUrl);

    const avatarPath = state.profile.avatarPath;
    const isOwnedAvatar = userId && supabaseClient && avatarPath.startsWith(`${userId}/profile/`);
    if (!isOwnedAvatar) return;

    supabaseClient.storage.from(NOTE_ASSET_BUCKET).createSignedUrl(avatarPath, 3600)
      .then(({ data, error }) => {
        if (currentUser?.id !== userId) return;
        if (error) throw error;
        if (!data?.signedUrl) throw new Error('Storage did not return a signed image URL.');
        paint(data.signedUrl);
      })
      .catch(error => {
        console.error('Could not load profile photo:', error);
        if (currentUser?.id === userId) {
          const message = error instanceof Error ? error.message : String(error);
          $('syncStatus').textContent = `Could not load profile photo: ${message}`;
        }
      });
  }

  function initializePwa() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js?v=30')
          .catch(error => console.warn('Could not register the app service worker:', error));
      });
    }
  }

  async function loadUserState(user) {
    if (!supabaseClient || !user) return false;
    const { data: row, error } = await supabaseClient
      .from('life_states')
      .select('data, updated_at')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    if (currentUser?.id !== user.id) return false;
    remoteUpdatedAt = row?.updated_at || null;
    syncConflict = null;

    if (row?.data) {
      state = normalizeState(row.data);
    } else {
      const hasImportedLegacyData = localStorage.getItem(LEGACY_MIGRATION) === 'true';
      state = normalizeState(hasImportedLegacyData ? defaultState() : legacyImportState);
    }

    let shouldSave = !row?.data;
    if (state.statsResetVersion < 1) {
      state.stats = { ...defaultState().stats };
      state.statsResetVersion = 1;
      shouldSave = true;
    }
    if (shouldSave) {
      const { data: currentRow, error: readError } = await supabaseClient.from('life_states')
        .select('data, updated_at')
        .eq('user_id', user.id)
        .maybeSingle();
      if (readError) throw readError;
      if (currentUser?.id !== user.id) return false;
      if (currentRow && isRemoteVersionNewer(currentRow.updated_at, remoteUpdatedAt)) {
        persistLocalState();
        applyStateToPage();
        showSyncConflict(currentRow, user.id);
        return true;
      }
      const updatedAt = new Date().toISOString();
      const { error: saveError } = await supabaseClient.from('life_states').upsert({
        user_id: user.id,
        data: JSON.parse(JSON.stringify(state)),
        updated_at: updatedAt
      });
      if (saveError) throw saveError;
      if (currentUser?.id !== user.id) return false;
      remoteUpdatedAt = updatedAt;
    }

    localStorage.setItem(LEGACY_MIGRATION, 'true');
    persistLocalState();
    applyStateToPage();
    $('syncStatus').textContent = 'All changes synced.';
    return true;
  }

  async function activateSession(session) {
    const user = session?.user;
    if (!user) {
      currentUser = null;
      loadedUserId = null;
      remoteUpdatedAt = null;
      syncConflict = null;
      clearTimeout(saveTimer);
      if (!navigator.onLine) {
        $('auth-panel').hidden = true;
        $('app-panel').hidden = false;
        $('showAuthButton').hidden = false;
        $('syncStatus').textContent = 'Offline mode · Your workspace is saved on this device.';
        updateProfileAvatar(null);
        return;
      }
      $('app-panel').hidden = true;
      $('auth-panel').hidden = false;
      $('authSignOutButton').hidden = true;
      $('showAuthButton').hidden = true;
      updateProfileAvatar(null);
      return;
    }
    if (loadedUserId === user.id) return;
    if (loadingUserId === user.id) return;

    if (currentUser?.id !== user.id) {
      remoteUpdatedAt = null;
      syncConflict = null;
    }
    currentUser = user;
    $('showAuthButton').hidden = true;
    updateProfileAvatar(user);
    loadingUserId = user.id;
    $('app-panel').hidden = true;
    $('auth-panel').hidden = false;
    $('authSignOutButton').hidden = false;
    setAuthMessage('Loading your saved workspace…');
    try {
      const loaded = await loadUserState(user);
      if (!loaded || currentUser?.id !== user.id) return;
      loadedUserId = user.id;
      $('auth-panel').hidden = true;
      $('app-panel').hidden = false;
      setAuthMessage('');
    } catch (error) {
      console.error('Could not load user data:', error);
      const details = error instanceof Error ? error.message : String(error);
      setAuthMessage(`Could not load your cloud data: ${details}`);
      $('auth-panel').hidden = true;
      $('app-panel').hidden = false;
      $('syncStatus').textContent = 'Cloud data is unavailable. Your local workspace remains open.';
      $('showAuthButton').hidden = false;
    } finally {
      if (loadingUserId === user.id) loadingUserId = null;
    }
  }

  async function signOut() {
    if (!supabaseClient) return;
    const { error } = await supabaseClient.auth.signOut();
    if (error) setAuthMessage(error.message);
  }

  $('authForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!supabaseClient) return;
    localStorage.setItem(REMEMBER_KEY, String($('rememberMe').checked));
    $('signInButton').disabled = true;
    setAuthMessage('Signing in…');
    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: $('email').value.trim(),
        password: $('password').value
      });
      if (error) {
        setAuthMessage(error.message);
        return;
      }
      if (!data.session) {
        setAuthMessage('Sign-in completed without an active session. Please try again.');
        return;
      }
      setAuthMessage('Signed in. Loading your workspace…');
      await activateSession(data.session);
    } catch (error) {
      console.error('Could not sign in:', error);
      setAuthMessage(`Could not sign in: ${error.message || error}`);
    } finally {
      $('signInButton').disabled = false;
    }
  });
  $('signUpButton').addEventListener('click', async () => {
    if (!supabaseClient) return;
    if (!$('authForm').reportValidity()) return;
    localStorage.setItem(REMEMBER_KEY, String($('rememberMe').checked));
    $('signUpButton').disabled = true;
    setAuthMessage('Creating your account…');
    try {
      const { data, error } = await supabaseClient.auth.signUp({
        email: $('email').value.trim(),
        password: $('password').value
      });
      if (error) {
        setAuthMessage(error.message);
        return;
      }
      if (data.session) {
        setAuthMessage('Account created. Loading your workspace…');
        await activateSession(data.session);
      } else {
        setAuthMessage('Account created. Check your email to confirm your address.');
      }
    } catch (error) {
      console.error('Could not create an account:', error);
      setAuthMessage(`Could not create an account: ${error.message || error}`);
    } finally {
      $('signUpButton').disabled = false;
    }
  });
  $('authSignOutButton').addEventListener('click', signOut);

  function applySavedAppearance() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || '{}') || {};
    } catch (error) {
      console.warn('Could not read appearance settings:', error);
    }
    const theme = ['paper', 'garden', 'night'].includes(saved.theme) ? saved.theme : 'paper';
    const font = ['friendly', 'classic', 'typewriter'].includes(saved.font) ? saved.font : 'friendly';
    const textSize = Math.min(20, Math.max(14, Number(saved.textSize) || 16));
    const sidebarWidth = Math.min(320, Math.max(180, Math.round((Number(saved.sidebarWidth) || 250) / 10) * 10));
    document.documentElement.dataset.theme = theme;
    setThemeColor(theme);
    document.documentElement.dataset.font = font;
    document.documentElement.style.setProperty('--text-size', `${textSize}px`);
    document.documentElement.style.setProperty('--sidebar-width', `${sidebarWidth}px`);
  }

  async function initializeAuthentication() {
    applySavedAppearance();
    initializePwa();
    initializePomodoro();
    initializeFinance();
    initializeJournalDirectory();
    $('todayLabel').textContent = new Date().toLocaleDateString(undefined, { dateStyle: 'medium' });
    $('rememberMe').checked = localStorage.getItem(REMEMBER_KEY) !== 'false';
    applyStateToPage();
    showPage('today');
    if (!supabaseClient) {
      $('signInButton').disabled = true;
      $('signUpButton').disabled = true;
      $('auth-panel').hidden = true;
      $('app-panel').hidden = false;
      $('syncStatus').textContent = 'Local mode · Supabase is unavailable. Your data is saved on this device.';
      return;
    }
    await initializeSupabaseAuthentication();
  }

  async function initializeSupabaseAuthentication() {
    if (!supabaseClient || supabaseAuthenticationStarted) return;
    supabaseAuthenticationStarted = true;
    $('showAuthButton').hidden = false;
    $('signInButton').disabled = false;
    $('signUpButton').disabled = false;
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      queueMicrotask(() => { void activateSession(session); });
    });
    try {
      const { data, error } = await supabaseClient.auth.getSession();
      if (error) throw error;
      await activateSession(data.session);
    } catch (error) {
      console.error('Could not check the current Supabase session:', error);
      $('auth-panel').hidden = true;
      $('app-panel').hidden = false;
      $('syncStatus').textContent = 'Cloud is unavailable. Your local workspace remains open.';
      $('showAuthButton').hidden = false;
    }
  }

  window.addEventListener('supabase-client-ready', () => {
    if (!supabaseClient) supabaseClient = makeConfiguredSupabaseClient();
    void initializeSupabaseAuthentication();
  });
  window.addEventListener('supabase-client-unavailable', () => {
    if (supabaseClient) return;
    $('signInButton').disabled = true;
    $('signUpButton').disabled = true;
    if (!$('app-panel').hidden) {
      $('syncStatus').textContent = 'Local mode · Supabase is unavailable. Your data is saved on this device.';
    }
  });
  $('showAuthButton').addEventListener('click', () => {
    if (!supabaseClient) return;
    $('app-panel').hidden = true;
    $('auth-panel').hidden = false;
    setAuthMessage('');
  });

  void initializeAuthentication();