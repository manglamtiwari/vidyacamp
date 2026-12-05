
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ParentResetPasswordPage() {
    const router = useRouter();
    const supabase = createClient();

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError("");

        if (password.length < 8) {
            setError("Password must contain at least 8 characters.");
            return;
        }

        if (
            !/[A-Z]/.test(password) ||
            !/[a-z]/.test(password) ||
            !/[0-9]/.test(password) ||
            !/[^A-Za-z0-9]/.test(password)
        ) {
            setError(
                "Password must include uppercase, lowercase, number and special character."
            );
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        setIsSubmitting(true);

        try {
            const {
                data: { session },
                error: sessionError,
            } = await supabase.auth.getSession();

            if (sessionError || !session?.access_token) {
                throw new Error(
                    "Your reset link is invalid or expired. Please request a new password reset email."
                );
            }

            const { error: passwordError } =
                await supabase.auth.updateUser({
                    password,
                });

            if (passwordError) {
                throw passwordError;
            }

            // Parent is already an established account.
            // Do not modify must_change_password here.

            await supabase.auth.signOut();

            router.replace("/login");

        } catch (err) {
            console.error("Parent password reset failed:", err);

            setError(
                err instanceof Error
                    ? err.message
                    : "Could not reset your password."
            );
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-emerald-50 px-4">
            <div className="bg-white rounded-xl shadow-sm p-8 w-full max-w-md">
                <h1 className="text-2xl font-bold text-gray-800">
                    Reset Your Password
                </h1>

                <p className="text-gray-500 mt-2 mb-6">
                    Create a new password for your parent account.
                </p>

                <form onSubmit={handleSubmit}>
                    <label className="block text-sm font-medium mb-2">
                        New Password
                    </label>

                    <input
                        type="password"
                        className="w-full border rounded-md p-3 mb-4"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        disabled={isSubmitting}
                    />

                    <label className="block text-sm font-medium mb-2">
                        Confirm New Password
                    </label>

                    <input
                        type="password"
                        className="w-full border rounded-md p-3 mb-4"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        disabled={isSubmitting}
                    />

                    {error && (
                        <p className="text-red-600 text-sm mb-4">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full bg-emerald-600 text-white py-3 rounded-md hover:bg-emerald-700 disabled:opacity-50"
                    >
                        {isSubmitting
                            ? "Updating..."
                            : "Reset Password"}
                    </button>
                </form>
            </div>
        </div>
    );
}
