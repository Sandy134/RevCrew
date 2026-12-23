import type { Place } from './places';
import { withTimeout } from './request';
import { savedName, savedPlace } from './rides';
import { supabase } from './supabase';

/** Which new rides a rider hears about. Only they can see this. */
export type AlertSettings = {
  enabled: boolean;
  /** Where the rider usually rides from. They pick it: it is where the bike is, not the phone. Null until then. */
  area: Place | null;
  radiusKm: number;
};

export const RADIUS_CHOICES = [10, 25, 50, 100];

type Row = { alerts_enabled: boolean; alert_radius_km: number; area_name: string | null; lat: number | null; lng: number | null };

export async function fetchAlertSettings(userId: string): Promise<AlertSettings> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from('rider_private')
      .select('alerts_enabled, alert_radius_km, area_name, lat, lng')
      .eq('user_id', userId)
      .abortSignal(signal)
      .single<Row>(),
  );
  if (error) throw error;
  const { area_name, lat, lng } = data;
  return {
    enabled: data.alerts_enabled,
    area: area_name !== null && lat !== null && lng !== null ? savedPlace(area_name, lat, lng) : null,
    radiusKm: data.alert_radius_km,
  };
}

export async function saveAlertSettings(userId: string, { enabled, area, radiusKm }: AlertSettings) {
  const { error } = await withTimeout((signal) =>
    supabase
      .from('rider_private')
      .update({
        alerts_enabled: enabled,
        alert_radius_km: radiusKm,
        area_name: area && savedName(area),
        lat: area && area.lat,
        lng: area && area.lng,
      })
      .eq('user_id', userId)
      .abortSignal(signal),
  );
  if (error) throw error;
}
