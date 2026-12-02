// Earlier counter pages imported these names. Keep their imports usable through
// the offline upgrade without accessing subscriptions, storage or the network.
export async function rememberPushLanguage() {}
export async function backgroundSubscribed() { return false; }
export function sharedPushControls() {}
