/**
 * Unified Toast Notification System for System 101.
 * Provides consistent, non-intrusive toast alerts for network issues,
 * storage limits, invalid inputs, and other user-facing messages.
 *
 * Usage:
 *   import { toast, success, error, warning } from './toast.js';
 *   toast('Message');                     // Info toast
 *   success('Message');                   // Green success toast
 *   error('Message');                     // Red error toast
 *   warning('Message');                   // Yellow/orange warning toast
 *
 * Toasts automatically appear in the top-right corner and fade out after 5 seconds.
 * They can be dismissed manually via a close button.
 */

export const toastContainerStyle = `
  position: fixed;
  top: 1.5rem;
  right: 1.5rem;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
`;

const defaultStyles = {
  info: {
    background: 'var(--panel)',
    color: 'var(--text)',
    border: '1px solid var(--line)',
  },
  success: {
    background: 'var(--accent-soft)',
    color: 'var(--accent)',
    border: '1px solid var(--accent)',
  },
  error: {
    background: 'var(--panel-2)',
    color: 'var(--danger)',
    border: '1px solid var(--danger)',
  },
  warning: {
    background: '#fffaf0',
    color: '#b84235',
    border: '1px solid #b84235',
  },
};

function createToastElement(message, { type = 'info', timeout = 5000, dismissible = true } = {}) {
  const style = defaultStyles[type] || defaultStyles.info;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.style.cssText = `
    background: ${style.background};
    color: ${style.color};
    border: 1px solid ${style.border};
    padding: 0.875rem 1.25rem;
    border-radius: 6px;
    font-size: 0.875rem;
    min-width: 240px;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    display: flex;
    justify-content: space-between;
    align-items: center;
    animation: slideIn 0.3s ease-out;
  `;
  toast.textContent = message;

  if (dismissible) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn ariaLabel = 'Dismiss notification';
    closeBtn.innerHTML = '×';
    closeBtn.style.cssText = `
      background: transparent;
      border: none;
      color: inherit;
      font-size: 1.25rem;
      cursor: pointer;
      padding: 0;
      line-height: 1;
    `;
    closeBtn.addEventListener('click', () => {
      toast.remove();
    });
    toast.appendChild(closeBtn);
  }

  // Auto-remove after timeout
  if (timeout > 0) {
    setTimeout(() => {
      if (toast.parentNode) {
        toast.style.animation = 'slideOut 0.3s ease-in forwards';
        setTimeout(() => toast.remove(), 300);
      }
    }, timeout);
  }

  return toast;
}

function injectStyles() {
  if (document.getElementById('toast-styles')) return;
  const style = document.createElement('style');
  style.id = 'toast-styles';
  style.textContent = `
    @keyframes slideIn {
      from { opacity: 0; transform: translateY(-10px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes slideOut {
      from { opacity: 1; transform: translateY(0); }
      to { opacity: 0; transform: translateY(-10px); }
    }
    .toast {
      transition: all 0.3s ease;
    }
    .toast-close:hover {
      color: currentColor;
    }
  `;
  document.head.appendChild(style);
}

export function toast(message, options) {
  injectStyles();
  const toastEl = createToastElement(message, options);
  const container = document.getElementById('toast-container');
  if (!container) {
    const containerEl = document.createElement('div');
    containerEl.id = 'toast-container';
    containerEl.style.cssText = toastContainerStyle;
    document.body.appendChild(containerEl);
  }
  const container = document.getElementById('toast-container');
  container.appendChild(toastEl);
}

export function success(message, options) {
  return toast(message, { ...options, type: 'success' });
}

export function error(message, options) {
  return toast(message, { ...options, type: 'error' });
}

export function warning(message, options) {
  return toast(message, { ...options, type: 'warning' });
}

export function info(message, options) {
  return toast(message, { ...options, type: 'info' });
}