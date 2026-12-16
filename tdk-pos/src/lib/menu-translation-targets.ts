import { isQrMenuAddonGroupName, qrMenuAddonMarkerType, QR_LEGACY_AUTO_ADDON_GROUP_NAME } from "@/lib/qr-menu-addon-model";

/** Internal add-on groups hold links to menu names and layout markers, not customer option labels. */
export function isCustomerTranslationGroup(name: string): boolean {
  return !isQrMenuAddonGroupName(name) && name !== QR_LEGACY_AUTO_ADDON_GROUP_NAME;
}

export function isCustomerTranslationOption(groupName: string, optionName: string): boolean {
  return isCustomerTranslationGroup(groupName) && qrMenuAddonMarkerType(optionName) === null;
}
