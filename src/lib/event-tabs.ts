import type { Key } from "./i18n";

/** The sections of an event, shown as tabs inside the event and as shortcuts on the dashboard. */
export const EVENT_TABS: [string, Key][] = [
  ["", "overview"],
  ["/guests", "guests"],
  ["/media", "media"],
  ["/batches", "batchesTab"],
  ["/hosts", "sponsors"],
  ["/seats", "seats"],
  ["/gates", "gates"],
  ["/activity", "activity"],
  ["/reports", "reports"],
];
