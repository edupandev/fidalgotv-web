// Shim ultra-leve para o Shaka Player em TV (LG webOS / Samsung Tizen)
// Evita empacotar ~815KB minificados / ~1.1MB transpilados de DRM DASH no bundle da TV.

const shakaShim = {
  polyfill: {
    installAll: () => {},
  },
  Player: class {
    static isBrowserSupported() {
      return false;
    }
    attach() {
      return Promise.reject(new Error('DASH com DRM não utilizado no app da TV'));
    }
    configure() {}
    load() {
      return Promise.reject(new Error('DASH com DRM não utilizado no app da TV'));
    }
    destroy() {
      return Promise.resolve();
    }
    addEventListener() {}
    removeEventListener() {}
  },
};

export default shakaShim;
