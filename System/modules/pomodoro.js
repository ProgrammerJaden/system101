export function getPomodoroDuration(mode, settings) {
  const minutes = mode === 'focus' ? settings.focusMinutes : settings.breakMinutes;
  return minutes * 60;
}

export function formatPomodoroTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}
