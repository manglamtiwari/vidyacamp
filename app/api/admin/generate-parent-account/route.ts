
// import { NextRequest, NextResponse } from "next/server";
// import { createClient, type SupabaseClient } from "@supabase/supabase-js";
// // import crypto from "crypto";

// const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
// const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
// const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY!;

// type ParentProvisionResult = {
//     studentId: string;
//     studentName: string;
//     success: boolean;
//     accountCreated?: boolean;
//     credentials?: {
//         setupEmailSent?: boolean;
//     };
//     error?: string;
// };

// async function findParentAccountByEmail(
//     adminClient: SupabaseClient<any, "public", any>,
//     email: string
// ) {
//     // Retry briefly because another request may still be saving the profile.
//     for (let attempt = 0; attempt < 5; attempt++) {
//         const { data, error } = await adminClient
//             .from("parent_accounts")
//             .select("id, user_id, full_name, email, is_active")
//             .eq("email", email)
//             .maybeSingle();

//         if (error) throw error;

//         if (data) return data;

//         if (attempt < 4) {
//             await new Promise((resolve) => setTimeout(resolve, 200));
//         }
//     }

//     return null;
// }

// async function provisionParentAccount(
//     adminClient: SupabaseClient<any, "public", any>,
//     studentId: string,
//     schoolId: string,
//     origin: string
// ): Promise<ParentProvisionResult> {
//     let createdAuthUserId: string | null = null;
//     let createdMembershipId: string | null = null;
//     let studentName = "";

//     try {
//         // 1. Fetch student and saved parent information.
//         const { data: student, error: studentError } = await adminClient
//             .from("students")
//             .select(`
//                 id,
//                 school_id,
//                 name,
//                 is_active,
//                 parent_name,
//                 parent_email,
//                 parent_phone,
//                 parent_relationship
//             `)
//             .eq("id", studentId)
//             .eq("school_id", schoolId)
//             .maybeSingle();

//         if (studentError || !student) {
//             throw new Error("Student not found in your school.");
//         }

//         studentName = student.name;

//         if (!student.is_active) {
//             throw new Error("Cannot create a parent account for an inactive student.");
//         }

//         // 2. Validate saved parent information.
//         const parentName = student.parent_name?.trim();
//         const parentEmail = student.parent_email?.trim().toLowerCase();
//         const parentPhone = student.parent_phone?.trim() || null;
//         const relationship = student.parent_relationship;

//         if (!parentName) {
//             throw new Error("Parent name is missing. Update the student record first.");
//         }

//         if (!parentEmail) {
//             throw new Error("Parent email is missing. Update the student record first.");
//         }

//         if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) {
//             throw new Error("Parent email address is invalid.");
//         }

//         if (!["father", "mother", "guardian"].includes(relationship)) {
//             throw new Error("Please select a valid parent relationship.");
//         }


//         // 3. Check whether a parent account already exists.
//         const existingParent = await findParentAccountByEmail(
//             adminClient,
//             parentEmail
//         );

//         let parentUserId: string;
//         let accountCreated = false;
//         let temporaryPassword: string | undefined;

//         if (existingParent) {
//             if (!existingParent.is_active) {
//                 throw new Error("This parent account is inactive. Contact the administrator.");
//             }

//             parentUserId = existingParent.user_id;

//             // Verify that the existing Auth user still exists.
//             const { data: authUser, error: authUserError } =
//                 await adminClient.auth.admin.getUserById(parentUserId);

//             if (authUserError || !authUser.user) {
//                 throw new Error("The existing parent login account could not be verified.");
//             }

//         } else {
//             // 4. Try to create a new parent Auth account.
//             temporaryPassword =
//                 crypto.randomBytes(12).toString("base64url") + "A1!";

//             // const { data: authData, error: authError } =
//             //     await adminClient.auth.admin.createUser({
//             //         email: parentEmail,
//             //         password: temporaryPassword,
//             //         email_confirm: true,
//             //         user_metadata: {
//             //             role: "parent",
//             //             must_change_password: true,
//             //         },
//             //     });

//             if (authError || !authData.user) {
//                 // Another request may have created this parent account.
//                 const racedParent = await findParentAccountByEmail(
//                     adminClient,
//                     parentEmail
//                 );

//                 if (!racedParent) {
//                     throw new Error(
//                         authError?.message ||
//                         "Could not create the parent login account."
//                     );
//                 }

//                 if (!racedParent.is_active) {
//                     throw new Error(
//                         "This parent account is inactive. Contact the administrator."
//                     );
//                 }

//                 // Verify the Auth identity before reusing it.
//                 const { data: existingAuthUser, error: existingAuthError } =
//                     await adminClient.auth.admin.getUserById(
//                         racedParent.user_id
//                     );

//                 if (existingAuthError || !existingAuthUser.user) {
//                     throw new Error(
//                         "The existing parent login account could not be verified."
//                     );
//                 }

//                 parentUserId = racedParent.user_id;
//                 temporaryPassword = undefined;
//                 accountCreated = false;
//             } else {
//                 createdAuthUserId = authData.user.id;
//                 parentUserId = authData.user.id;

//                 // 5. Save parent profile.
//                 const { error: profileError } = await adminClient
//                     .from("parent_accounts")
//                     .insert({
//                         user_id: parentUserId,
//                         full_name: parentName,
//                         email: parentEmail,
//                         phone: parentPhone,
//                         is_active: true,
//                         must_change_password: true,
//                     });

//                 if (profileError) throw profileError;

//                 accountCreated = true;
//             }
//         }

//         // 6. Check school membership.
//         const { data: existingMembership, error: membershipLookupError } =
//             await adminClient
//                 .from("school_users")
//                 .select("id, role, status")
//                 .eq("school_id", schoolId)
//                 .eq("user_id", parentUserId)
//                 .maybeSingle();

//         if (membershipLookupError) throw membershipLookupError;

//         if (existingMembership) {
//             if (existingMembership.role !== "parent") {
//                 throw new Error(
//                     "This user already has a different role in this school. Manual review is required."
//                 );
//             }

//             if (existingMembership.status !== "active") {
//                 throw new Error(
//                     "This parent's school membership is inactive. Please ask the school administrator to reactivate it before generating the account."
//                 );
//             }

//         } else {
//             const { data: membership, error: membershipError } =
//                 await adminClient
//                     .from("school_users")
//                     .insert({
//                         school_id: schoolId,
//                         user_id: parentUserId,
//                         role: "parent",
//                         status: "active",
//                     })
//                     .select("id")
//                     .single();

//             if (membershipError) {
//                 // Another request may have created this membership simultaneously.
//                 if (membershipError.code !== "23505") {
//                     throw membershipError;
//                 }

//                 const {
//                     data: racedMembership,
//                     error: racedMembershipError,
//                 } = await adminClient
//                     .from("school_users")
//                     .select("id, role, status")
//                     .eq("school_id", schoolId)
//                     .eq("user_id", parentUserId)
//                     .maybeSingle();

//                 if (racedMembershipError) throw racedMembershipError;

//                 if (!racedMembership) {
//                     throw membershipError;
//                 }

//                 if (racedMembership.role !== "parent") {
//                     throw new Error(
//                         "This user already has a different role in this school. Manual review is required."
//                     );
//                 }

//                 if (racedMembership.status !== "active") {
//                     throw new Error(
//                         "This parent's school membership is inactive. Please ask the school administrator to reactivate it before generating the account."
//                     );
//                 }
//             } else if (!membership) {
//                 throw new Error("Could not create parent school membership.");
//             } else {
//                 createdMembershipId = membership.id;
//             }
//         }

//         // 7. Check whether the parent is already linked to this student.
//         const { data: existingLink, error: linkLookupError } = await adminClient
//             .from("parent_student_links")
//             .select("id, relationship, status")
//             .eq("parent_user_id", parentUserId)
//             .eq("student_id", studentId)
//             .maybeSingle();

//         if (linkLookupError) throw linkLookupError;

//         if (existingLink) {
//             if (
//                 existingLink.relationship !== relationship ||
//                 existingLink.status !== "active"
//             ) {
//                 throw new Error(
//                     "This parent is already linked to the student with a different relationship or inactive status. Please review the existing link."
//                 );
//             }

//             // Existing active link is already correct. Do not overwrite it.
//         } else {

//             const { error: linkError } = await adminClient
//                 .from("parent_student_links")
//                 .insert({
//                     parent_user_id: parentUserId,
//                     student_id: studentId,
//                     school_id: schoolId,
//                     relationship,
//                     is_primary: true,
//                     status: "active",
//                 });

//             if (linkError) {
//                 // Another request may have created this link simultaneously.
//                 if (linkError.code !== "23505") {
//                     throw linkError;
//                 }

//                 const { data: racedLink, error: racedLinkError } = await adminClient
//                     .from("parent_student_links")
//                     .select("relationship, status")
//                     .eq("parent_user_id", parentUserId)
//                     .eq("student_id", studentId)
//                     .maybeSingle();

//                 if (racedLinkError) throw racedLinkError;

//                 if (
//                     !racedLink ||
//                     racedLink.relationship !== relationship ||
//                     racedLink.status !== "active"
//                 ) {
//                     throw new Error(
//                         "The parent-student link already exists with a different relationship or inactive status. Please review it."
//                     );
//                 }
//             }

//         }

//         let setupEmailSent = false;

//         if (accountCreated) {
//             const { error: emailError } =
//                 await adminClient.auth.resetPasswordForEmail(parentEmail, {
//                     redirectTo: `${origin}/parent/auth/confirm`,
//                 });

//             if (emailError) {
//                 throw new Error(
//                     emailError.message || "Could not send the parent setup email."
//                 );
//             }

//             setupEmailSent = true;
//         }

//         return {
//             studentId,
//             studentName,
//             success: true,
//             accountCreated,
//             ...(accountCreated && temporaryPassword
//                 ? {
//                     credentials: {
//                         email: parentEmail,
//                         temporaryPassword,
//                     },
//                 }
//                 : {}),
//         };
//     } catch (error) {
//         console.error(
//             `Parent account generation failed for ${studentId}:`,
//             error
//         );

//         // Remove a membership created during this failed request.
//         if (createdMembershipId) {
//             await adminClient
//                 .from("school_users")
//                 .delete()
//                 .eq("id", createdMembershipId);
//         }

//         // Deleting a newly created Auth user cascades its related records.
//         if (createdAuthUserId) {
//             const { error: cleanupError } =
//                 await adminClient.auth.admin.deleteUser(createdAuthUserId);

//             if (cleanupError) {
//                 console.error("Parent account cleanup failed:", cleanupError);
//             }
//         }

//         return {
//             studentId,
//             studentName,
//             success: false,
//             error:
//                 error instanceof Error
//                     ? error.message
//                     : "Parent account could not be created.",
//         };
//     }
// }

// export async function POST(request: NextRequest) {
//     const authorization = request.headers.get("authorization");

//     const token = authorization?.startsWith("Bearer ")
//         ? authorization.slice(7)
//         : null;

//     if (!token) {
//         return NextResponse.json(
//             { error: "Authentication required." },
//             { status: 401 }
//         );
//     }

//     const authClient = createClient(supabaseUrl, supabaseAnonKey, {
//         auth: {
//             persistSession: false,
//             autoRefreshToken: false,
//         },
//     });

//     const adminClient = createClient(supabaseUrl, supabaseSecretKey, {
//         auth: {
//             persistSession: false,
//             autoRefreshToken: false,
//         },
//     });

//     try {
//         const body = await request.json();

//         // Support individual and bulk requests.
//         const isBulkRequest = Array.isArray(body.studentIds);

//         const studentIds: string[] = isBulkRequest
//             ? [
//                 ...new Set(
//                     body.studentIds.filter(
//                         (id: unknown): id is string =>
//                             typeof id === "string" &&
//                             id.trim().length > 0
//                     )
//                 ),
//             ]
//             : typeof body.studentId === "string"
//                 ? [body.studentId]
//                 : [];

//         if (studentIds.length === 0) {
//             return NextResponse.json(
//                 { error: "At least one valid student ID is required." },
//                 { status: 400 }
//             );
//         }

//         if (studentIds.length > 100) {
//             return NextResponse.json(
//                 { error: "You can generate parent accounts for up to 100 students at a time." },
//                 { status: 400 }
//             );
//         }

//         // Verify logged-in user.
//         const {
//             data: { user },
//             error: authError,
//         } = await authClient.auth.getUser(token);

//         if (authError || !user) {
//             return NextResponse.json(
//                 { error: "Invalid or expired session." },
//                 { status: 401 }
//             );
//         }

//         // Verify active admin membership.
//         const { data: membership, error: membershipError } =
//             await adminClient
//                 .from("school_users")
//                 .select("school_id")
//                 .eq("user_id", user.id)
//                 .eq("role", "admin")
//                 .eq("status", "active")
//                 .limit(1)
//                 .maybeSingle();

//         if (membershipError || !membership) {
//             return NextResponse.json(
//                 { error: "Active school admin access not found." },
//                 { status: 403 }
//             );
//         }

//         const schoolId = membership.school_id;

//         // Process separately so one failure does not stop other students.
//         const results: ParentProvisionResult[] = [];

//         for (const studentId of studentIds) {
//             const origin =
//                 request.headers.get("origin") || new URL(request.url).origin;
//             const result = await provisionParentAccount(
//                 adminClient,
//                 studentId,
//                 schoolId,
//                 origin
//             );

//             results.push(result);
//         }

//         // Preserve a simple response for individual requests.
//         if (!isBulkRequest) {
//             const result = results[0];

//             if (!result.success) {
//                 return NextResponse.json(
//                     { error: result.error },
//                     { status: 400 }
//                 );
//             }

//             return NextResponse.json({
//                 success: true,
//                 message: result.accountCreated
//                     ? "Parent account created. Setup email sent successfully."
//                     : "Existing parent account linked successfully.",
//                 studentName: result.studentName,
//                 accountCreated: result.accountCreated,
//                 setupEmailSent: result.setupEmailSent ?? false,
//             });
//         }

//         const successful = results.filter((item) => item.success);
//         const failed = results.filter((item) => !item.success);

//         return NextResponse.json({
//             success: failed.length === 0,
//             message: "Bulk parent account generation completed.",
//             summary: {
//                 total: results.length,
//                 successful: successful.length,
//                 failed: failed.length,
//                 accountsCreated: successful.filter(
//                     (item) => item.accountCreated
//                 ).length,
//                 existingAccountsReused: successful.filter(
//                     (item) => !item.accountCreated
//                 ).length,
//             },
//             results,
//         });
//     } catch (error) {
//         console.error("Parent account generation request failed:", error);

//         return NextResponse.json(
//             { error: "Parent account generation failed. Please try again." },
//             { status: 500 }
//         );
//     }
// }



import { NextRequest, NextResponse } from "next/server";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;

const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY!;

type ParentProvisionResult = {

    studentId: string;

    studentName: string;

    success: boolean;

    accountCreated?: boolean;

    setupEmailSent?: boolean;

    error?: string;

};

async function findParentAccountByEmail(

    adminClient: SupabaseClient<any, "public", any>,

    email: string

) {

    // Retry briefly because another request may still be saving the profile.

    for (let attempt = 0; attempt < 5; attempt++) {

        const { data, error } = await adminClient

            .from("parent_accounts")

            .select("id, user_id, full_name, email, is_active")

            .eq("email", email)

            .maybeSingle();

        if (error) throw error;

        if (data) return data;

        if (attempt < 4) {

            await new Promise((resolve) => setTimeout(resolve, 200));

        }

    }

    return null;

}

async function provisionParentAccount(

    adminClient: SupabaseClient<any, "public", any>,

    studentId: string,

    schoolId: string,

    origin: string

): Promise<ParentProvisionResult> {

    let createdAuthUserId: string | null = null;

    let createdMembershipId: string | null = null;

    let studentName = "";

    try {

        // 1. Fetch student and saved parent information.

        const { data: student, error: studentError } = await adminClient

            .from("students")

            .select(`

                id,

                school_id,

                name,

                is_active,

                parent_name,

                parent_email,

                parent_phone,

                parent_relationship

            `)

            .eq("id", studentId)

            .eq("school_id", schoolId)

            .maybeSingle();

        if (studentError || !student) {

            throw new Error("Student not found in your school.");

        }

        studentName = student.name;

        if (!student.is_active) {

            throw new Error("Cannot create a parent account for an inactive student.");

        }

        // 2. Validate saved parent information.

        const parentName = student.parent_name?.trim();

        const parentEmail = student.parent_email?.trim().toLowerCase();

        const parentPhone = student.parent_phone?.trim() || null;

        const relationship = student.parent_relationship;

        if (!parentName) {

            throw new Error("Parent name is missing. Update the student record first.");

        }

        if (!parentEmail) {

            throw new Error("Parent email is missing. Update the student record first.");

        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) {

            throw new Error("Parent email address is invalid.");

        }

        if (!["father", "mother", "guardian"].includes(relationship)) {

            throw new Error("Please select a valid parent relationship.");

        }

        // 3. Check whether a parent account already exists.

        const existingParent = await findParentAccountByEmail(

            adminClient,

            parentEmail

        );

        let parentUserId: string;

        let accountCreated = false;

        if (existingParent) {

            if (!existingParent.is_active) {

                throw new Error("This parent account is inactive. Contact the administrator.");

            }

            parentUserId = existingParent.user_id;

            // Verify that the existing Auth user still exists.

            const { data: authUser, error: authUserError } =

                await adminClient.auth.admin.getUserById(parentUserId);

            if (authUserError || !authUser.user) {

                throw new Error("The existing parent login account could not be verified.");

            }

        } else {

            // 4. Try to create a new parent Auth account.

            const { data: authData, error: authError } =

                await adminClient.auth.admin.createUser({

                    email: parentEmail,

                    email_confirm: true,

                    user_metadata: {

                        role: "parent",

                        must_change_password: true,

                    },

                });

            if (authError || !authData.user) {

                // Another request may have created this parent account.

                const racedParent = await findParentAccountByEmail(

                    adminClient,

                    parentEmail

                );

                if (!racedParent) {

                    throw new Error(

                        authError?.message ||

                        "Could not create the parent login account."

                    );

                }

                if (!racedParent.is_active) {

                    throw new Error(

                        "This parent account is inactive. Contact the administrator."

                    );

                }

                // Verify the Auth identity before reusing it.

                const { data: existingAuthUser, error: existingAuthError } =

                    await adminClient.auth.admin.getUserById(

                        racedParent.user_id

                    );

                if (existingAuthError || !existingAuthUser.user) {

                    throw new Error(

                        "The existing parent login account could not be verified."

                    );

                }

                parentUserId = racedParent.user_id;

                accountCreated = false;

            } else {

                createdAuthUserId = authData.user.id;

                parentUserId = authData.user.id;

                // 5. Save parent profile.

                const { error: profileError } = await adminClient

                    .from("parent_accounts")

                    .insert({

                        user_id: parentUserId,

                        full_name: parentName,

                        email: parentEmail,

                        phone: parentPhone,

                        is_active: true,

                        must_change_password: true,

                    });

                if (profileError) throw profileError;

                accountCreated = true;

            }

        }

        // 6. Check school membership.

        const { data: existingMembership, error: membershipLookupError } =

            await adminClient

                .from("school_users")

                .select("id, role, status")

                .eq("school_id", schoolId)

                .eq("user_id", parentUserId)

                .maybeSingle();

        if (membershipLookupError) throw membershipLookupError;

        if (existingMembership) {

            if (existingMembership.role !== "parent") {

                throw new Error(

                    "This user already has a different role in this school. Manual review is required."

                );

            }

            if (existingMembership.status !== "active") {

                throw new Error(

                    "This parent's school membership is inactive. Please ask the school administrator to reactivate it before generating the account."

                );

            }

        } else {

            const { data: membership, error: membershipError } =

                await adminClient

                    .from("school_users")

                    .insert({

                        school_id: schoolId,

                        user_id: parentUserId,

                        role: "parent",

                        status: "active",

                    })

                    .select("id")

                    .single();

            if (membershipError) {

                // Another request may have created this membership simultaneously.

                if (membershipError.code !== "23505") {

                    throw membershipError;

                }

                const {

                    data: racedMembership,

                    error: racedMembershipError,

                } = await adminClient

                    .from("school_users")

                    .select("id, role, status")

                    .eq("school_id", schoolId)

                    .eq("user_id", parentUserId)

                    .maybeSingle();

                if (racedMembershipError) throw racedMembershipError;

                if (!racedMembership) {

                    throw membershipError;

                }

                if (racedMembership.role !== "parent") {

                    throw new Error(

                        "This user already has a different role in this school. Manual review is required."

                    );

                }

                if (racedMembership.status !== "active") {

                    throw new Error(

                        "This parent's school membership is inactive. Please ask the school administrator to reactivate it before generating the account."

                    );

                }

            } else if (!membership) {

                throw new Error("Could not create parent school membership.");

            } else {

                createdMembershipId = membership.id;

            }

        }

        // 7. Check whether the parent is already linked to this student.

        const { data: existingLink, error: linkLookupError } = await adminClient

            .from("parent_student_links")

            .select("id, relationship, status")

            .eq("parent_user_id", parentUserId)

            .eq("student_id", studentId)

            .maybeSingle();

        if (linkLookupError) throw linkLookupError;

        if (existingLink) {

            if (

                existingLink.relationship !== relationship ||

                existingLink.status !== "active"

            ) {

                throw new Error(

                    "This parent is already linked to the student with a different relationship or inactive status. Please review the existing link."

                );

            }

            // Existing active link is already correct. Do not overwrite it.

        } else {

            const { error: linkError } = await adminClient

                .from("parent_student_links")

                .insert({

                    parent_user_id: parentUserId,

                    student_id: studentId,

                    school_id: schoolId,

                    relationship,

                    is_primary: true,

                    status: "active",

                });

            if (linkError) {

                // Another request may have created this link simultaneously.

                if (linkError.code !== "23505") {

                    throw linkError;

                }

                const { data: racedLink, error: racedLinkError } = await adminClient

                    .from("parent_student_links")

                    .select("relationship, status")

                    .eq("parent_user_id", parentUserId)

                    .eq("student_id", studentId)

                    .maybeSingle();

                if (racedLinkError) throw racedLinkError;

                if (

                    !racedLink ||

                    racedLink.relationship !== relationship ||

                    racedLink.status !== "active"

                ) {

                    throw new Error(

                        "The parent-student link already exists with a different relationship or inactive status. Please review it."

                    );

                }

            }

        }

        let setupEmailSent = false;

        if (accountCreated) {

            const { error: emailError } =

                await adminClient.auth.resetPasswordForEmail(parentEmail, {

                    redirectTo: `${origin}/parent/auth/confirm`,

                });

            if (emailError) {

                throw new Error(

                    emailError.message || "Could not send the parent setup email."

                );

            }

            setupEmailSent = true;

        }

        return {

            studentId,

            studentName,

            success: true,

            accountCreated,

            setupEmailSent,

        };

    } catch (error) {

        console.error(

            `Parent account generation failed for ${studentId}:`,

            error

        );

        // Remove a membership created during this failed request.

        if (createdMembershipId) {

            await adminClient

                .from("school_users")

                .delete()

                .eq("id", createdMembershipId);

        }

        // Deleting a newly created Auth user cascades its related records.

        if (createdAuthUserId) {

            const { error: cleanupError } =

                await adminClient.auth.admin.deleteUser(createdAuthUserId);

            if (cleanupError) {

                console.error("Parent account cleanup failed:", cleanupError);

            }

        }

        return {

            studentId,

            studentName,

            success: false,

            error:

                error instanceof Error

                    ? error.message

                    : "Parent account could not be created.",

        };

    }

}

export async function POST(request: NextRequest) {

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

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {

        auth: {

            persistSession: false,

            autoRefreshToken: false,

        },

    });

    const adminClient = createClient(supabaseUrl, supabaseSecretKey, {

        auth: {

            persistSession: false,

            autoRefreshToken: false,

        },

    });

    try {

        const body = await request.json();

        // Support individual and bulk requests.

        const isBulkRequest = Array.isArray(body.studentIds);

        const studentIds: string[] = isBulkRequest

            ? [

                ...new Set(

                    body.studentIds.filter(

                        (id: unknown): id is string =>

                            typeof id === "string" &&

                            id.trim().length > 0

                    )

                ),

            ]

            : typeof body.studentId === "string"

                ? [body.studentId]

                : [];

        if (studentIds.length === 0) {

            return NextResponse.json(

                { error: "At least one valid student ID is required." },

                { status: 400 }

            );

        }

        if (studentIds.length > 100) {

            return NextResponse.json(

                { error: "You can generate parent accounts for up to 100 students at a time." },

                { status: 400 }

            );

        }

        // Verify logged-in user.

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

        // Verify active admin membership.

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

        // Process separately so one failure does not stop other students.

        const results: ParentProvisionResult[] = [];

        const origin =

            request.headers.get("origin") || new URL(request.url).origin;

        for (const studentId of studentIds) {

            const result = await provisionParentAccount(

                adminClient,

                studentId,

                schoolId,

                origin

            );

            results.push(result);

        }

        // Preserve a simple response for individual requests.

        if (!isBulkRequest) {

            const result = results[0];

            if (!result.success) {

                return NextResponse.json(

                    { error: result.error },

                    { status: 400 }

                );

            }

            return NextResponse.json({

                success: true,

                message: result.accountCreated

                    ? "Parent account created. Setup email sent successfully."

                    : "Existing parent account linked successfully.",

                studentName: result.studentName,

                accountCreated: result.accountCreated,

                setupEmailSent: result.setupEmailSent ?? false,

            });

        }

        const successful = results.filter((item) => item.success);

        const failed = results.filter((item) => !item.success);

        return NextResponse.json({

            success: failed.length === 0,

            message: "Bulk parent account generation completed.",

            summary: {

                total: results.length,

                successful: successful.length,

                failed: failed.length,

                accountsCreated: successful.filter(

                    (item) => item.accountCreated

                ).length,

                existingAccountsReused: successful.filter(

                    (item) => !item.accountCreated

                ).length,

            },

            results,

        });

    } catch (error) {

        console.error("Parent account generation request failed:", error);

        return NextResponse.json(

            { error: "Parent account generation failed. Please try again." },

            { status: 500 }

        );

    }

}
