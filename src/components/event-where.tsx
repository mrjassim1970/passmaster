"use client";

import { useState } from "react";
import { EVENT_TYPES, SUITS, type EventType, type VenueType } from "@/lib/event-types";

type V = { id: string; name: string; type: VenueType };
type H = { id: string; venue_id: string; name: string; capacity: number | null; hasLayout: boolean };

/**
 * Event type → venue → hall, as linked drop-downs: the venues that suit the type are listed first,
 * the hall list follows the venue, and the film title only shows for movies.
 * Field names: type, venue_id, hall_id, movie_title (the same as the forms posted before).
 */
export function EventWhere({
  venues,
  halls,
  labels,
  defaults,
  showHall = true,
  venueRequired = false,
  legacyVenue,
}: {
  venues: V[];
  halls?: H[];
  labels: {
    eventType: string;
    types: Record<EventType, string>;
    venue: string;
    pickVenue: string;
    suited: string;
    other: string;
    hall: string;
    pickHall: string;
    movieTitle: string;
    seatLayout: string;
  };
  defaults: { type?: EventType; venueId?: string | null; hallId?: string | null; movieTitle?: string | null };
  showHall?: boolean;
  venueRequired?: boolean;
  /** an old event whose venue was typed in, not picked: shown as the empty choice so saving keeps it */
  legacyVenue?: string | null;
}) {
  const [type, setType] = useState<EventType>(defaults.type ?? "concert");
  const [venueId, setVenueId] = useState(defaults.venueId ?? "");
  const [hallId, setHallId] = useState(defaults.hallId ?? "");
  const suited = venues.filter((v) => SUITS[type].includes(v.type));
  const others = venues.filter((v) => !SUITS[type].includes(v.type));
  const venueHalls = (halls ?? []).filter((h) => h.venue_id === venueId);
  const field = (label: string, child: React.ReactNode, extra = "") => (
    <label className={`block ${extra}`}>
      <span className="label">{label}</span>
      {child}
    </label>
  );
  const option = (v: V) => (
    <option key={v.id} value={v.id}>
      {v.name}
    </option>
  );

  return (
    <>
      {field(
        labels.eventType,
        <select className="input" name="type" value={type} onChange={(e) => setType(e.target.value as EventType)}>
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {labels.types[t]}
            </option>
          ))}
        </select>,
      )}
      {field(
        labels.venue,
        <select
          className="input"
          name="venue_id"
          required={venueRequired}
          value={venueId}
          onChange={(e) => {
            setVenueId(e.target.value);
            setHallId("");
          }}
        >
          <option value="" disabled={venueRequired}>
            {legacyVenue ?? labels.pickVenue}
          </option>
          {suited.length > 0 && others.length > 0 ? (
            <>
              <optgroup label={labels.suited}>{suited.map(option)}</optgroup>
              <optgroup label={labels.other}>{others.map(option)}</optgroup>
            </>
          ) : (
            venues.map(option)
          )}
        </select>,
      )}
      {showHall &&
        field(
          labels.hall,
          <select className="input" name="hall_id" value={hallId} onChange={(e) => setHallId(e.target.value)} disabled={!venueHalls.length}>
            <option value="">{labels.pickHall}</option>
            {venueHalls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
                {h.capacity ? ` · ${h.capacity}` : ""}
                {h.hasLayout ? ` · ${labels.seatLayout}` : ""}
              </option>
            ))}
          </select>,
        )}
      {/* kept in the form when hidden, so an existing title is not lost by switching the type */}
      <div hidden={type !== "movie"}>{field(labels.movieTitle, <input className="input" name="movie_title" defaultValue={defaults.movieTitle ?? ""} />)}</div>
    </>
  );
}
