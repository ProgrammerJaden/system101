export function getProgressMetrics(xp, tasks) {
  const level = Math.floor(xp / 60) + 1;
  return {
    level,
    rank: level >= 10 ? 'A' : level >= 7 ? 'B' : level >= 4 ? 'C' : 'D',
    xpInLevel: xp % 60,
    xpPercent: xp % 60 / 60 * 100,
    completed: tasks.filter(task => task.done).length,
    total: tasks.length
  };
}

export function renderStats(state, names, getElement) {
  getElement('stats').innerHTML = names.map(name => `<div class="stat-row"><span>${name}</span><div class="bar"><i id="bar-${name}"></i></div><strong>${state.stats[name] || 0}</strong></div>`).join('');
  names.forEach(name => {
    getElement(`bar-${name}`).style.width = `${Math.min((state.stats[name] || 0) * 10, 100)}%`;
  });
}
