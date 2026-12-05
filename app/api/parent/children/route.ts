
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function createAdminClient() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secretKey = process.env.SUPABASE_SECRET_KEY;

    if (!supabaseUrl || !secretKey) {
        throw new Error("Missing Supabase environment variables.");
    }

    return createClient(supabaseUrl, secretKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false,
        },
    });
}

export async function GET(request: NextRequest) {
    try {
        const authorization = request.headers.get("authorization");

        if (!authorization?.startsWith("Bearer ")) {
            return NextResponse.json(
                { error: "Authorization token is required." },
                { status: 401 }
            );
        }

        const token = authorization.substring(7).trim();

        if (!token) {
            return NextResponse.json(
                { error: "Invalid authorization token." },
                { status: 401 }
            );
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (!supabaseUrl || !anonKey) {
            throw new Error("Missing Supabase environment variables.");
        }

        // Verify authenticated parent.
        const authClient = createClient(supabaseUrl, anonKey, {
            auth: {
                autoRefreshToken: false,
                persistSession: false,
            },
        });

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

        const adminClient = createAdminClient();

        // Verify active parent membership.
        const { data: membership, error: membershipError } =
            await adminClient
                .from("school_users")
                .select("id")
                .eq("user_id", user.id)
                .eq("role", "parent")
                .eq("status", "active")
                .limit(1)
                .maybeSingle();

        if (membershipError) {
            console.error("Parent membership error:", membershipError);

            return NextResponse.json(
                { error: "Unable to verify parent access." },
                { status: 500 }
            );
        }

        if (!membership) {
            return NextResponse.json(
                { error: "Active parent membership not found." },
                { status: 403 }
            );
        }

        // Verify parent account.
        const { data: parentAccount, error: parentError } =
            await adminClient
                .from("parent_accounts")
                .select("id, full_name, is_active, must_change_password")
                .eq("user_id", user.id)
                .maybeSingle();

        if (parentError) {
            console.error("Parent account error:", parentError);

            return NextResponse.json(
                { error: "Unable to load parent account." },
                { status: 500 }
            );
        }

        if (!parentAccount || !parentAccount.is_active) {
            return NextResponse.json(
                { error: "Parent account is inactive." },
                { status: 403 }
            );
        }

        if (parentAccount.must_change_password) {
            return NextResponse.json(
                { error: "Please change your temporary password first." },
                { status: 403 }
            );
        }

        // Get active links belonging only to this parent.
        const { data: links, error: linksError } =
            await adminClient
                .from("parent_student_links")
                .select(
                    "student_id, school_id, relationship, is_primary"
                )
                .eq("parent_user_id", user.id)
                .eq("status", "active");

        if (linksError) {
            console.error("Parent-child links error:", linksError);

            return NextResponse.json(
                { error: "Unable to load linked children." },
                { status: 500 }
            );
        }

        if (!links || links.length === 0) {
            return NextResponse.json({
                parentName: parentAccount.full_name,
                children: [],
            });
        }

        const children = [];

        // Load each linked child and verify school ownership.
        for (const link of links) {
            const { data: student, error: studentError } =
                await adminClient
                    .from("students")
                    .select(
                        "id, name, admission_no, roll_number, class_id, section_id, photo_url"
                    )
                    .eq("id", link.student_id)
                    .eq("school_id", link.school_id)
                    .eq("is_active", true)
                    .maybeSingle();

            if (studentError) {
                console.error("Student lookup error:", studentError);
                continue;
            }

            if (!student) continue;

            let className: string | null = null;
            let sectionName: string | null = null;

            if (student.class_id) {
                const { data: classData } = await adminClient
                    .from("classes")
                    .select("name")
                    .eq("id", student.class_id)
                    .eq("school_id", link.school_id)
                    .maybeSingle();

                className = classData?.name ?? null;
            }

            if (student.section_id) {
                const { data: sectionData } = await adminClient
                    .from("sections")
                    .select("name")
                    .eq("id", student.section_id)
                    .eq("school_id", link.school_id)
                    .maybeSingle();

                sectionName = sectionData?.name ?? null;
            }

            children.push({
                id: student.id,
                name: student.name,
                admissionNo: student.admission_no,
                rollNumber: student.roll_number,
                className,
                sectionName,
                photoUrl: student.photo_url,
                relationship: link.relationship,
                isPrimary: link.is_primary,
                schoolId: link.school_id,
            });
        }

        return NextResponse.json({
            parentName: parentAccount.full_name,
            children,
        });

    } catch (error) {
        console.error("Parent children API error:", error);

        return NextResponse.json(
            { error: "Internal server error." },
            { status: 500 }
        );
    }
}
