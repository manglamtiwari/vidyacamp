
// "use client";

// import { useEffect, useState } from "react";
// import { useRouter } from "next/navigation";
// import { createClient } from "@/lib/supabase/client";

// export default function ParentConfirmPage() {
//     const router = useRouter();
//     const [message, setMessage] = useState(
//         "Verifying your parent password setup link..."
//     );

//     useEffect(() => {
//         let active = true;

//         async function confirmParentSetup() {
//             const hash = window.location.hash.substring(1);
//             const params = new URLSearchParams(hash);

//             const accessToken = params.get("access_token");
//             const refreshToken = params.get("refresh_token");
//             const error = params.get("error");

//             if (error || !accessToken || !refreshToken) {
//                 if (active) {
//                     setMessage(
//                         "This password setup link is invalid or has expired. Please contact your school administrator."
//                     );
//                 }
//                 return;
//             }

//             const supabase = createClient();

//             const { error: sessionError } =
//                 await supabase.auth.setSession({
//                     access_token: accessToken,
//                     refresh_token: refreshToken,
//                 });

//             if (sessionError) {
//                 console.error(
//                     "Parent invitation session error:",
//                     sessionError
//                 );

//                 if (active) {
//                     setMessage(
//                         "This password setup link is invalid or has expired. Please request a new link."
//                     );
//                 }
//                 return;
//             }

//             if (active) {
//                 router.replace("/parent/change-password");
//             }
//         }

//         confirmParentSetup();

//         return () => {
//             active = false;
//         };
//     }, [router]);

//     return (
//         <div className="min-h-screen flex items-center justify-center bg-emerald-50 px-4">
//             <div className="w-full max-w-md bg-white rounded-xl shadow-sm p-8">
//                 <h1 className="text-2xl font-bold text-gray-800 text-center">
//                     Parent Password Setup
//                 </h1>

//                 <p className="text-gray-500 mt-4 text-center">
//                     {message}
//                 </p>

//                 <div className="mt-6 text-center">
//                     <span className="text-sm text-gray-400">
//                         Please wait...
//                     </span>
//                 </div>
//             </div>
//         </div>
//     );
// }






"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ParentConfirmPage() {
    const router = useRouter();
    const [message, setMessage] = useState(
        "Verifying your parent password link..."
    );

    useEffect(() => {
        let active = true;

        async function confirmParentSetup() {
            try {
                const hash = window.location.hash.substring(1);
                const params = new URLSearchParams(hash);

                const accessToken = params.get("access_token");
                const refreshToken = params.get("refresh_token");
                const error = params.get("error");

                if (error || !accessToken || !refreshToken) {
                    throw new Error(
                        "This password link is invalid or has expired. Please request a new link."
                    );
                }

                const supabase = createClient();

                const { error: sessionError } =
                    await supabase.auth.setSession({
                        access_token: accessToken,
                        refresh_token: refreshToken,
                    });

                if (sessionError) {
                    throw sessionError;
                }

                // Check whether this is initial setup or password reset.
                const response = await fetch(
                    "/api/auth/parent/change-password-complete",
                    {
                        method: "GET",
                        headers: {
                            Authorization: `Bearer ${accessToken}`,
                        },
                        cache: "no-store",
                    }
                );

                const result = await response.json();

                if (!response.ok) {
                    throw new Error(
                        result.error || "Could not verify parent account."
                    );
                }

                if (!active) return;

                if (result.mustChangePassword) {
                    router.replace("/parent/change-password");
                } else {
                    router.replace("/parent/reset-password");
                }

            } catch (error) {
                console.error(
                    "Parent password link verification failed:",
                    error
                );

                if (active) {
                    setMessage(
                        error instanceof Error
                            ? error.message
                            : "This password link is invalid or has expired."
                    );
                }
            }
        }

        confirmParentSetup();

        return () => {
            active = false;
        };
    }, [router]);

    return (
        <div className="min-h-screen flex items-center justify-center bg-emerald-50 px-4">
            <div className="w-full max-w-md bg-white rounded-xl shadow-sm p-8">
                <h1 className="text-2xl font-bold text-gray-800 text-center">
                    Parent Password Verification
                </h1>

                <p className="text-gray-500 mt-4 text-center">
                    {message}
                </p>

                <div className="mt-6 text-center">
                    <span className="text-sm text-gray-400">
                        Please wait...
                    </span>
                </div>
            </div>
        </div>
    );
}
