// Sends "Wanna join a ride?" to riders near a new ride. The database calls this after a ride is posted
// (private.request_ride_alert in schema.sql).
//
// Anyone may call it, so deploy it with "Verify JWT" off. That is safe: it only takes a ride id, claim_ride_alert
// lets each ride through once, and the answer never says who was alerted.
import { withSupabase } from 'npm:@supabase/server@^1';

const EXPO = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100; // the most Expo takes at once
const TRIES = 3;
const LONGEST_WAIT_S = 28 * 24 * 60 * 60; // the longest Google keeps a message for a phone that is off

type Phone = { token: string; km: number };
type Alert = { title: string; starts_at: string; phones: Phone[] };
type Ticket = { status: 'ok' | 'error'; message?: string; details?: { error?: string } };

const formatStart = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

function toMessage(rideId: string, { title, starts_at }: Alert, { token, km }: Phone) {
  const startsAt = new Date(starts_at);
  return {
    to: token,
    title: 'Wanna join a ride?',
    body: `${title}\n${formatStart.format(startsAt)} · starts ${Math.max(1, Math.round(km))} km from your area`,
    data: { rideId },
    channelId: 'rides', // made by the app in mobile/src/lib/push.ts
    priority: 'high', // wakes a sleeping phone
    sound: 'default',
    // An invitation is useless once the ride has left.
    ttl: Math.min(LONGEST_WAIT_S, Math.max(0, Math.floor((startsAt.getTime() - Date.now()) / 1000))),
  };
}

async function send(messages: ReturnType<typeof toMessage>[]): Promise<Ticket[]> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(EXPO, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
    }).catch((error: Error) => error);
    if (response instanceof Response && response.ok) return (await response.json()).data;

    const problem = response instanceof Response ? `${response.status} ${await response.text()}` : response.message;
    const worthRetrying = !(response instanceof Response) || response.status === 429 || response.status >= 500;
    if (!worthRetrying || attempt === TRIES) throw new Error(`Expo did not take the alerts: ${problem}`);
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
}

export default {
  fetch: withSupabase({ auth: 'none' }, async (request, { supabaseAdmin }) => {
    const { ride_id: rideId } = await request.json().catch(() => ({}));
    if (typeof rideId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(rideId)) {
      return Response.json({ error: 'ride_id is missing' }, { status: 400 });
    }

    const { data, error } = await supabaseAdmin.rpc('claim_ride_alert', { p_ride_id: rideId });
    if (error) {
      console.error('Could not look up riders:', error.message);
      return Response.json({ error: 'Could not look up riders' }, { status: 500 });
    }

    const alert = data as Alert | null;
    if (!alert) return Response.json({ ok: true }); // already sent, or not a ride to invite people to

    const { phones } = alert;
    const gone: string[] = [];
    let sent = 0;
    for (let i = 0; i < phones.length; i += BATCH) {
      const batch = phones.slice(i, i + BATCH);
      try {
        const tickets = await send(batch.map((phone) => toMessage(rideId, alert, phone)));
        tickets.forEach((ticket, n) => {
          if (ticket.status === 'ok') sent += 1;
          else if (ticket.details?.error === 'DeviceNotRegistered') gone.push(batch[n].token);
          else console.error('Alert refused:', ticket.details?.error, ticket.message);
        });
      } catch (problem) {
        console.error(problem); // the other batches may still get through
      }
    }

    // The app was removed from these phones.
    if (gone.length > 0) {
      const { error: problem } = await supabaseAdmin.from('push_tokens').delete().in('token', gone);
      if (problem) console.error('Could not remove old phones:', problem.message);
    }
    console.log(`Ride ${rideId}: ${sent} of ${phones.length} alerts sent, ${gone.length} old phones removed`);
    return Response.json({ ok: true });
  }),
};
