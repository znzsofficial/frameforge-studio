import { mount } from 'svelte';
import EditorApp from './EditorApp.svelte';
import './editor.css';

const target = document.getElementById('editor-app');

if (!target) {
  throw new Error('Missing #editor-app mount target');
}

mount(EditorApp, { target });
