import { registerSW } from 'virtual:pwa-register';

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/** Shows a small banner with an update button. */
function showUpdateBanner(update: () => void): void {
  if (document.getElementById('update-banner')) return;

  const banner = document.createElement('div');
  banner.id = 'update-banner';
  banner.setAttribute('role', 'status');

  const text = document.createElement('span');
  text.textContent = 'Uusi versio on saatavilla';

  const updateButton = document.createElement('button');
  updateButton.textContent = 'Päivitä';
  updateButton.addEventListener('click', () => {
    updateButton.disabled = true;
    updateButton.textContent = 'Päivitetään…';
    update();
  });

  const laterButton = document.createElement('button');
  laterButton.className = 'secondary';
  laterButton.textContent = 'Myöhemmin';
  laterButton.addEventListener('click', () => banner.remove());

  banner.append(text, updateButton, laterButton);
  document.body.append(banner);
}

/**
 * Registers the service worker. When a new version has been downloaded, the
 * player is asked before the page reloads, so a game in progress is never
 * interrupted.
 */
export function setUpUpdates(): void {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      showUpdateBanner(() => void updateSW(true));
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Look for a new version now and then, and whenever the app is reopened.
      window.setInterval(() => void registration.update(), CHECK_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) void registration.update();
      });
    },
  });
}
