/* materials.js — Material Library browser (225 example materials, Infinitode/Material-Library) */
(function () {
  'use strict';

  const Materials = {
    loaded: false,
    items: [],

    /* fetch the index once; failure is non-fatal (browser just hides the entry) */
    async load() {
      if (this.loaded) return this.items;
      try {
        const res = await fetch('data/material-library.json');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        this.items = await res.json();
      } catch (e) {
        console.warn('Material library index unavailable:', e);
        this.items = [];
      }
      this.loaded = true;
      return this.items;
    },

    categories() {
      return [...new Set(this.items.map((m) => m.category))].sort();
    }
  };

  window.Materials = Materials;
})();
