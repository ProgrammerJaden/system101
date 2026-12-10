const STORAGE = 'life-system-v2';
  const LEGACY_MIGRATION = 'life-system-cloud-migrated-v1';
  const REMEMBER_KEY = 'life-system-remember-me';
  const APPEARANCE_KEY = 'daylight-club-appearance';
  const NOTE_ASSET_BUCKET = 'notebook-attachments';
  const NOTE_ASSET_MAX_SIZE = 10 * 1024 * 1024;
  const names = ['Physical', 'Mental', 'Social', 'Financial', 'Spiritual'];
  const swotSections = ['strengths', 'weaknesses', 'opportunities', 'threats'];
  const $ = id => document.getElementById(id);

  function defaultState() {
    return {
      profile: { name: 'Jaden', level: '1', title: 'Dr', rank: 'D', motto: 'I do my best no matter what.' },
      tasks: [],
      habits: [],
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

  function normalizeInventory(value) {
    const entries = Array.isArray(value) ? value : String(value || '').split(/[\n,]+/);
    return entries.map(entry => typeof entry === 'string'
      ? { name: entry.trim(), category: 'Other' }
      : { name: String(entry?.name || '').trim(), category: String(entry?.category || 'Other') })
      .filter(entry => entry.name);
  }

  function normalizeSkills(value) {
    const entries = Array.isArray(value) ? value : String(value || '').split(/[\n,]+/);
    return entries.map(skill => String(skill).trim()).filter(Boolean);
  }

  function createId() {
    return globalThis.crypto?.randomUUID?.()
      || `note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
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

  function normalizeShoppingList(value) {
    if (!Array.isArray(value)) return [];
    return value.map(item => ({
      id: String(item?.id || createId()),
      name: String(item?.name || '').trim(),
      done: Boolean(item?.done)
    })).filter(item => item.name);
  }

  function normalizeHabits(value) {
    if (!Array.isArray(value)) return [];
    return value.map(habit => ({
      id: String(habit?.id || createId()),
      name: String(habit?.name || '').trim(),
      weeklyTarget: Number.isInteger(Number(habit?.weeklyTarget))
        && Number(habit.weeklyTarget) >= 1 && Number(habit.weeklyTarget) <= 7
        ? Number(habit.weeklyTarget) : 3,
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
      profile: { ...defaults.profile, ...(saved.profile || {}) },
      stats: { ...defaults.stats, ...(saved.stats || {}) },
      statsResetVersion: Number(saved.statsResetVersion) || 0,
      tasks: Array.isArray(saved.tasks) ? saved.tasks.map(task => ({
        ...task,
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
  let taskFilter = 'all';
  let editingTask = null;
  let selectedNote = { notebookId: '', pageId: '', subpageId: '' };
  let noteAutosaveTimer = null;
  let savedNoteSelection = null;
  let selectedTaskText = '';
  const noteAssetUrlCache = new Map();
  let selectedDate = '';
  let pomodoroMode = 'focus';
  let pomodoroRemainingSeconds = 25 * 60;
  let pomodoroDeadline = 0;
  let pomodoroInterval = null;
  let pomodoroRunning = false;
  let pomodoroAudioContext = null;
  let pomodoroSoundInterval = null;
  let viewDate = new Date();
  const iso = date => {
    const value = new Date(date);
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
  };
  const today = iso(new Date());
  selectedDate = today;

  const config = window.LIFE_SYSTEM_SUPABASE_CONFIG || {};
  const authStorage = {
    async getItem(key) {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    },
    async setItem(key, value) {
      const target = localStorage.getItem(REMEMBER_KEY) === 'false' ? sessionStorage : localStorage;
      const other = target === localStorage ? sessionStorage : localStorage;
      target.setItem(key, value);
      other.removeItem(key);
    },
    async removeItem(key) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
  };
  localStorage.setItem(REMEMBER_KEY, localStorage.getItem(REMEMBER_KEY) ?? 'true');
  const supabaseClient = window.supabase?.createClient && config.url && config.anonKey
    ? window.supabase.createClient(config.url, config.anonKey, { auth: { storage: authStorage } })
    : null;

  function collectStateFromPage() {
    state.profile = Object.fromEntries(
      [...document.querySelectorAll('[data-save]')]
        .filter(element => ['name', 'level', 'title', 'rank', 'motto'].includes(element.dataset.save))
        .map(element => [element.dataset.save, element.value])
    );
    state.swot = Object.fromEntries(swotSections.map(section => [
      section,
      [...$(`${section}-list`).querySelectorAll('li')]
        .map(item => item.textContent.trim())
        .filter(Boolean)
    ]));
    return state;
  }

  function persistLocalState() {
    localStorage.setItem(STORAGE, JSON.stringify(state));
  }

  function save() {
    collectStateFromPage();
    persistLocalState();
    scheduleCloudSave();
  }

  function scheduleCloudSave() {
    if (!currentUser || !supabaseClient) return;
    clearTimeout(saveTimer);
    $('syncStatus').textContent = 'Saving changes…';
    saveTimer = setTimeout(() => { void saveUserState(); }, 700);
  }

  async function saveUserState() {
    if (!currentUser || !supabaseClient) return;
    const userId = currentUser.id;
    const snapshot = JSON.parse(JSON.stringify(collectStateFromPage()));
    persistLocalState();
    const { error } = await supabaseClient.from('life_states').upsert({
      user_id: userId,
      data: snapshot,
      updated_at: new Date().toISOString()
    });
    if (currentUser?.id !== userId) return;
    $('syncStatus').textContent = error
      ? 'Cloud save failed. Your latest changes remain in this browser.'
      : 'All changes synced.';
    if (error) console.error('Could not save data to Supabase:', error);
  }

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
    renderTasks();
    renderCalendar();
    renderDiary();
    renderInventory();
    renderShoppingList();
    renderHabits();
    renderSkills();
    renderNotebooks();
    $('pomodoroFocusMinutes').value = state.pomodoro.focusMinutes;
    $('pomodoroBreakMinutes').value = state.pomodoro.breakMinutes;
    resetPomodoro('Ready when you are.');
    updateProgress();
  }

  function pomodoroDuration() {
    const minutes = pomodoroMode === 'focus'
      ? state.pomodoro.focusMinutes
      : state.pomodoro.breakMinutes;
    return minutes * 60;
  }

  function paintPomodoro() {
    const minutes = Math.floor(pomodoroRemainingSeconds / 60);
    const seconds = pomodoroRemainingSeconds % 60;
    $('pomodoroTime').textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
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
      save();
      if (element.dataset.save === 'name') renderTodayDashboard();
    });
  });
  swotSections.forEach(section => $(`${section}-list`).addEventListener('input', save));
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
        document.querySelectorAll('.main-nav [data-page]').forEach(button => {
          button.classList.toggle('active', button.dataset.page === pageId);
        });
      }
    }, { rootMargin: '-15% 0px -65% 0px' });
    document.querySelectorAll('.page').forEach(page => sectionObserver.observe(page));
  }

  function updateProgress() {
    const level = Math.floor(state.xp / 60) + 1;
    const rank = level >= 10 ? 'A' : level >= 7 ? 'B' : level >= 4 ? 'C' : 'D';
    state.profile.level = String(level);
    state.profile.rank = rank;
    $('level').value = state.profile.level;
    $('rank').value = state.profile.rank;
    $('levelLabel').textContent = `Level ${level} · Rank ${rank}`;
    $('xpLabel').textContent = `${state.xp % 60} / 60 XP`;
    $('xpBar').style.width = `${state.xp % 60 / 60 * 100}%`;
    const completed = state.tasks.filter(task => task.done).length;
    $('taskSummary').textContent = `${completed}/${state.tasks.length}`;
    $('taskBar').style.width = state.tasks.length ? `${completed / state.tasks.length * 100}%` : '0%';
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
    save();
    renderTasks();
    renderStats();
    renderCalendar();
    updateProgress();
  }

  function visibleTasks() {
    return state.tasks.map((task, index) => ({ task, index })).filter(({ task }) => {
      if (taskFilter === 'today') return !task.done && task.date === today;
      if (taskFilter === 'upcoming') return !task.done && task.date > today;
      if (taskFilter === 'completed') return task.done;
      return true;
    });
  }

  function renderTodayDashboard() {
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
      item.innerHTML = `<div class="task-main"><input class="task-check" type="checkbox" ${task.done ? 'checked' : ''} aria-label="Complete ${escapeHtml(task.text)}"><div class="task-content"><div class="task-title ${task.done ? 'completed' : ''}">${escapeHtml(task.text)}${task.date ? `<small class="task-date ${overdue ? 'overdue' : ''}">${overdue ? 'Overdue · ' : ''}${escapeHtml(task.date)}${task.time ? ` · ${escapeHtml(task.time)}` : ''}</small>` : task.time ? `<small class="task-date">${escapeHtml(task.time)}</small>` : ''}</div><div class="task-badges"><span class="badge priority-${task.priority.toLowerCase()}">${escapeHtml(task.priority)}</span>${task.category ? `<span class="badge category-tag">${escapeHtml(task.category)}</span>` : ''}${repeatLabel ? `<span class="badge">${escapeHtml(repeatLabel)}</span>` : ''}${task.stat ? `<span class="badge stat-badge">+1 ${escapeHtml(task.stat)}</span>` : ''}</div>${task.notes ? `<p class="task-notes">${escapeHtml(task.notes)}</p>` : ''}<div class="subtask-list">${task.subtasks.map((subtask, subIndex) => `<label class="subtask"><input type="checkbox" data-subtask="${subIndex}" ${subtask.done ? 'checked' : ''}><span class="${subtask.done ? 'completed' : ''}">${escapeHtml(subtask.text)}</span></label>`).join('')}<form class="subtask-form"><input name="subtask" placeholder="Add checklist item" aria-label="Add checklist item"><button type="submit" aria-label="Add checklist item">+</button></form></div></div></div><div class="task-actions"><button class="icon task-edit" type="button" aria-label="Edit ${escapeHtml(task.text)}" title="Edit task">✎</button><button class="icon task-delete" type="button" aria-label="Delete ${escapeHtml(task.text)}">×</button></div>`;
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
    $('stats').innerHTML = names.map(name => `<div class="stat-row"><span>${name}</span><div class="bar"><i id="bar-${name}"></i></div><strong>${state.stats[name] || 0}</strong></div>`).join('');
    names.forEach(name => {
      $(`bar-${name}`).style.width = `${Math.min((state.stats[name] || 0) * 10, 100)}%`;
    });
  }

  function renderCalendar() {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    $('monthLabel').textContent = viewDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const grid = $('calendarGrid');
    grid.innerHTML = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      .map(day => `<div class="day-name">${day}</div>`).join('');
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    for (let index = 0; index < 42; index++) {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      const key = iso(date);
      const events = state.events[key] || [];
      const taskCount = state.tasks.filter(task => task.date === key).length;
      const hasDiary = Boolean(state.diary[key]?.feeling || state.diary[key]?.entry);
      const count = events.length + taskCount + Number(hasDiary);
      const day = document.createElement('div');
      day.className = `day ${date.getMonth() !== month ? 'other ' : ''}${key === today ? 'today ' : ''}${key === selectedDate ? 'selected' : ''}`;
      day.innerHTML = `<button aria-label="${date.toLocaleDateString(undefined, { dateStyle: 'full' })}${count ? `, ${count} items` : ''}${hasDiary ? ', diary logged' : ''}"><span class="day-number">${date.getDate()}</span>${count ? `<span class="day-indicator">${events.length ? `<i class="event-indicator">${events.length}</i>` : ''}${taskCount ? `<i class="task-indicator">${taskCount}</i>` : ''}${hasDiary ? '<i class="diary-indicator" aria-label="Diary logged">✓</i>' : ''}</span>` : ''}</button>`;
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
    $('diaryCalendarStatus').textContent = diaryEntry?.feeling || diaryEntry?.entry
      ? `Diary: Logged${diaryEntry.feeling ? ` · Feeling ${diaryEntry.feeling.toLowerCase()}` : ''}`
      : 'Diary: Not logged yet';
    $('eventList').replaceChildren();
    if (diaryEntry?.feeling || diaryEntry?.entry) {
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
      item.innerHTML = `<span>${escapeHtml(event)} <span class="badge event-badge">Event</span></span><button class="icon" aria-label="Delete event">×</button>`;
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
      item.innerHTML = `<div><strong>${escapeHtml(entry.name)}</strong><span class="badge category-${entry.category.toLowerCase()}">${escapeHtml(entry.category)}</span></div><button class="icon" aria-label="Remove ${escapeHtml(entry.name)}">×</button>`;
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
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
    const weekDates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      return date;
    });
    const weekKeys = weekDates.map(iso);
    const dailyTotals = weekKeys.map(date =>
      state.habits.filter(habit => habit.checkins.includes(date)).length);
    const maxDailyTotal = Math.max(...dailyTotals, 1);
    const weeklyCheckins = dailyTotals.reduce((total, count) => total + count, 0);
    const goalsMet = state.habits.filter(habit =>
      habit.checkins.filter(date => weekKeys.includes(date)).length >= habit.weeklyTarget).length;

    $('habitWeekLabel').textContent = `${weekDates[0].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${weekDates[6].toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    $('habitWeekSummary').textContent = `${weeklyCheckins} ${weeklyCheckins === 1 ? 'check-in' : 'check-ins'} · ${goalsMet} of ${state.habits.length} ${state.habits.length === 1 ? 'goal' : 'goals'} reached`;
    $('habitWeekChart').setAttribute('aria-label', `This week: ${weeklyCheckins} check-ins across ${state.habits.length} habits`);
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

    const list = $('habitList');
    if (!state.habits.length) {
      const empty = document.createElement('li');
      empty.className = 'habit-empty muted';
      empty.textContent = 'Add a habit to start your flexible weekly routine.';
      list.replaceChildren(empty);
      return;
    }

    list.replaceChildren(...state.habits.map((habit, index) => {
      const weekCount = habit.checkins.filter(date => weekKeys.includes(date)).length;
      const item = document.createElement('li');
      item.className = 'habit-item';

      const heading = document.createElement('div');
      heading.className = 'habit-heading';
      const name = document.createElement('strong');
      name.className = 'habit-name';
      name.textContent = habit.name;
      const goal = document.createElement('label');
      goal.className = 'habit-goal';
      goal.textContent = 'Weekly goal';
      const target = document.createElement('select');
      target.setAttribute('aria-label', `Weekly goal for ${habit.name}`);
      for (let count = 1; count <= 7; count++) {
        const option = document.createElement('option');
        option.value = String(count);
        option.textContent = `${count} ${count === 1 ? 'time' : 'times'}`;
        option.selected = count === habit.weeklyTarget;
        target.appendChild(option);
      }
      target.addEventListener('change', () => {
        habit.weeklyTarget = Number(target.value);
        save();
        renderHabits();
      });
      goal.appendChild(target);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon habit-delete';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Delete ${habit.name}`);
      remove.addEventListener('click', () => {
        if (!window.confirm(`Delete "${habit.name}" and its check-in history?`)) return;
        state.habits.splice(index, 1);
        save();
        renderHabits();
      });
      heading.append(name, goal, remove);

      const count = document.createElement('p');
      count.className = 'habit-progress-label muted';
      count.textContent = weekCount >= habit.weeklyTarget
        ? `${weekCount} check-ins · Weekly goal reached`
        : `${weekCount} of ${habit.weeklyTarget} this week · ${habit.weeklyTarget - weekCount} to go, at your pace`;
      const progress = document.createElement('div');
      progress.className = 'bar habit-progress';
      progress.setAttribute('role', 'progressbar');
      progress.setAttribute('aria-label', `${habit.name} weekly goal progress`);
      progress.setAttribute('aria-valuemin', '0');
      progress.setAttribute('aria-valuemax', String(habit.weeklyTarget));
      progress.setAttribute('aria-valuenow', String(Math.min(weekCount, habit.weeklyTarget)));
      const fill = document.createElement('i');
      fill.style.width = `${Math.min(weekCount / habit.weeklyTarget * 100, 100)}%`;
      progress.appendChild(fill);

      const days = document.createElement('div');
      days.className = 'habit-week-days';
      weekDates.forEach((date, dayIndex) => {
        const dateKey = weekKeys[dayIndex];
        const complete = habit.checkins.includes(dateKey);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `habit-day-toggle${complete ? ' is-complete' : ''}${dateKey === today ? ' is-today' : ''}`;
        button.disabled = dateKey > today;
        button.setAttribute('aria-pressed', String(complete));
        button.setAttribute('aria-label', `${complete ? 'Remove' : 'Log'} ${habit.name} for ${date.toLocaleDateString(undefined, { dateStyle: 'full' })}`);
        const dayLabel = document.createElement('span');
        dayLabel.textContent = date.toLocaleDateString(undefined, { weekday: 'short' });
        const mark = document.createElement('strong');
        mark.textContent = complete ? '✓' : date.getDate().toString();
        button.append(dayLabel, mark);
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

      item.append(heading, count, progress, days);
      return item;
    }));
  }

  $('habitForm').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('habitName').value.trim();
    if (!name) return;
    state.habits.push({
      id: createId(),
      name,
      weeklyTarget: Number($('habitWeeklyTarget').value),
      checkins: []
    });
    $('habitName').value = '';
    save();
    renderHabits();
    $('habitName').focus();
  });

  function renderSkills() {
    const list = $('skillList');
    list.replaceChildren(...state.skills.map((skill, index) => {
      const item = document.createElement('li');
      item.innerHTML = `<span>${escapeHtml(skill)}</span><button class="icon" aria-label="Remove ${escapeHtml(skill)}">×</button>`;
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

  function sanitizeNoteContent(value, attachments = []) {
    const allowedTags = new Set([
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'ul', 'ol', 'li',
      'h2', 'h3', 'blockquote', 'pre', 'code', 'table', 'thead', 'tbody', 'tr',
      'th', 'td', 'div', 'span', 'a', 'img', 'input'
    ]);
    const blockedTags = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form']);
    const noteAttachmentIds = new Set(attachments.map(attachment => attachment.id));
    const parsed = document.createElement('template');
    parsed.innerHTML = String(value || '');
    const output = document.createElement('div');
    const appendSafe = (source, target) => {
      [...source.childNodes].forEach(node => {
        if (node.nodeType === Node.TEXT_NODE) {
          target.appendChild(document.createTextNode(node.nodeValue || ''));
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const tag = node.tagName.toLowerCase();
        if (blockedTags.has(tag)) return;
        if (!allowedTags.has(tag)) {
          appendSafe(node, target);
          return;
        }
        if (tag === 'input' && node.getAttribute('type') !== 'checkbox') return;
        const clean = document.createElement(tag);
        if (tag === 'a') {
          const noteId = node.getAttribute('data-note-id');
          const attachmentId = node.getAttribute('data-attachment-id');
          const href = node.getAttribute('href') || '';
          if (noteId && findNoteById(noteId)) clean.dataset.noteId = noteId;
          else if (attachmentId && noteAttachmentIds.has(attachmentId)) clean.dataset.attachmentId = attachmentId;
          else if (href) {
            try {
              const protocol = new URL(href, location.href).protocol;
              if (['http:', 'https:', 'mailto:'].includes(protocol)) {
                clean.href = href;
                clean.target = '_blank';
                clean.rel = 'noopener noreferrer';
              }
            } catch (error) {
              console.warn('Skipped an invalid note link:', error);
            }
          }
        }
        if (tag === 'img') {
          const attachmentId = node.getAttribute('data-attachment-id');
          if (!attachmentId || !noteAttachmentIds.has(attachmentId)) return;
          clean.dataset.attachmentId = attachmentId;
          clean.alt = node.getAttribute('alt') || '';
        }
        if (tag === 'input') {
          clean.type = 'checkbox';
          clean.dataset.checklist = 'true';
          if (node.checked || node.hasAttribute('checked')) clean.setAttribute('checked', '');
        }
        appendSafe(node, clean);
        target.appendChild(clean);
      });
    };
    appendSafe(parsed.content, output);
    return output.innerHTML;
  }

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
      remove.addEventListener('click', () => {
        if (window.confirm(`Remove "${attachment.name}" from this note?`)) {
          void removeNoteAttachment(note, attachment);
        }
      });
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

  $('noteContent').addEventListener('input', () => {
    const { note } = getSelectedNote();
    if (note) scheduleNoteAutosave(note);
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
      removeNotebook.addEventListener('click', async () => {
        if (!window.confirm(`Delete "${notebook.name}" and all of its pages?`)) return;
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
      });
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
        removePage.addEventListener('click', async () => {
          if (!window.confirm(`Delete "${page.title}" and its subpages?`)) return;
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
        });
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
          removeSubpage.addEventListener('click', async () => {
            if (!window.confirm(`Delete "${subpage.title}"?`)) return;
            if (!await removeStoredNoteAttachments(subpage.attachments)) return;
            page.subpages = page.subpages.filter(entry => entry.id !== subpage.id);
            unlinkDeletedNoteTasks([subpage.id]);
            if (selectedNote.subpageId === subpage.id) selectedNote.subpageId = '';
            save();
            renderNotebooks();
            renderTasks();
          });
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
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    })[character]);
  }

  function setAuthMessage(message) {
    $('authMessage').textContent = message;
  }

  function updateProfileAvatar(user) {
    const image = $('profileAvatarImage');
    const initials = $('profileInitials');
    const email = String(user?.email || '').trim();
    const photoUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture;
    initials.textContent = email ? email[0].toUpperCase() : 'D';
    image.hidden = true;
    initials.hidden = false;
    image.onerror = () => {
      image.hidden = true;
      initials.hidden = false;
    };
    if (photoUrl) {
      image.onload = () => {
        image.hidden = false;
        initials.hidden = true;
      };
      image.src = photoUrl;
    } else {
      image.removeAttribute('src');
    }
  }

  function initializeAppearance() {
    const theme = $('themeSelect');
    const font = $('fontSelect');
    const textSize = $('textSize');
    const textSizeValue = $('textSizeValue');
    const settingsMenu = $('settingsMenu');
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || '{}') || {};
    } catch (error) {
      console.warn('Could not read appearance settings:', error);
    }

    theme.value = ['paper', 'garden', 'night'].includes(saved.theme) ? saved.theme : 'paper';
    font.value = ['friendly', 'classic', 'typewriter'].includes(saved.font) ? saved.font : 'friendly';
    textSize.value = String(Math.min(20, Math.max(14, Number(saved.textSize) || 16)));

    const applyAppearance = () => {
      document.documentElement.dataset.theme = theme.value;
      document.documentElement.dataset.font = font.value;
      document.documentElement.style.setProperty('--text-size', `${textSize.value}px`);
      textSizeValue.value = `${textSize.value} px`;
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify({
        theme: theme.value,
        font: font.value,
        textSize: Number(textSize.value)
      }));
    };

    theme.addEventListener('change', applyAppearance);
    font.addEventListener('change', applyAppearance);
    textSize.addEventListener('input', applyAppearance);
    document.addEventListener('click', event => {
      if (!settingsMenu.contains(event.target)) settingsMenu.open = false;
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') settingsMenu.open = false;
    });
    applyAppearance();
  }

  function initializePwa() {
    const installButton = $('installAppButton');
    let installPrompt = null;

    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      installPrompt = event;
      installButton.hidden = false;
    });
    installButton.addEventListener('click', async () => {
      if (!installPrompt) return;
      await installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      installButton.hidden = true;
    });
    window.addEventListener('appinstalled', () => {
      installPrompt = null;
      installButton.hidden = true;
    });

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js?v=16')
          .catch(error => console.warn('Could not register the app service worker:', error));
      });
    }
  }

  async function loadUserState(user) {
    const { data: row, error } = await supabaseClient
      .from('life_states')
      .select('data')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    if (currentUser?.id !== user.id) return false;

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
      const { error: saveError } = await supabaseClient.from('life_states').upsert({
        user_id: user.id,
        data: JSON.parse(JSON.stringify(state)),
        updated_at: new Date().toISOString()
      });
      if (saveError) throw saveError;
      if (currentUser?.id !== user.id) return false;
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
      clearTimeout(saveTimer);
      $('app-panel').hidden = true;
      $('auth-panel').hidden = false;
      $('authSignOutButton').hidden = true;
      updateProfileAvatar(null);
      return;
    }
    if (loadedUserId === user.id) return;
    if (loadingUserId === user.id) return;

    currentUser = user;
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
    const { error } = await supabaseClient.auth.signInWithPassword({
      email: $('email').value.trim(),
      password: $('password').value
    });
    $('signInButton').disabled = false;
    setAuthMessage(error ? error.message : 'Signed in. Loading your workspace…');
  });
  $('signUpButton').addEventListener('click', async () => {
    if (!supabaseClient) return;
    if (!$('authForm').reportValidity()) return;
    localStorage.setItem(REMEMBER_KEY, String($('rememberMe').checked));
    $('signUpButton').disabled = true;
    setAuthMessage('Creating your account…');
    const { data, error } = await supabaseClient.auth.signUp({
      email: $('email').value.trim(),
      password: $('password').value
    });
    $('signUpButton').disabled = false;
    setAuthMessage(error
      ? error.message
      : data.session ? 'Account created. Loading your workspace…' : 'Account created. Check your email to confirm your address.');
  });
  $('signOutButton').addEventListener('click', signOut);
  $('authSignOutButton').addEventListener('click', signOut);

  async function initializeAuthentication() {
    initializeAppearance();
    initializePwa();
    initializePomodoro();
    $('todayLabel').textContent = new Date().toLocaleDateString(undefined, { dateStyle: 'medium' });
    $('rememberMe').checked = localStorage.getItem(REMEMBER_KEY) !== 'false';
    applyStateToPage();
    showPage('today');
    if (!supabaseClient) {
      $('signInButton').disabled = true;
      $('signUpButton').disabled = true;
      setAuthMessage('Add your Supabase project URL and publishable key to supabase-config.js to enable sign-in.');
      return;
    }
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      queueMicrotask(() => { void activateSession(session); });
    });
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) {
      setAuthMessage(error.message);
      return;
    }
    await activateSession(data.session);
  }

  void initializeAuthentication();