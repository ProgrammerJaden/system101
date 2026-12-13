/**
 * Dashboard view module for System 101.
 * Extracts dashboard-related functionality from the monolithic script.js.
 *
 * Exported functions - each can be called with the global state from script.js.
 * These reference: state (application state), today (today's date string),
 * $ (element query function) which are expected to be in scope.
 */

import { iso, addDays } from './shared-utils.js';

let dashboardContext;

export function configureDashboardView(context) {
  dashboardContext = context;
}

/**
 * Renders the dashboard suggestion card with suggestions from getDashboardSuggestions.
 * Renders suggestion cards into the dashboardSuggestionList element.
 * Disables the dismiss button if there are no suggestions.
 */
export function renderDashboardSuggestions() {
  const { $, getState } = dashboardContext;
  const list = $('dashboardSuggestionList');
  if (!list) return;
  const suggestions = getDashboardSuggestions(getState(), new Date(), 3);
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

/**
 * Renders the Today page dashboard section including:
 * - today-welcome greeting
 * - today metrics (task count, overdue count, event count)
 * - quick tasks
 * - overdue tasks
 * - events
 * - upcoming items
 * - progress
 * This is the full Today page dashboard rendering.
 */
export function renderTodayDashboard() {
  const { $, getState, getToday, toggleTask } = dashboardContext;
  const state = getState();
  const today = getToday();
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

/**
 * Generates dashboard suggestions based on the current state.
 * @param {Object} sourceState - The application state
 * @param {Date} [now=new Date()] - The current date/time
 * @param {number} [limit=3] - Maximum number of suggestions to return
 * @returns {Array} Array of suggestion objects sorted by priority
 */
export function getDashboardSuggestions(sourceState, now = new Date(), limit = 3) {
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

/**
 * Runs an action based on a dashboard suggestion.
 * @param {Object} suggestion - The suggestion object with actionType and targetId
 */
export function runDashboardSuggestion(suggestion) {
  const { getState, getToday, save, renderHabits, toggleTask, openNoteById, showPage } = dashboardContext;
  const state = getState();
  const today = getToday();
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

/**
 * Dismisses dashboard suggestions by their IDs.
 * @param {Array} ids - Array of suggestion IDs to dismiss
 */
export function dismissDashboardSuggestions(ids) {
  const { getState, getToday, save } = dashboardContext;
  const state = getState();
  const today = getToday();
  const dismissed = new Set(state.dismissedSuggestions[today] || []);
  ids.forEach(id => dismissed.add(id));
  state.dismissedSuggestions[today] = [...dismissed];
  save();
  renderDashboardSuggestions();
}