import { sql } from 'drizzle-orm';

/** A buyer or supplier `p` as our papers print it. */
export const PARTY_ON_PAPER = sql`json_build_object('name', p.name, 'address', p.address, 'city', p.city, 'state', p.state,
  'pinCode', p.pin_code, 'gst', p.gst, 'msme', p.msme, 'mobile', p.mobile)`;
