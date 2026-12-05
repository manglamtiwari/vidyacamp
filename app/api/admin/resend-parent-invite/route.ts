
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY!;

export async function POST(request: NextRequest) {
    try {
        const authorization = request.headers.get("authorization");

        const token = authorization?.startsWith("Bearer ")
            ? authorization.slice(7)
            : null;

        if (!token) {
            return NextResponse.json(
                { error: "Authentication required." },
                { status: 401 }
            );
        }

        const body = await request.json();
        const studentId = body.studentId;

        if (typeof studentId !== "string" || !studentId.trim()) {
            return NextResponse.json(
                { error: "A valid student ID is required." },
                { status: 400 }
            );
        }

        const authClient = createClient(
            supabaseUrl,
            supabaseAnonKey,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                },
            }
        );

        const adminClient = createClient(
            supabaseUrl,
            supabaseSecretKey,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false,
                },
            }
        );

        // 1. Verify logged-in admin.
        const {
            data: { user },
            error: authError,
        } = await authClient.auth.getUser(token);

        if (authError || !user) {
            return NextResponse.json(
                { error: "Invalid or expired session." },
                { status: 401 }
            );
        }

        // 2. Verify active school admin membership.
        const { data: membership, error: membershipError } =
            await adminClient
                .from("school_users")
                .select("school_id")
                .eq("user_id", user.id)
                .eq("role", "admin")
                .eq("status", "active")
                .limit(1)
                .maybeSingle();

        if (membershipError || !membership) {
            return NextResponse.json(
                { error: "Active school admin access not found." },
                { status: 403 }
            );
        }

        const schoolId = membership.school_id;

        // 3. Get the student and saved parent email.
        const { data: student, error: studentError } =
            await adminClient
                .from("students")
                .select("id, school_id, parent_email, is_active")
                .eq("id", studentId)
                .eq("school_id", schoolId)
                .maybeSingle();

        if (studentError || !student) {
            return NextResponse.json(
                { error: "Student not found in your school." },
                { status: 404 }
            );
        }

        if (!student.is_active) {
            return NextResponse.json(
                { error: "Cannot send an invitation for an inactive student." },
                { status: 400 }
            );
        }

        const parentEmail = student.parent_email?.trim().toLowerCase();

        if (!parentEmail) {
            return NextResponse.json(
                { error: "Parent email is missing from the student record." },
                { status: 400 }
            );
        }

        // 4. Find the existing parent account.
        const { data: parent, error: parentError } =
            await adminClient
                .from("parent_accounts")
                .select("user_id, email, is_active, must_change_password")
                .eq("email", parentEmail)
                .maybeSingle();

        if (parentError) {
            throw parentError;
        }

        if (!parent) {
            return NextResponse.json(
                { error: "Parent account has not been generated yet." },
                { status: 404 }
            );
        }

        if (!parent.is_active) {
            return NextResponse.json(
                { error: "This parent account is inactive." },
                { status: 400 }
            );
        }

        if (!parent.must_change_password) {
            return NextResponse.json(
                {
                    error: "Parent has already completed password setup. Use Send Password Reset instead."
                },
                { status: 400 }
            );
        }

        // 5. Verify active parent membership in this school.
        const { data: parentMembership, error: parentMembershipError } =
            await adminClient
                .from("school_users")
                .select("id")
                .eq("school_id", schoolId)
                .eq("user_id", parent.user_id)
                .eq("role", "parent")
                .eq("status", "active")
                .maybeSingle();

        if (parentMembershipError) {
            throw parentMembershipError;
        }

        if (!parentMembership) {
            return NextResponse.json(
                { error: "Parent does not have an active membership in this school." },
                { status: 400 }
            );
        }

        // 6. Verify the active parent-student link.
        const { data: parentLink, error: linkError } =
            await adminClient
                .from("parent_student_links")
                .select("id")
                .eq("parent_user_id", parent.user_id)
                .eq("student_id", studentId)
                .eq("school_id", schoolId)
                .eq("status", "active")
                .maybeSingle();

        if (linkError) {
            throw linkError;
        }

        if (!parentLink) {
            return NextResponse.json(
                { error: "No active parent link exists for this student." },
                { status: 400 }
            );
        }

        // 7. Verify the Auth identity.
        const { data: authUser, error: authUserError } =
            await adminClient.auth.admin.getUserById(parent.user_id);

        if (
            authUserError ||
            !authUser.user ||
            authUser.user.email?.trim().toLowerCase() !== parentEmail
        ) {
            return NextResponse.json(
                { error: "Parent login identity could not be verified." },
                { status: 400 }
            );
        }

        // 8. Resend the initial password setup email.
        const origin =
            request.headers.get("origin") ||
            new URL(request.url).origin;

        const { error: emailError } =
            await adminClient.auth.resetPasswordForEmail(
                parentEmail,
                {
                    redirectTo: `${origin}/parent/auth/confirm`,
                }
            );

        if (emailError) {
            throw emailError;
        }

        return NextResponse.json({
            success: true,
            message: "Parent password setup email sent successfully.",
        });

    } catch (error) {
        console.error("Resend parent invitation failed:", error);

        return NextResponse.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Could not resend parent invitation.",
            },
            { status: 500 }
        );
    }
}
