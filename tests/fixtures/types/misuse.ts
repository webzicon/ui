/* Each line below is a mistake the declarations must catch; the test
   expects tsc to report exactly one error per line marked "error". */

const ui = window.WebziconUI;

ui.toast.show(42);                                  // error: message is a string
ui.modal.open();                                    // error: the dialog is required
ui.noSuchThing.init();                              // error: no such namespace
document.addEventListener('webzicon:tags-change', (e) => {
  const n: number = e.detail.tags;                  // error: tags is string[]
  void n;
});
ui.toast.show('Saved', { variant: 'error' });       // error: the variant is danger
ui.confirm({ confirmText: 'Go' });                  // error: the option is confirmLabel
async function misuseConfirm() {
  const answer: string = await ui.confirm();        // error: confirm resolves a boolean
  void answer;
}
void misuseConfirm;
