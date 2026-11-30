/* library.js — user's saved shader collection (localStorage, with thumbnails) */
(function () {
  'use strict';

  const KEY = 'pixel-shader-studio.library.v1';

  const Library = {
    all() {
      try {
        const raw = localStorage.getItem(KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (e) { return []; }
    },

    get(id) {
      return this.all().find((x) => x.id === id) || null;
    },

    persist(items) {
      try {
        localStorage.setItem(KEY, JSON.stringify(items));
        return true;
      } catch (e) {
        console.warn('Library save failed:', e);
        return false;
      }
    },

    /* capture the current graph + preview thumbnail into the collection */
    save(name, thumb) {
      const st = window.State;
      const items = this.all();
      const entry = {
        id: 'sh_' + Math.random().toString(36).slice(2, 9),
        name: (name || st.graph.meta.name || 'Untitled Shader').trim(),
        mode: st.graph.meta.mode,
        savedAt: Date.now(),
        thumb: thumb || null,
        graph: JSON.parse(JSON.stringify(st.graph))
      };
      items.unshift(entry);
      if (!this.persist(items)) return null;
      return entry;
    },

    /* overwrite an existing entry with the current graph + fresh thumbnail */
    overwrite(id, thumb) {
      const items = this.all();
      const e = items.find((x) => x.id === id);
      if (!e) return null;
      e.graph = JSON.parse(JSON.stringify(window.State.graph));
      e.mode = e.graph.meta.mode;
      e.savedAt = Date.now();
      if (thumb) e.thumb = thumb;
      return this.persist(items) ? e : null;
    },

    rename(id, name) {
      const items = this.all();
      const e = items.find((x) => x.id === id);
      if (!e) return false;
      e.name = (name || '').trim() || e.name;
      e.savedAt = Date.now();
      return this.persist(items);
    },

    remove(id) {
      const items = this.all().filter((x) => x.id !== id);
      return this.persist(items);
    }
  };

  window.Library = Library;
})();
