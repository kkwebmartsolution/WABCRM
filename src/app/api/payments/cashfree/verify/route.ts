import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/flows/admin-client';
import { engineSendText } from '@/lib/flows/meta-send';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get('order_id');

    if (!orderId) {
      return NextResponse.json({ error: 'Missing order_id' }, { status: 400 });
    }

    // 1. Fetch order details from Cashfree sandbox API to verify status
    const orderRes = await fetch(`https://sandbox.cashfree.com/pg/orders/${orderId}`, {
      method: 'GET',
      headers: {
        'x-client-id': 'TEST10064302d02632c724d19f1d741520346001',
        'x-client-secret': 'cfsk_ma_test_062303154ff903e86845a7a1fcc7f87c_fc990927',
        'x-api-version': '2023-08-01',
      },
    });

    if (!orderRes.ok) {
      const errText = await orderRes.text();
      console.error('[Cashfree Verify] Failed to fetch order details:', errText);
      return NextResponse.json({ error: 'Failed to fetch order details from Cashfree' }, { status: 500 });
    }

    const orderData = await orderRes.json();
    const orderStatus = orderData.order_status;
    const paymentSessionId = orderData.payment_session_id;

    // 2. Load flow run from Supabase using cf_order_id in vars
    const admin = supabaseAdmin();
    const { data: runs, error: fetchErr } = await admin
      .from('flow_runs')
      .select('*')
      .filter('vars->>cf_order_id', 'eq', orderId);

    if (fetchErr) {
      console.error('[Cashfree Verify] Error loading run:', fetchErr.message);
      return NextResponse.json({ error: 'Database fetch error' }, { status: 500 });
    }

    const run = runs?.[0];
    if (!run) {
      console.warn('[Cashfree Verify] No matching flow run found for order_id:', orderId);
      return NextResponse.json({ status: orderStatus, payment_session_id: paymentSessionId });
    }

    // 3. If paid, update status in DB and send WhatsApp confirmation
    if (orderStatus === 'PAID') {
      const currentVars = (run.vars as Record<string, unknown>) ?? {};
      const bookingStatus = String(currentVars.booking_status || '').trim();

      if (bookingStatus !== 'Confirmed') {
        // Fetch specific payment details from Cashfree
        const paymentsRes = await fetch(`https://sandbox.cashfree.com/pg/orders/${orderId}/payments`, {
          method: 'GET',
          headers: {
            'x-client-id': 'TEST10064302d02632c724d19f1d741520346001',
            'x-client-secret': 'cfsk_ma_test_062303154ff903e86845a7a1fcc7f87c_fc990927',
            'x-api-version': '2023-08-01',
          },
        });

        let transactionId = 'N/A';
        let paymentTime = new Date().toISOString();
        let paymentMethod = 'Unknown';

        if (paymentsRes.ok) {
          const paymentsData = await paymentsRes.json();
          const successPayment = paymentsData.find((p: any) => p.payment_status === 'SUCCESS');
          if (successPayment) {
            transactionId = successPayment.cf_payment_id || transactionId;
            paymentTime = successPayment.payment_time || paymentTime;
            if (successPayment.payment_method) {
              const keys = Object.keys(successPayment.payment_method);
              if (keys.length > 0) {
                paymentMethod = keys[0].toUpperCase();
              }
            }
          }
        }

        const updatedVars = {
          ...currentVars,
          booking_status: 'Confirmed',
          payment_status: 'Paid',
          transaction_id: transactionId,
          payment_time: paymentTime,
          payment_method: paymentMethod,
        };

        // Update run status and variables
        const { error: updateErr } = await admin
          .from('flow_runs')
          .update({
            vars: updatedVars,
            status: 'completed',
            ended_at: new Date().toISOString(),
            end_reason: 'Verification payment verified successfully',
          })
          .eq('id', run.id);

        if (updateErr) {
          console.error('[Cashfree Verify] Failed to update flow run status:', updateErr.message);
        } else {
          // Send automated confirmation message via WhatsApp
          const text = `Your appointment has been successfully confirmed.

Details:

* Name: ${String(currentVars.name ?? '')}
* Phone: ${String(currentVars.phone ?? '')}
* Date: ${String(currentVars.date ?? '')}
* Time: ${String(currentVars.time ?? '')}
* Payment Status: Paid ₹1
* Booking Status: Confirmed`;

          try {
            await engineSendText({
              userId: run.user_id,
              conversationId: run.conversation_id!,
              contactId: run.contact_id!,
              text,
            });
            console.log('[Cashfree Verify] Confirmation WhatsApp sent successfully.');
          } catch (whatsappErr) {
            console.error('[Cashfree Verify] Failed to send confirmation WhatsApp message:', whatsappErr);
          }
        }
      }
    } else if (orderStatus === 'FAILED' || orderStatus === 'EXPIRED') {
      const currentVars = (run.vars as Record<string, unknown>) ?? {};
      const bookingStatus = String(currentVars.booking_status || '').trim();

      if (bookingStatus === 'Payment Pending') {
        const updatedVars = {
          ...currentVars,
          booking_status: 'Payment Failed',
          payment_status: 'Failed',
        };
        await admin
          .from('flow_runs')
          .update({ vars: updatedVars })
          .eq('id', run.id);
      }
    }

    return NextResponse.json({
      status: orderStatus,
      payment_session_id: paymentSessionId,
    });
  } catch (error) {
    console.error('[Cashfree Verify API] GET error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
