import Link from "next/link";

import { StatusBadge } from "@/components/ui/error-notice";
import { TRIP_STATUS_LABEL, formatDateTime, formatRupiah } from "@/lib/format";
import type { LatLng, Trip } from "@/lib/api/types";

export function LocationLink({
  label,
  name,
  sub,
  point,
}: {
  label: string;
  /** Judul hasil geocoding (nama tempat / query asli); fallback ke label generik bila trip lama. */
  name?: string | null;
  /** Subjudul (kecamatan, kabupaten/kota, provinsi). */
  sub?: string | null;
  point: LatLng;
}) {
  const { lat, lng } = point;
  return (
    <a
      className="text-link loc"
      href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`}
      target="_blank"
      rel="noreferrer"
    >
      <small className="loc-cap">{label}</small>
      <span className="loc-line">
        <strong className="loc-title">{name ?? label}</strong>
        {sub ? (
          <>
            <span className="loc-sep" aria-hidden="true">
              {" "}
              -{" "}
            </span>
            <span className="loc-sub">{sub}</span>
          </>
        ) : null}
      </span>
    </a>
  );
}

export function TripCard({ trip, extra, compact }: { trip: Trip; extra?: React.ReactNode; compact?: boolean }) {
  return (
    <article className="trip-card">
      <div className="row">
        <strong>{formatDateTime(trip.departure_time)}</strong>
        <StatusBadge label={TRIP_STATUS_LABEL[trip.status]} tone={trip.status} />
      </div>
      <div className="trip-route">
        <LocationLink label="Titik Awal" name={trip.origin_label} sub={compact ? undefined : trip.origin_subtitle} point={trip.origin} />
        <LocationLink label="Titik Tujuan" name={trip.destination_label} sub={compact ? undefined : trip.destination_subtitle} point={trip.destination} />
      </div>
      <p className="trip-meta">
        <span>{trip.available_seats} kursi tersedia</span>
        <strong>{formatRupiah(trip.cost_per_seat)} / kursi</strong>
      </p>
      {extra}
      <Link className="button" href={`/trips/${trip.trip_id}`}>
        Lihat detail
      </Link>
    </article>
  );
}