import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: 'Missing booking ID' }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Invalid or missing JSON body' }, { status: 400 });
    }

    const admin = supabaseAdmin();
    
    // Load current run to check ownership and capture existing variables
    const { data: run, error: fetchErr } = await admin
      .from('flow_runs')
      .select('vars, user_id, status')
      .eq('id', id)
      .single();

    if (fetchErr || !run) {
      console.error(`[bookings-api] Error loading run ${id}:`, fetchErr?.message);
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    if (run.user_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const currentVars = (run.vars as Record<string, unknown>) ?? {};
    
    // Merge new updates into variables
    const updatedVars = {
      ...currentVars,
      name: body.patient_name !== undefined ? body.patient_name : currentVars.name,
      phone: body.phone_number !== undefined ? body.phone_number : currentVars.phone,
      date: body.appointment_date !== undefined ? body.appointment_date : currentVars.date,
      time: body.appointment_time !== undefined ? body.appointment_time : currentVars.time,
      booking_status: body.status !== undefined ? body.status : currentVars.booking_status || 'Pending',
    };

    // Construct the payload to sync back to the flow runs engine
    const flowRunUpdate: Record<string, unknown> = {
      vars: updatedVars,
      last_advanced_at: new Date().toISOString()
    };

    // Propagate booking status back to chatbot flow run status
    if (body.status === 'Cancelled') {
      flowRunUpdate.status = 'failed';
      flowRunUpdate.ended_at = new Date().toISOString();
      flowRunUpdate.end_reason = 'Cancelled by Admin';
    } else if (body.status === 'Completed') {
      flowRunUpdate.status = 'completed';
      flowRunUpdate.ended_at = new Date().toISOString();
      flowRunUpdate.end_reason = 'Marked as completed by Admin';
    } else if (body.status === 'Confirmed') {
      // Confirmed bookings represent successfully placed bookings (a completed chatbot flow)
      flowRunUpdate.status = 'completed';
    } else if (body.status === 'Pending') {
      // Pending represent active conversational flow runs
      flowRunUpdate.status = 'active';
      flowRunUpdate.ended_at = null;
      flowRunUpdate.end_reason = null;
    }

    const { data: updatedRun, error: updateErr } = await admin
      .from('flow_runs')
      .update(flowRunUpdate)
      .eq('id', id)
      .select()
      .single();

    if (updateErr) {
      console.error(`[bookings-api] Error updating run ${id}:`, updateErr.message);
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      booking: {
        id: updatedRun.id,
        patient_name: updatedVars.name,
        phone_number: updatedVars.phone,
        appointment_date: updatedVars.date,
        appointment_time: updatedVars.time,
        status: updatedVars.booking_status,
        flow_run_status: updatedRun.status,
      }
    });
  } catch (error) {
    console.error('[bookings-api] PUT error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
