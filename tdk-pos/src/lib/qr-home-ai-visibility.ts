export function shouldShowQrCustomerAiAssistant(
  displayEnabled: boolean,
  customerAiEnabled: boolean,
  qrTypeAvailable: boolean,
  orderAvailable: boolean,
  budgetEnforcementReady: boolean,
) {
  return displayEnabled && customerAiEnabled && qrTypeAvailable && orderAvailable && budgetEnforcementReady;
}

export function shouldShowQrHomeAiAssistant(displayEnabled: boolean, orderAvailable: boolean, budgetEnforcementReady: boolean) {
  return shouldShowQrCustomerAiAssistant(displayEnabled, true, true, orderAvailable, budgetEnforcementReady);
}
