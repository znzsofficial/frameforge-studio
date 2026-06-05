<script lang="ts">
  type TaskStatus = 'idle' | 'loading' | 'done' | 'error';

  let {
    undoCount,
    redoCount,
    canSave,
    canExport,
    status,
    undo,
    redo,
    openProjectSettings,
    openExportSettings,
    importProject,
    saveProject,
    exportProject
  }: {
    undoCount: number;
    redoCount: number;
    canSave: boolean;
    canExport: boolean;
    status: TaskStatus;
    undo: () => void;
    redo: () => void;
    openProjectSettings: () => void;
    openExportSettings: () => void;
    importProject: (event: Event) => void | Promise<void>;
    saveProject: () => void;
    exportProject: () => void | Promise<void>;
  } = $props();
</script>

<header class="editor-header">
  <a href="/video/" class="back-link" aria-label="返回工具台"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></a>
  <div><h1>时间线剪辑器</h1><p>多轨剪辑、字幕样式、浏览器内导出</p></div>
  <button class="ghost-btn history-btn" type="button" onclick={undo} disabled={undoCount === 0}>撤销</button>
  <button class="ghost-btn history-btn" type="button" onclick={redo} disabled={redoCount === 0}>重做</button>
  <button class="ghost-btn" type="button" onclick={openProjectSettings}>项目设置</button>
  <button class="ghost-btn" type="button" onclick={openExportSettings}>导出设置</button>
  <label class="header-file-btn"><input type="file" accept="application/json,.json,.cvyproj.json" onchange={importProject}>打开项目</label>
  <button class="ghost-btn" type="button" onclick={saveProject} disabled={!canSave}>保存项目</button>
  <button class="export-btn" type="button" onclick={exportProject} disabled={status === 'loading' || !canExport}>开始导出</button>
</header>
