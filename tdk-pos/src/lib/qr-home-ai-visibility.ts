export function shouldShowQrCustomerAiAssistant(
  displayEnabled: boolean,
  customerAiEnabled: boolean,
  qrTypeAvailable: boolean,
  orderAvailable: boolean,
) {
  return displayEnabled && customerAiEnabled && qrTypeAvailable && orderAvailable;
}

export function shouldShowQrHomeAiAssistant(displayEnabled: boolean, orderAvailable: boolean) {
  return shouldShowQrCustomerAiAssistant(displayEnabled, true, true, orderAvailable);
}
