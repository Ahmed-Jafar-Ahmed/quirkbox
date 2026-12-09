import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/app';

const app = new App(document.getElementById('app')!);

// Cache everything for offline play. Updates install silently in the background.
if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      app.toast('✓ Ready to play offline');
      const note = document.querySelector('.offline-note');
      if (note) note.textContent = '✓ Ready to play offline';
    },
  });
}
