/* global document, WebziconUI */
/* The fixture's own script, allowed by script-src 'self': what an app would
   put in its own file instead of an inline script or an onclick attribute. */
document.getElementById('csp-toast').addEventListener('click', function () {
  WebziconUI.toast.show('Saved <b>not bold</b>', { variant: 'success' });
});
