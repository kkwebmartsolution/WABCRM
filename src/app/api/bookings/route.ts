import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const admin = supabaseAdmin();
    // Load all flow runs with their parent flows to check for booking names
    const { data: runs, error } = await admin
      .from('flow_runs')
      .select('*, flows(name, trigger_type, trigger_config)')
      .eq('user_id', user.id)
      .order('started_at', { ascending: false });

    if (error) {
      console.error('[bookings-api] Error fetching flow runs:', error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Process and normalize flow runs to bookings
    const bookings = (runs ?? [])
      .filter((run) => {
        const vars = (run.vars as Record<string, unknown>) ?? {};
        // A booking run collects name, phone, date, time OR is associated with a booking flow
        const hasBookingVars = vars.name || vars.phone || vars.date || vars.time;
        const isBookingFlow = 
          run.flows?.name?.toLowerCase().includes('booking') || 
          run.flows?.name?.toLowerCase().includes('appointment');
        return hasBookingVars || isBookingFlow;
      })
      .map((run) => {
        const vars = (run.vars as Record<string, unknown>) ?? {};
        
        // Extract collected booking variables
        const patientName = String(vars.name || 'Unknown Patient');
        const phoneNumber = String(vars.phone || 'N/A');
        const appointmentDate = String(vars.date || '');
        const appointmentTime = String(vars.time || '');
        
        // Map status: Priority is vars.booking_status, then default based on engine status
        let bookingStatus = String(vars.booking_status || '').trim();
        if (!bookingStatus) {
          if (run.status === 'active') {
            bookingStatus = 'Pending';
          } else if (run.status === 'completed') {
            bookingStatus = 'Confirmed';
          } else if (run.status === 'failed' || run.status === 'timed_out') {
            bookingStatus = 'Cancelled';
          } else {
            bookingStatus = 'Pending';
          }
        }

        return {
          id: run.id,
          flow_id: run.flow_id,
          flow_name: run.flows?.name || 'Doctor Appointment Booking',
          contact_id: run.contact_id,
          patient_name: patientName,
          phone_number: phoneNumber,
          appointment_date: appointmentDate,
          appointment_time: appointmentTime,
          status: bookingStatus,
          flow_run_status: run.status,
          created_at: run.started_at,
          vars: vars
        };
      });

    return NextResponse.json({ bookings });
  } catch (error) {
    console.error('[bookings-api] GET error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
