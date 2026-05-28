"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RefreshCw, CreditCard, ShieldCheck } from "lucide-react";

declare global {
  interface Window {
    Cashfree: any;
  }
}

function CheckoutContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("sessionId");
  const orderId = searchParams.get("orderId");
  const [statusMsg, setStatusMsg] = useState("Initializing secure transaction...");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setError("Missing payment session ID. Please try booking again.");
      return;
    }

    // Load Cashfree JS SDK dynamically
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.async = true;
    script.onload = () => {
      try {
        setStatusMsg("Redirecting to Cashfree Secure Checkout...");
        const cashfree = window.Cashfree({
          mode: "sandbox" // Test mode as requested
        });
        cashfree.checkout({
          paymentSessionId: sessionId,
          redirectTarget: "_self"
        });
      } catch (err: any) {
        console.error("Cashfree initialization error:", err);
        setError("Could not load payment checkout gateway. Please reload the page.");
      }
    };
    script.onerror = () => {
      setError("Failed to connect to payment gateway. Please check your internet connection.");
    };
    document.body.appendChild(script);

    return () => {
      document.body.removeChild(script);
    };
  }, [sessionId]);

  return (
    <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center backdrop-blur-md shadow-2xl">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <CreditCard className="h-8 w-8 animate-pulse" />
      </div>

      <h2 className="mt-6 text-xl font-bold tracking-tight text-white">
        Appointment Booking Verification
      </h2>
      <p className="mt-2 text-sm text-slate-400">
        Secure ₹1 Payment Session
      </p>

      {orderId && (
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-950/80 px-3 py-1 text-xs text-slate-400 font-mono">
          <span>Order ID:</span>
          <span className="text-slate-300 font-semibold">{orderId}</span>
        </div>
      )}

      <div className="mt-8 py-4">
        {error ? (
          <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm text-rose-400 leading-normal">
            {error}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <RefreshCw className="h-6 w-6 animate-spin text-primary" />
            <p className="text-sm text-slate-300">{statusMsg}</p>
          </div>
        )}
      </div>

      <div className="mt-6 border-t border-slate-800 pt-6 flex items-center justify-center gap-2 text-xs text-slate-500">
        <ShieldCheck className="h-4 w-4 text-emerald-500" />
        <span>Secured by Cashfree Payments</span>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-4 font-sans text-slate-100 selection:bg-primary/30">
      {/* Background gradients for premium glassmorphism feel */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-40">
        <div className="absolute top-[20%] left-[20%] w-[30vw] h-[30vw] rounded-full bg-violet-600/10 blur-[120px]" />
        <div className="absolute bottom-[20%] right-[20%] w-[35vw] h-[35vw] rounded-full bg-emerald-600/10 blur-[130px]" />
      </div>

      <Suspense fallback={
        <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center backdrop-blur-md shadow-2xl">
          <div className="flex flex-col items-center gap-3">
            <RefreshCw className="h-6 w-6 animate-spin text-primary" />
            <p className="text-sm text-slate-300">Loading Checkout...</p>
          </div>
        </div>
      }>
        <CheckoutContent />
      </Suspense>
    </div>
  );
}
