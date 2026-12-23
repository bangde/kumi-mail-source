// Kumi Mail: built with NEXT_PUBLIC_KUMI_SHELL=off, the app keeps Bulwark's own
// left rail (upstream's unit tests run that way). A plain module, so server
// components can read it too.
export const KUMI_SHELL = process.env.NEXT_PUBLIC_KUMI_SHELL !== "off";
