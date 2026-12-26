import { Studio } from './studio';
import { Viewer } from './viewer';
export const keys = [
  ['Space', 'Play / pause'],
  ['J K L', 'Reverse / pause / fast forward'],
  ['← →', 'Frame step · Shift for one second'],
  ['A B T', 'Select / blade / trim'],
  ['N', 'Toggle snapping'],
  ['S or Ctrl+B', 'Split selected track'],
  ['Delete / ⌫', 'Remove · ripple V1'],
  ['M', 'Marker · double-click to edit'],
  ['I O', 'Mark range · Shift+Space to audition'],
  ['Ctrl+Z', 'Undo'],
  ['Ctrl+Y / Ctrl+Shift+Z', 'Redo'],
  ['Ctrl+S', 'Save'],
  ['?', 'Keyboard help'],
];
export function handle(e: KeyboardEvent, s: Studio, v: Viewer) {
  if (!s.ready() || e.defaultPrevented) return;
  const key = e.key.toLowerCase();
  if (key === 'escape') {
    s.help.set(false);
    s.error.set('');
    return;
  }
  if (s.help()) {
    if (key === '?') s.help.set(false);
    return;
  }
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && key === 's') {
    e.preventDefault();
    void s.save();
    return;
  }
  if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]')) return;
  if (ctrl) {
    if (!['b', 'z', 'y'].includes(key)) return;
    if (key === 'b') s.split();
    else s.history(key === 'y' || e.shiftKey);
  } else if (key === '?') s.help.set(true);
  else if (key === ' ') {
    if (e.shiftKey) {
      s.seek(s.state().inPoint);
      v.audition = true;
      s.playing.set(false);
    } else v.audition = false;
    v.toggle();
  } else if (['a', 'b', 't'].includes(key)) s.tool.set(key.toUpperCase());
  else if (['j', 'k', 'l'].includes(key)) v.shuttle(key === 'j' ? -1 : key === 'k' ? 0 : 1);
  else if (['arrowleft', 'arrowright'].includes(key)) {
    s.playing.set(false);
    s.seek(s.time() + (key === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 1 : s.frame()));
  } else if (key === 'n') s.snap.update((x) => !x);
  else if (key === 'm') s.marker();
  else if (key === 's') s.split();
  else if (['delete', 'backspace'].includes(key)) s.remove();
  else if (key === 'i' || key === 'o')
    s.change((d) => (d[key === 'i' ? 'inPoint' : 'outPoint'] = s.time()));
  else return;
  e.preventDefault();
}
