import { mount } from 'svelte';
import { registerSW } from 'virtual:pwa-register';
import './app.css';
import App from './App.svelte';
import { sampleUrls } from './lib/audio/engine';

const app = mount(App, { target: document.getElementById('app')! });

registerSW({ immediate: true });

// Warm the HTTP cache with the instrument samples once the app is idle, so the first
// play on a phone does not wait on the network. The service worker caches them too.
const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 3000));
idle(() => {
  for (const u of sampleUrls()) fetch(u).catch(() => {});
});

export default app;
