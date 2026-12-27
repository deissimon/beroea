import '@fontsource-variable/hanken-grotesk/wght.css';
import '@fontsource/gentium-book-plus/400.css';
import '@fontsource/gentium-book-plus/400-italic.css';
import '@fontsource/gentium-book-plus/700.css';
import '@fontsource/noto-serif-hebrew/400.css';
import './app.css';
import { mount } from 'svelte';
import App from './App.svelte';
mount(App, { target: document.getElementById('app')! });
// The desktop app has its files on disk anyway
if (import.meta.env.PROD && 'serviceWorker' in navigator && !('__TAURI_INTERNALS__' in window)) navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('No offline start:', e));
