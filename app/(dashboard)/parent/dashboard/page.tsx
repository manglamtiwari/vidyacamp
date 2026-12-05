
"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { getUserRole } from "@/lib/getUserRole";

interface ParentChild {
    id: string;
    name: string;
    admissionNo: string;
    rollNumber: string | null;
    className: string | null;
    sectionName: string | null;
    photoUrl: string | null;
    relationship: string;
    isPrimary: boolean;
    schoolId: string;
}

export default function ParentDashboardPage() {
    const router = useRouter();

    const [isCheckingAccess, setIsCheckingAccess] = useState(true);
    const [hasAccess, setHasAccess] = useState(false);
    const [children, setChildren] = useState<ParentChild[]>([]);
    const [parentName, setParentName] = useState("");
    const [error, setError] = useState("");
    const [isLoadingChildren, setIsLoadingChildren] = useState(false);

    useEffect(() => {
        let isMounted = true;

        async function checkAccess() {
            try {
                const role = await getUserRole();

                if (!role) {
                    router.replace("/login");
                    return;
                }

                if (role !== "parent") {
                    router.replace(`/${role}/dashboard`);
                    return;
                }

                const supabase = createClient();

                const {
                    data: { session },
                } = await supabase.auth.getSession();

                if (!session?.access_token) {
                    router.replace("/login");
                    return;
                }

                // Verify parent password setup.
                const accessResponse = await fetch(
                    "/api/auth/parent/change-password-complete",
                    {
                        method: "GET",
                        headers: {
                            Authorization: `Bearer ${session.access_token}`,
                        },
                        cache: "no-store",
                    }
                );

                const accessResult = await accessResponse.json();

                if (!accessResponse.ok) {
                    router.replace("/login");
                    return;
                }

                if (accessResult.mustChangePassword) {
                    router.replace("/parent/change-password");
                    return;
                }

                if (!isMounted) return;

                setHasAccess(true);
                setIsLoadingChildren(true);

                // Fetch children linked to this parent.
                const childrenResponse = await fetch(
                    "/api/parent/children",
                    {
                        method: "GET",
                        headers: {
                            Authorization: `Bearer ${session.access_token}`,
                        },
                        cache: "no-store",
                    }
                );

                const childrenResult = await childrenResponse.json();

                if (!childrenResponse.ok) {
                    throw new Error(
                        childrenResult.error ||
                        "Unable to load linked children."
                    );
                }

                if (!isMounted) return;

                setParentName(childrenResult.parentName || "Parent");
                setChildren(childrenResult.children || []);

            } catch (err) {
                console.error("Parent dashboard error:", err);

                if (isMounted) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load your dashboard."
                    );
                }
            } finally {
                if (isMounted) {
                    setIsCheckingAccess(false);
                    setIsLoadingChildren(false);
                }
            }
        }

        checkAccess();

        return () => {
            isMounted = false;
        };
    }, [router]);

    if (isCheckingAccess) {
        return (
            <div className="bg-white rounded-xl shadow-sm p-10 text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto"></div>

                <p className="text-gray-500 mt-4">
                    Checking access...
                </p>
            </div>
        );
    }

    if (!hasAccess) {
        return (
            <div className="bg-white rounded-xl shadow-sm p-6">
                <p className="text-red-600">
                    {error || "Redirecting..."}
                </p>
            </div>
        );
    }

    return (
        <div>
            <h1 className="text-3xl font-bold">
                Parent Dashboard
            </h1>

            <p className="text-gray-600 mt-1">
                View your children's school information from here.
            </p>

            <div className="mt-8 bg-white rounded-xl shadow-sm p-6">
                <h2 className="text-xl font-semibold text-gray-800">
                    Welcome, {parentName}
                </h2>

                <p className="text-gray-500 mt-2">
                    You can view the school information of your linked children here.
                </p>
            </div>

            <div className="mt-8">
                <h2 className="text-2xl font-semibold text-gray-800 mb-4">
                    My Children
                </h2>

                {isLoadingChildren ? (
                    <p className="text-gray-500">
                        Loading children...
                    </p>
                ) : error ? (
                    <div className="bg-white rounded-xl shadow-sm p-6">
                        <p className="text-red-600">{error}</p>
                    </div>
                ) : children.length === 0 ? (
                    <div className="bg-white rounded-xl shadow-sm p-6">
                        <p className="text-gray-600">
                            No children are currently linked to your parent account.
                        </p>
                        <p className="text-gray-500 text-sm mt-2">
                            Please contact your school administrator.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {children.map((child) => (
                            <div
                                key={child.id}
                                className="bg-white rounded-xl shadow-sm p-6 border border-gray-100"
                            >
                                <h3 className="text-xl font-semibold text-gray-800">
                                    {child.name}
                                </h3>

                                <div className="mt-4 space-y-2 text-sm">
                                    <p className="text-gray-600">
                                        <span className="font-medium">
                                            Admission No:
                                        </span>{" "}
                                        {child.admissionNo}
                                    </p>

                                    <p className="text-gray-600">
                                        <span className="font-medium">
                                            Roll Number:
                                        </span>{" "}
                                        {child.rollNumber || "Not assigned"}
                                    </p>

                                    <p className="text-gray-600">
                                        <span className="font-medium">
                                            Class:
                                        </span>{" "}
                                        {child.className || "Not assigned"}
                                    </p>

                                    <p className="text-gray-600">
                                        <span className="font-medium">
                                            Section:
                                        </span>{" "}
                                        {child.sectionName || "Not assigned"}
                                    </p>

                                    <p className="text-gray-600">
                                        <span className="font-medium">
                                            Relationship:
                                        </span>{" "}
                                        {child.relationship}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
