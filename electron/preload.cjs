const { contextBridge, ipcRenderer } = require('electron');

// Narrow, explicit bridge: the renderer gets file and PDF helpers, never raw Node or Electron access.
contextBridge.exposeInMainWorld('owm', {
  appInfo: () => ipcRenderer.invoke('app:info'),
  autosaveWrite: (text) => ipcRenderer.invoke('autosave:write', text),
  autosaveRead: () => ipcRenderer.invoke('autosave:read'),
  openProject: () => ipcRenderer.invoke('project:open'),
  saveProject: (filePath, text, suggestedName) => ipcRenderer.invoke('project:save', { filePath, text, suggestedName }),
  saveBinary: (opts) => ipcRenderer.invoke('file:saveBinary', opts),
  openBinary: (opts) => ipcRenderer.invoke('file:openBinary', opts),
  exportPdf: (opts) => ipcRenderer.invoke('pdf:export', opts),
  reveal: (p) => ipcRenderer.invoke('shell:reveal', p),
  setTitle: (t) => ipcRenderer.invoke('window:setTitle', t),
  sync: {
    getConfig: () => ipcRenderer.invoke('sync:getConfig'),
    saveConfig: (a) => ipcRenderer.invoke('sync:saveConfig', a),
    clearConfig: () => ipcRenderer.invoke('sync:clearConfig'),
  },
  secure: {
    get: (name) => ipcRenderer.invoke('secure:get', { name }),
    set: (name, value) => ipcRenderer.invoke('secure:set', { name, value }),
    remove: (name) => ipcRenderer.invoke('secure:remove', { name }),
  },
  chats: {
    load: () => ipcRenderer.invoke('chats:load'),
    save: (text) => ipcRenderer.invoke('chats:save', { text }),
  },
  exa: {
    status: () => ipcRenderer.invoke('exa:status'),
    setup: (a) => ipcRenderer.invoke('exa:setup', a),
    unlock: (passcode) => ipcRenderer.invoke('exa:unlock', { passcode }),
    lock: () => ipcRenderer.invoke('exa:lock'),
    save: (a) => ipcRenderer.invoke('exa:save', a),
    removeKey: () => ipcRenderer.invoke('exa:removeKey'),
    test: () => ipcRenderer.invoke('exa:test'),
    diagnose: () => ipcRenderer.invoke('exa:diagnose'),
    chat: (requestId, messages, maxTokens) => ipcRenderer.invoke('exa:chat', { requestId, messages, maxTokens }),
    cancel: (requestId) => ipcRenderer.invoke('exa:cancel', requestId),
    onChunk: (cb) => {
      const h = (_e, p) => cb(p);
      ipcRenderer.on('exa:chunk', h);
      return () => ipcRenderer.removeListener('exa:chunk', h);
    },
  },
});
