/* A consumer written the way a TypeScript app uses the library. It must
   compile against webzicon-ui.d.ts with no errors (tests/types.spec.mjs). */

const ui = window.WebziconUI;
const host = document.createElement('div');

ui.init();
ui.observe(document.body);
ui.refresh(host);
ui.modal.open('settings', host);
const toast = ui.toast.show('Saved', { variant: 'success', duration: 0 });
toast.dismiss();
const toastEl: HTMLElement = toast.element;
void toastEl;
ui.dropdown.close(host, true);
ui.autocomplete.init(host, { options: [{ value: 'a', label: 'A', icon: 'table' }] });

host.addEventListener('webzicon:modal-close', async (e) => {
  const backdrop: HTMLElement = e.detail.backdrop;
  await e.detail.exited;
  backdrop.focus();
});
host.addEventListener('webzicon:dropdown-change', (e) => {
  const label: string = e.detail.label;
  const item: HTMLElement = e.detail.item;
  void label; void item; void e.detail.value;
});
document.addEventListener('webzicon:tags-change', (e) => {
  const tags: string[] = e.detail.tags;
  const added: string | null = e.detail.added;
  void tags; void added;
});
window.addEventListener('webzicon:selection-change', (e) => {
  const count: number = e.detail.count;
  const virtual: boolean | undefined = e.detail.virtual;
  void count; void virtual;
});

const combo = host.wzCombo;
if (combo) combo.setValue('a');

/* typed options and return values */
async function confirmDelete(): Promise<boolean> {
  const ok: boolean = await ui.confirm({ title: 'Delete?', variant: 'danger', onConfirm: () => fetch('/x') });
  await ui.modal.close('settings');
  await ui.leave(host);
  return ok;
}
void confirmDelete;
const observed: Element = ui.observe(host);
void observed;

/* the tree's events and calls */
host.addEventListener('webzicon:tree-toggle', (e) => {
  const value: string | null = e.detail.value;
  const expanded: boolean = e.detail.expanded;
  const item: HTMLElement = e.detail.item;
  void value; void expanded;
  ui.tree.reveal(item);
});
host.addEventListener('webzicon:tree-activate', (e) => {
  const value: string | null = e.detail.value;
  void value;
});
