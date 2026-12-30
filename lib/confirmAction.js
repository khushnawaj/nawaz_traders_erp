// Request confirmation from the app's shared dialog.
export function confirmAction(options) {
  if (typeof window === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    const event = new CustomEvent('erp:confirm-action', {
      cancelable: true,
      detail: { ...options, resolve },
    });
    // If the dialog provider is unavailable, leave the action cancelled.
    if (window.dispatchEvent(event)) resolve(false);
  });
}
