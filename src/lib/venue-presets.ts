import { fanRows, rowLetters, ZONE_COLORS as C, type Layout } from "./layout";
import type { VenueType } from "./event-types";

// Ready-made venues with their halls and seat plans.
// Seat counts per level come from the venues' published technical sheets; exact row and seat numbering
// is not published, so rows here are realistic approximations. Check against the venue's own plan before a real show.

export type PresetHall = { name: string; layout: Layout };
export type VenuePreset = { key: string; name: string; type: VenueType; address: string; map_url: string | null; halls: PresetHall[] };

const JACC_NOTE = "Seat counts per level from the JACC venue sheet (2017). Row numbering is approximate.";

export const VENUE_PRESETS: VenuePreset[] = [
  {
    key: "jacc",
    name: "Sheikh Jaber Al-Ahmad Cultural Centre (JACC)",
    type: "cultural_centre",
    address: "Gulf Road, Kuwait City",
    map_url: null,
    halls: [
      {
        name: "Concert Hall",
        layout: {
          version: 1,
          note: JACC_NOTE,
          zones: [
            { name: "Orchestra pit", color: C[7], kind: "seated", rows: fanRows(rowLetters(3, 0, "PIT-"), 72) },
            { name: "Auditorium", color: C[0], kind: "seated", rows: fanRows(rowLetters(12), 331) },
            { name: "Under balcony", color: C[1], kind: "seated", rows: fanRows(rowLetters(8, 12), 214) },
            { name: "Level 1", color: C[2], kind: "seated", rows: fanRows(rowLetters(6, 0, "L1-"), 175) },
            { name: "Level 2", color: C[3], kind: "seated", rows: fanRows(rowLetters(5, 0, "L2-"), 146) },
          ],
        },
      },
      {
        name: "National Theatre",
        layout: {
          version: 1,
          note: JACC_NOTE + " 10 wheelchair spaces not included.",
          zones: [
            { name: "Orchestra pit", color: C[7], kind: "seated", rows: fanRows(rowLetters(3, 0, "PIT-"), 93) },
            { name: "Auditorium", color: C[0], kind: "seated", rows: fanRows(rowLetters(12), 324) },
            { name: "Under balcony", color: C[1], kind: "seated", rows: fanRows(rowLetters(13, 12), 388) },
            { name: "Royal Circle", color: C[5], kind: "seated", rows: fanRows(rowLetters(6, 0, "RC-"), 161) },
            { name: "Level 2", color: C[2], kind: "seated", rows: fanRows(rowLetters(10, 0, "L2-"), 316) },
            { name: "Level 3", color: C[3], kind: "seated", rows: fanRows(rowLetters(12, 0, "L3-"), 422) },
          ],
        },
      },
    ],
  },
  {
    key: "arena",
    name: "The Arena Kuwait",
    type: "arena",
    address: "360 Mall, South Surra, Kuwait",
    map_url: null,
    halls: [
      {
        name: "Concert setup",
        layout: {
          version: 1,
          note: "Example concert setup for a 5,000+ capacity arena with 16 VIP suites. The real layout changes per show.",
          zones: [
            { name: "Floor (standing)", color: C[1], kind: "standing", capacity: 2000 },
            { name: "Lower tier", color: C[2], kind: "seated", rows: fanRows(rowLetters(24), 1200) },
            { name: "Upper tier (unreserved)", color: C[3], kind: "standing", capacity: 1800 },
            { name: "VIP suites", color: C[0], kind: "standing", capacity: 192 },
          ],
        },
      },
    ],
  },
];
