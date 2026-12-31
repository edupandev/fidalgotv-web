// Entrada do pacote de TV (webOS / Tizen: Chromium 38+).
// Polyfills completos de ES6/ES2018 para navegadores legados de Smart TV não travarem no boot.
import 'core-js/stable';
import 'whatwg-fetch';
import 'abortcontroller-polyfill/dist/polyfill-patch-fetch';
import 'intersection-observer';
import './plataforma/polyfills-tv';
import './main';
