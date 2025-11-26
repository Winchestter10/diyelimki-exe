function CompanyDisplayDialog(event) {
  Office.context.ui.displayDialogAsync(
    "https://localhost:3000/Mycompany.html",
    { height: 50, width: 50, displayInIframe: false }, // iframe->false
    (asyncResult) => {
      if (asyncResult.status === Office.AsyncResultStatus.Failed) {
        console.error('Error opening dialog: ' + asyncResult.error.message);
      } else {
        const dialog = asyncResult.value;
        dialog.addEventHandler(Office.EventType.DialogMessageReceived, receiveMessage);
        dialog.addEventHandler(Office.EventType.DialogEventReceived, dialogClosed);
      }
      event.completed();
    }
  );
}