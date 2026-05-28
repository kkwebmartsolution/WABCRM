"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, XCircle, RefreshCw, AlertCircle, Home, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

function CallbackContent() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get("order_id");
  
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<"SUCCESS" | "FAILED" | "PENDING" | "ERROR">("PENDING");
  const [errorMessage, setErrorMessage] = useState("");
  const [retrySessionId, setRetrySessionId] = useState<string | null>(null);

  const verifyPayment = async () => {
    if (!orderId) {
      setStatus("ERROR");
      setErrorMessage("No order reference provided in redirect.");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`/api/payments/cashfree/verify?order_id=${orderId}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Verification request failed");
      }

      if (data.status === "PAID") {
        setStatus("SUCCESS");
      } else {
        setStatus("FAILED");
        setRetrySessionId(data.payment_session_id || null);
      }
    } catch (err: any) {
      console.error("Verification failed:", err);
      setStatus("ERROR");
      setErrorMessage(err.message || "An error occurred while verifying the payment.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    verifyPayment();
  }, [orderId]);

  if (loading) {
    return (
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center backdrop-blur-md shadow-2xl">
        <RefreshCw className="mx-auto h-10 w-10 animate-spin text-primary" />
        <h3 className="mt-4 text-lg font-semibold text-white">Verifying Payment</h3>
        <p className="mt-2 text-sm text-slate-400">
          Communicating with Cashfree secure gateway...
        </p>
      </div>
    );
  }

  return (
    <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center backdrop-blur-md shadow-2xl">
      {status === "SUCCESS" && (
        <div className="space-y-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-400">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <div className="space-y-2">
            <h3 className="text-xl font-bold text-white">Verification Successful</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Your appointment booking has been successfully confirmed. A confirmation message with details has been sent to your WhatsApp number.
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-xs text-slate-400 font-mono space-y-1">
            <div className="flex justify-between">
              <span>Order Reference:</span>
              <span className="text-slate-200 font-semibold">{orderId}</span>
            </div>
            <div className="flex justify-between">
              <span>Verification Status:</span>
              <span className="text-emerald-400 font-semibold">Verified Paid</span>
            </div>
          </div>
          <div className="pt-2">
            <p className="text-xs text-slate-500">You can safely close this browser tab now.</p>
          </div>
        </div>
      )}

      {status === "FAILED" && (
        <div className="space-y-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-500/10 text-rose-400">
            <XCircle className="h-10 w-10" />
          </div>
          <div className="space-y-2">
            <h3 className="text-xl font-bold text-white">Payment Unsuccessful</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              The verification payment failed, was cancelled, or is still pending. We cannot confirm your booking without the verification fee.
            </p>
          </div>

          {retrySessionId ? (
            <Button
              onClick={() => {
                window.location.href = `/payments/checkout?sessionId=${retrySessionId}&orderId=${orderId}`;
              }}
              className="w-full bg-primary hover:bg-primary/95 text-white font-medium py-2.5 rounded-xl shadow-lg shadow-primary/20"
            >
              Retry Payment (₹1)
            </Button>
          ) : (
            <Button
              onClick={verifyPayment}
              className="w-full bg-slate-800 hover:bg-slate-700 text-white font-medium py-2.5 rounded-xl border border-slate-700"
            >
              Check Status Again
            </Button>
          )}
        </div>
      )}

      {status === "ERROR" && (
        <div className="space-y-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-500/10 text-amber-400">
            <AlertCircle className="h-10 w-10" />
          </div>
          <div className="space-y-2">
            <h3 className="text-xl font-bold text-white">Verification Error</h3>
            <p className="text-sm text-rose-400/90 leading-relaxed font-medium">
              {errorMessage}
            </p>
          </div>
          <Button
            onClick={() => {
              window.location.href = "/";
            }}
            variant="outline"
            className="w-full border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-900 rounded-xl"
          >
            <Home className="mr-2 h-4 w-4" />
            Back to Dashboard
          </Button>
        </div>
      )}

      <div className="mt-8 border-t border-slate-800 pt-6 flex items-center justify-center gap-2 text-xs text-slate-500">
        <ShieldCheck className="h-4 w-4 text-emerald-500" />
        <span>Cashfree Secure Verification System</span>
      </div>
    </div>
  );
}

export default function CallbackPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-4 font-sans text-slate-100 selection:bg-primary/30">
      {/* Background gradients for premium glassmorphism feel */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-40">
        <div className="absolute top-[20%] left-[20%] w-[30vw] h-[30vw] rounded-full bg-violet-600/10 blur-[120px]" />
        <div className="absolute bottom-[20%] right-[20%] w-[35vw] h-[35vw] rounded-full bg-emerald-600/10 blur-[130px]" />
      </div>

      <Suspense fallback={
        <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center backdrop-blur-md shadow-2xl">
          <RefreshCw className="mx-auto h-10 w-10 animate-spin text-primary" />
          <h3 className="mt-4 text-lg font-semibold text-white">Loading Verification...</h3>
        </div>
      }>
        <CallbackContent />
      </Suspense>
    </div>
  );
}
