"use client";

import { useState, Suspense } from "react";
import { auth } from "@/lib/firebase";
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from "firebase/auth";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppLogo } from "@/components/AppLogo";
import { supabase } from "@/lib/Supabase";
import { setStoredPortalMode } from "@/lib/portalTheme";
import { persistMemberSession } from "@/lib/memberSession";
import { membershipIdStringVariants } from "@/lib/candidateExamSchedule";
import { sanitizeMemberIdInput } from "@/lib/membershipId";

function LoginForm() {
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState("");

  const router = useRouter();
  const searchParams = useSearchParams();
  const justRegistered = searchParams.get("registered") === "1";

  const lookupMemberByMemberId = async (
    membershipId: string
  ): Promise<{
    email: string;
    membershipId: string;
    name: string | null;
  } | null> => {
    const trimmed = sanitizeMemberIdInput(membershipId);
    if (!trimmed) return null;

    try {
      const res = await fetch(
        `/api/member-profile?membershipId=${encodeURIComponent(trimmed)}`
      );
      const json = (await res.json().catch(() => ({}))) as {
        member?: {
          email?: string | null;
          membership_id?: string | number;
          name?: string | null;
        };
        error?: string;
      };
      if (res.ok && json.member?.email) {
        const email = String(json.member.email).trim().toLowerCase();
        if (email.includes("@")) {
          return {
            email,
            membershipId: String(json.member.membership_id).trim(),
            name: json.member.name?.trim() || null,
          };
        }
      }
    } catch (err) {
      console.warn("Login API lookup failed, trying client:", err);
    }

    const variants = membershipIdStringVariants(trimmed);

    for (const vid of variants) {
      const { data, error } = await supabase
        .from("memberinformation")
        .select("membership_id, email, name")
        .eq("membership_id", vid)
        .limit(1);

      if (error) {
        console.error("Supabase lookup error:", error);
        continue;
      }
      const row = data?.[0];
      if (!row?.email) continue;
      const email = String(row.email).trim().toLowerCase();
      if (email.includes("@")) {
        return {
          email,
          membershipId: String(row.membership_id).trim(),
          name: row.name?.trim() || null,
        };
      }
    }

    return null;
  };

  const handleLogin = async () => {
    setError("");
    if (isProcessing) return;

    const trimmedId = sanitizeMemberIdInput(userId);
    if (!trimmedId) {
      setError("Please enter your Member ID");
      return;
    }
    if (!password) {
      setError("Please enter your password");
      return;
    }

    setIsProcessing(true);
    setStoredPortalMode("standard");

    try {
      const lookup = await lookupMemberByMemberId(trimmedId);
      if (!lookup) {
        setError("Invalid Member ID – please use your ICTPI provided ID");
        return;
      }

      await signInWithEmailAndPassword(auth, lookup.email, password);
      persistMemberSession(lookup.membershipId, lookup.email, lookup.name);

      setUserId("");
      setPassword("");
      router.push("/dashboard");
      router.refresh();
    } catch (err: any) {
      const code = err.code;
      if (code === "auth/wrong-password") {
        setError("Incorrect password");
      } else if (code === "auth/user-not-found" || code === "auth/invalid-credential") {
        setError("Invalid credentials");
      } else if (code === "auth/too-many-requests") {
        setError("Too many attempts. Please try again later.");
      } else {
        setError("Login failed. Please check your connection and try again.");
        console.error("Login error:", err);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleForgotPassword = async () => {
    setResetError("");
    setResetMessage("");

    const trimmedId = sanitizeMemberIdInput(userId);
    if (!trimmedId) {
      setResetError("Please enter your Member ID first");
      return;
    }

    setIsProcessing(true);

    try {
      const lookup = await lookupMemberByMemberId(trimmedId);
      if (!lookup?.email) {
        setResetError("No registered email found for this Member ID");
        return;
      }

      await sendPasswordResetEmail(auth, lookup.email, {
        url: `${window.location.origin}/reset-password`,
      });

      setResetMessage("Password reset link sent to your registered email. Check spam/junk folder.");
      setTimeout(() => {
        setShowResetModal(false);
        setResetMessage("");
        setResetError("");
      }, 5000);
    } catch (err: any) {
      console.error("Reset error:", err);
      let message = err.message || "Failed to send reset email. Try again.";

      if (err.code === "auth/too-many-requests") {
        message = "Too many requests. Please wait a few minutes.";
      } else if (err.code === "auth/invalid-email") {
        message = "Invalid email format.";
      }

      setResetError(message);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-blue-50 px-4">
      <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md transform transition-all duration-300 hover:shadow-2xl">
        <div className="flex justify-center mb-6">
          <AppLogo variant="card" alt="ICTPI Logo" priority />
        </div>

        <p className="text-center text-black mb-8 text-md">
          Existing User Login 
        </p>

        {justRegistered && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-lg mb-6 text-sm">
            Registration request submitted. You will be notified once it is processed. You can sign in here when your member account is active.
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-6 text-sm">
            {error}
          </div>
        )}

        <div className="space-y-5">
          <input
            type="text"
            placeholder="Member ID"
            value={userId}
            onChange={(e) => setUserId(sanitizeMemberIdInput(e.target.value))}
            disabled={isProcessing}
            className="w-full px-4 py-3 border border-blue-200 rounded-lg bg-blue-50/60 focus:outline-none focus:ring-2 focus:ring-blue-400 text-gray-800 disabled:opacity-60"
            inputMode="numeric"
            autoComplete="username"
          />

          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isProcessing}
            className="w-full px-4 py-3 border border-blue-200 rounded-lg bg-blue-50/60 focus:outline-none focus:ring-2 focus:ring-blue-400 text-gray-800 disabled:opacity-60"
          />

          <button
            onClick={handleLogin}
            disabled={isProcessing || !userId.trim() || !password.trim()}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isProcessing ? "Processing..." : "Sign In"}
          </button>

          <div className="text-center space-y-3">
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              disabled={isProcessing}
              className="text-red-600 hover:text-red-800 text-sm font-medium underline-offset-2 hover:underline disabled:opacity-50"
            >
              Forgot Password?
            </button>
            <div className="border-t border-gray-100 pt-4">
              <Link
                href="/register"
                className="text-[#0a1f44] font-semibold text-sm hover:underline"
              >
                New User Login 
              </Link>
              <p className="text-center text-black mb-8 text-sm">
          For ICTPI users creating on LMS login for the first time .
        </p>
            </div>
          </div>
        </div>
      </div>

      {showResetModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl p-7 w-full max-w-md shadow-2xl">
            <h2 className="text-2xl font-bold text-blue-800 mb-5 text-center">
              Reset Password
            </h2>

            <p className="text-gray-600 text-sm mb-5 text-center">
              Enter your Member ID to receive a reset link
            </p>

            <input
              type="text"
              placeholder="Member ID"
              value={userId}
              onChange={(e) => setUserId(sanitizeMemberIdInput(e.target.value))}
              disabled={isProcessing}
              className="w-full px-4 py-3 border border-blue-200 rounded-lg bg-blue-50/60 focus:outline-none focus:ring-2 focus:ring-blue-400 mb-5"
              inputMode="numeric"
              autoComplete="username"
            />

            {resetError && (
              <p className="text-red-600 text-sm mb-4 text-center">{resetError}</p>
            )}
            {resetMessage && (
              <p className="text-green-600 text-sm mb-4 text-center font-medium">
                {resetMessage}
              </p>
            )}

            <div className="flex justify-end gap-4">
              <button
                type="button"
                onClick={() => {
                  setShowResetModal(false);
                  setResetError("");
                  setResetMessage("");
                }}
                disabled={isProcessing}
                className="px-5 py-2.5 text-gray-700 hover:bg-gray-100 rounded-lg transition"
              >
                Cancel
              </button>

              <button
                onClick={handleForgotPassword}
                disabled={isProcessing || !userId.trim()}
                className="bg-blue-600 text-white px-6 py-2.5 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition"
              >
                {isProcessing ? "Sending..." : "Send Reset Link"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-blue-50">
          <p className="text-gray-600">Loading…</p>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
