export function getVisibleTasks(tasks, taskFilter, today) {
  return tasks.map((task, index) => ({ task, index })).filter(({ task }) => {
    if (taskFilter === 'today') return !task.done && task.date === today;
    if (taskFilter === 'upcoming') return !task.done && task.date > today;
    if (taskFilter === 'completed') return task.done;
    return true;
  });
}
