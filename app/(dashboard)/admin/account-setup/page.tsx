"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    GraduationCap,
    Users,
    UserRound,
    ShieldCheck,
    ChevronDown,
    ChevronUp,
    RefreshCw,
    AlertCircle,
    CheckCircle2,
    Loader2,
    KeyRound,
    Copy,
    X,
} from "lucide-react";

import { supabase } from "@/lib/supabase";

type AccountType = "teachers" | "students" | "parents";
type StudentView = "ready" | "pending" | "provisioned";
type ParentView = "ready" | "pending" | "active" | "review" | "ineligible";

type ParentLink = {
    student_id: string;
    parent_user_id: string;
    relationship: "father" | "mother" | "guardian";
    status: "active" | "inactive" | "pending";
};

type ParentAccount = {
    user_id: string;
    full_name: string;
    email: string;
    phone: string | null;
    is_active: boolean;
    must_change_password: boolean;
};

type ParentMembership = {
    user_id: string;
    status: "active" | "inactive" | "pending";
};

type Student = {
    id: string;
    name: string;
    admission_no: string;
    class_id: string | null;
    section_id: string | null;
    user_id: string | null;
    login_username: string | null;
    must_change_password: boolean;
    is_active: boolean;
    parent_name: string | null;
    parent_phone: string | null;
    parent_email: string | null;
    parent_relationship: "father" | "mother" | "guardian" | null;
};

type SchoolClass = {
    id: string;
    name: string;
};

type SchoolSection = {
    id: string;
    class_id: string;
    name: string;
};

type Eligibility = {
    ready: boolean;
    reason: string;
};

type GeneratedCredential = {
    studentId: string;
    studentName: string;
    schoolCode: string;
    username: string;
    temporaryPassword: string;
};

type CredentialModalData = {
    credentials: GeneratedCredential[];
    failures: { studentName: string; error: string }[];
};

function getEligibility(
    student: Student,
    classes: SchoolClass[]
): Eligibility {
    if (!student.is_active) {
        return { ready: false, reason: "Student is inactive" };
    }

    if (!student.class_id) {
        return { ready: false, reason: "Class is not assigned" };
    }

    const studentClass = classes.find(
        (item) => item.id === student.class_id
    );

    if (!studentClass) {
        return {
            ready: false,
            reason: "Class details are missing or inactive",
        };
    }

    const className = studentClass.name.trim().toLowerCase();

    if (/^(nursery|lkg|ukg|kg|kindergarten)$/.test(className)) {
        return {
            ready: false,
            reason: "Account generation is not supported for this class",
        };
    }

    const normalizedClass = className
        .replace(/^class\s*/, "")
        .replace(/\s*(standard|std)$/, "")
        .trim();

    if (!/^(10|[1-9])(st|nd|rd|th)?$/.test(normalizedClass)) {
        return {
            ready: false,
            reason: "Class is not eligible for account generation",
        };
    }

    if (student.user_id || student.login_username) {
        return {
            ready: false,
            reason: "Student account already exists or needs verification",
        };
    }

    return { ready: true, reason: "Ready for account generation" };
}

export default function AccountSetupPage() {
    const [activeTab, setActiveTab] =
        useState<AccountType>("students");

    const [students, setStudents] = useState<Student[]>([]);
    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [sections, setSections] = useState<SchoolSection[]>([]);

    const [studentView, setStudentView] =
        useState<StudentView>("ready");

    const [selectedStudentIds, setSelectedStudentIds] =
        useState<string[]>([]);

    const [selectedAccountStudentIds, setSelectedAccountStudentIds] =
        useState<string[]>([]);

    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");

    const [isGenerating, setIsGenerating] = useState(false);
    const [isRegenerating, setIsRegenerating] = useState(false);
    const [processingStudentId, setProcessingStudentId] =
        useState<string | null>(null);

    const [credentialModalData, setCredentialModalData] =
        useState<CredentialModalData | null>(null);

    const [parentView, setParentView] = useState<ParentView>("ready");
    const [parentLinks, setParentLinks] = useState<ParentLink[]>([]);
    const [parentAccounts, setParentAccounts] = useState<ParentAccount[]>([]);
    const [parentMemberships, setParentMemberships] = useState<ParentMembership[]>([]);
    const [selectedParentStudentIds, setSelectedParentStudentIds] = useState<string[]>([]);
    const [parentLoading, setParentLoading] = useState(false);
    const [parentLoadError, setParentLoadError] = useState("");
    const [parentActionLoading, setParentActionLoading] = useState(false);

    const tabs = [
        {
            id: "teachers" as const,
            label: "Teachers",
            description: "Manage teacher login accounts",
            icon: GraduationCap,
        },
        {
            id: "students" as const,
            label: "Students",
            description: "Manage student login accounts",
            icon: Users,
        },
        {
            id: "parents" as const,
            label: "Parents",
            description: "Manage parent login accounts",
            icon: UserRound,
        },
    ];

    const loadStudentData = useCallback(async (): Promise<Student[] | null> => {
        setLoading(true);
        setLoadError("");

        try {
            const {
                data: { user },
                error: userError,
            } = await supabase.auth.getUser();

            if (userError || !user) {
                throw new Error(
                    "Your session has expired. Please log in again."
                );
            }

            const { data: membership, error: membershipError } =
                await supabase
                    .from("school_users")
                    .select("school_id")
                    .eq("user_id", user.id)
                    .eq("role", "admin")
                    .eq("status", "active")
                    .limit(1)
                    .maybeSingle();

            if (membershipError) throw membershipError;

            if (!membership?.school_id) {
                throw new Error(
                    "Could not find your active school membership."
                );
            }

            const schoolId = membership.school_id;

            const [
                studentsResult,
                classesResult,
                sectionsResult,
            ] = await Promise.all([
                supabase
                    .from("students")
                    .select(`
                        id,
                        name,
                        admission_no,
                        class_id,
                        section_id,
                        user_id,
                        login_username,
                        must_change_password,
                        is_active,
                        parent_name,
                        parent_phone,
                        parent_email,
                        parent_relationship
                    `)
                    .eq("school_id", schoolId)
                    .order("name"),

                supabase
                    .from("classes")
                    .select("id, name")
                    .eq("school_id", schoolId)
                    .eq("is_active", true),

                supabase
                    .from("sections")
                    .select("id, class_id, name")
                    .eq("school_id", schoolId)
                    .eq("is_active", true),
            ]);

            if (studentsResult.error) throw studentsResult.error;
            if (classesResult.error) throw classesResult.error;
            if (sectionsResult.error) throw sectionsResult.error;

            const loadedStudents = (studentsResult.data || []) as Student[];

            setStudents(loadedStudents);
            setClasses((classesResult.data || []) as SchoolClass[]);
            setSections((sectionsResult.data || []) as SchoolSection[]);

            setSelectedStudentIds([]);
            setSelectedAccountStudentIds([]);

            return loadedStudents;
        } catch (error) {
            console.error("Student account setup loading error:", error);

            setLoadError(
                error instanceof Error
                    ? error.message
                    : "Could not load student information."
            );

            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadStudentData();
    }, [loadStudentData]);

    const loadParentData = useCallback(async (studentRecords: Student[] = students) => {
        setParentLoading(true);
        setParentLoadError("");

        try {
            const {
                data: { user },
                error: userError,
            } = await supabase.auth.getUser();

            if (userError || !user) {
                throw new Error("Your session has expired. Please log in again.");
            }

            const { data: membership, error: membershipError } = await supabase
                .from("school_users")
                .select("school_id")
                .eq("user_id", user.id)
                .eq("role", "admin")
                .eq("status", "active")
                .limit(1)
                .maybeSingle();

            if (membershipError) throw membershipError;
            if (!membership?.school_id) {
                throw new Error("Could not find your active school membership.");
            }

            // Load links AND look up existing parent accounts by the parent emails
            // on student records. This catches accounts that exist but have not
            // yet been linked to a student in this school.
            // const parentEmails = [...new Set(
            //     students
            //         .map((student) => student.parent_email?.trim().toLowerCase())
            //         .filter((email): email is string => !!email)
            // )];

            // const [linksResult, accountsResult] = await Promise.all([
            //     supabase
            //         .from("parent_student_links")
            //         .select("student_id, parent_user_id, relationship, status")
            //         .eq("school_id", membership.school_id),
            //     parentEmails.length
            //         ? supabase
            //             .from("parent_accounts")
            //             .select("user_id, full_name, email, phone, is_active, must_change_password")
            //             .in("email", parentEmails)
            //         : Promise.resolve({ data: [], error: null }),
            // ]);

            // if (linksResult.error) throw linksResult.error;
            // if (accountsResult.error) throw accountsResult.error;

            // const loadedLinks = (linksResult.data || []) as ParentLink[];
            // const loadedAccounts = (accountsResult.data || []) as ParentAccount[];
            // const parentUserIds = [...new Set([
            //     ...loadedLinks.map((link) => link.parent_user_id),
            //     ...loadedAccounts.map((account) => account.user_id),
            // ])];

            // let loadedMemberships: ParentMembership[] = [];
            // if (parentUserIds.length > 0) {
            //     const { data: memberships, error: membershipsError } = await supabase
            //         .from("school_users")
            //         .select("user_id, status")
            //         .eq("school_id", membership.school_id)
            //         .eq("role", "parent")
            //         .in("user_id", parentUserIds);

            //     if (membershipsError) throw membershipsError;
            //     loadedMemberships = (memberships || []) as ParentMembership[];
            // }



            // First load all parent-student links for this school.
            // const { data: links, error: linksError } = await supabase
            //     .from("parent_student_links")
            //     .select("student_id, parent_user_id, relationship, status")
            //     .eq("school_id", membership.school_id);

            // if (linksError) throw linksError;

            // const loadedLinks = (links || []) as ParentLink[];

            // // Collect emails from student records and user IDs from existing links.
            // const parentEmails = [
            //     ...new Set(
            //         students
            //             .map((student) =>
            //                 student.parent_email?.trim().toLowerCase()
            //             )
            //             .filter((email): email is string => !!email)
            //     ),
            // ];

            // const linkedParentUserIds = [
            //     ...new Set(loadedLinks.map((link) => link.parent_user_id)),
            // ];

            // // Fetch accounts using both linked user IDs and email addresses.
            // const accountQueries = await Promise.all([
            //     linkedParentUserIds.length
            //         ? supabase
            //             .from("parent_accounts")
            //             .select(
            //                 "user_id, full_name, email, phone, is_active, must_change_password"
            //             )
            //             .in("user_id", linkedParentUserIds)
            //         : Promise.resolve({ data: [], error: null }),

            //     ...parentEmails.map((email) =>
            //         supabase
            //             .from("parent_accounts")
            //             .select(
            //                 "user_id, full_name, email, phone, is_active, must_change_password"
            //             )
            //             .ilike("email", email)
            //     ),
            // ]);

            // for (const result of accountQueries) {
            //     if (result.error) throw result.error;
            // }

            // // Merge results and remove duplicate accounts by user_id.
            // const accountMap = new Map<string, ParentAccount>();

            // for (const result of accountQueries) {
            //     for (const account of result.data || []) {
            //         accountMap.set(account.user_id, account as ParentAccount);
            //     }
            // }

            // const loadedAccounts = [...accountMap.values()];

            // const parentUserIds = [
            //     ...new Set([
            //         ...linkedParentUserIds,
            //         ...loadedAccounts.map((account) => account.user_id),
            //     ]),
            // ];

            // let loadedMemberships: ParentMembership[] = [];

            // if (parentUserIds.length > 0) {
            //     const { data: memberships, error: membershipsError } =
            //         await supabase
            //             .from("school_users")
            //             .select("user_id, status")
            //             .eq("school_id", membership.school_id)
            //             .eq("role", "parent")
            //             .in("user_id", parentUserIds);

            //     if (membershipsError) throw membershipsError;

            //     loadedMemberships = (memberships || []) as ParentMembership[];
            // }



            //             setParentLinks(loadedLinks);
            //             setParentAccounts(loadedAccounts);


            // 1. Load all parent-student links for this school.
            const { data: links, error: linksError } = await supabase
                .from("parent_student_links")
                .select("student_id, parent_user_id, relationship, status")
                .eq("school_id", membership.school_id);

            if (linksError) throw linksError;

            const loadedLinks = (links || []) as ParentLink[];

            // 2. Collect linked parent user IDs.
            const linkedParentUserIds = [
                ...new Set(loadedLinks.map((link) => link.parent_user_id)),
            ];

            // 3. Collect normalized emails from student records.
            const parentEmails = [
                ...new Set(
                    studentRecords
                        .map((student) => student.parent_email?.trim().toLowerCase())
                        .filter((email): email is string => !!email)
                ),
            ];

            // 4. Fetch accounts by linked user IDs.
            const linkedAccountsResult = linkedParentUserIds.length
                ? await supabase
                    .from("parent_accounts")
                    .select(
                        "user_id, full_name, email, phone, is_active, must_change_password"
                    )
                    .in("user_id", linkedParentUserIds)
                : { data: [], error: null };

            if (linkedAccountsResult.error) {
                throw linkedAccountsResult.error;
            }

            // 5. Also find existing accounts not linked yet,
            // using case-insensitive email matching.
            const unlinkedEmailResults = await Promise.all(
                parentEmails.map((email) =>
                    supabase
                        .from("parent_accounts")
                        .select(
                            "user_id, full_name, email, phone, is_active, must_change_password"
                        )
                        .ilike("email", email)
                )
            );

            for (const result of unlinkedEmailResults) {
                if (result.error) throw result.error;
            }

            // 6. Merge accounts and remove duplicates by user_id.
            const accountMap = new Map<string, ParentAccount>();

            for (const account of linkedAccountsResult.data || []) {
                accountMap.set(account.user_id, account as ParentAccount);
            }

            for (const result of unlinkedEmailResults) {
                for (const account of result.data || []) {
                    accountMap.set(account.user_id, account as ParentAccount);
                }
            }

            const loadedAccounts = [...accountMap.values()];

            // 7. Fetch school membership for every discovered parent.
            const parentUserIds = [
                ...new Set(loadedAccounts.map((account) => account.user_id)),
            ];

            let loadedMemberships: ParentMembership[] = [];

            if (parentUserIds.length > 0) {
                const { data: memberships, error: membershipsError } =
                    await supabase
                        .from("school_users")
                        .select("user_id, status")
                        .eq("school_id", membership.school_id)
                        .eq("role", "parent")
                        .in("user_id", parentUserIds);

                if (membershipsError) throw membershipsError;

                loadedMemberships = (memberships || []) as ParentMembership[];
            }

            // 8. Update state.
            setParentLinks(loadedLinks);
            setParentAccounts(loadedAccounts);
            setParentMemberships(loadedMemberships);

            // setParentMemberships(loadedMemberships);
        } catch (error) {
            console.error("Parent account setup loading error:", error);
            setParentLoadError(
                error instanceof Error ? error.message : "Could not load parent account information."
            );
        } finally {
            setParentLoading(false);
        }
    }, [students]);

    const handleRefreshParentData = async () => {
        const refreshedStudents = await loadStudentData();

        if (!refreshedStudents) {
            setParentLoadError("Could not refresh student details. Please try again.");
            return;
        }

        await loadParentData(refreshedStudents);
    };

    useEffect(() => {
        if (activeTab === "parents") loadParentData();
    }, [activeTab, loadParentData]);

    const provisionedStudents = useMemo(
        () =>
            students.filter(
                (student) =>
                    !!student.user_id && !!student.login_username
            ),
        [students]
    );

    const readyStudents = useMemo(
        () =>
            students.filter(
                (student) =>
                    getEligibility(student, classes).ready
            ),
        [students, classes]
    );

    const notReadyStudents = useMemo(
        () =>
            students.filter((student) => {
                const hasCompleteAccount =
                    !!student.user_id && !!student.login_username;

                return (
                    !hasCompleteAccount &&
                    !getEligibility(student, classes).ready
                );
            }),
        [students, classes]
    );

    const totalStudents = students.length;
    const readyCount = readyStudents.length;
    const notReadyCount = notReadyStudents.length;
    const provisionedCount = provisionedStudents.length;

    function getStudentClass(student: Student) {
        return classes.find(
            (item) => item.id === student.class_id
        );
    }

    function getStudentSection(student: Student) {
        return sections.find(
            (item) => item.id === student.section_id
        );
    }

    function toggleStudentSelection(studentId: string) {
        setSelectedStudentIds((previous) =>
            previous.includes(studentId)
                ? previous.filter((id) => id !== studentId)
                : [...previous, studentId]
        );
    }

    function toggleAccountSelection(studentId: string) {
        setSelectedAccountStudentIds((previous) =>
            previous.includes(studentId)
                ? previous.filter((id) => id !== studentId)
                : [...previous, studentId]
        );
    }

    function toggleAllReady() {
        const allSelected = readyStudents.every((student) =>
            selectedStudentIds.includes(student.id)
        );

        setSelectedStudentIds(
            allSelected ? [] : readyStudents.map((student) => student.id)
        );
    }

    function toggleAllProvisioned() {
        const allSelected = provisionedStudents.every((student) =>
            selectedAccountStudentIds.includes(student.id)
        );

        setSelectedAccountStudentIds(
            allSelected
                ? []
                : provisionedStudents.map((student) => student.id)
        );
    }

    async function getAccessToken() {
        const {
            data: { session },
            error,
        } = await supabase.auth.getSession();

        if (error || !session?.access_token) {
            throw new Error(
                "Your session has expired. Please log in again."
            );
        }

        return session.access_token;
    }

    async function handleGenerateSelectedStudents() {
        if (!selectedStudentIds.length) {
            alert("Please select at least one eligible student.");
            return;
        }

        if (selectedStudentIds.length > 100) {
            alert("Please select no more than 100 students at a time.");
            return;
        }

        if (
            !window.confirm(
                `Generate login accounts for ${selectedStudentIds.length} selected students?`
            )
        ) {
            return;
        }

        setIsGenerating(true);

        try {
            const token = await getAccessToken();

            const response = await fetch(
                "/api/admin/generate-student-accounts",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                        studentIds: selectedStudentIds,
                    }),
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.error || "Bulk account generation failed."
                );
            }

            const successfulResults = (result.results || []).filter(
                (item: any) => item.success
            );

            const failedResults = (result.results || []).filter(
                (item: any) => !item.success
            );

            const credentials: GeneratedCredential[] =
                successfulResults.map((item: any) => ({
                    studentId: item.studentId,
                    studentName: item.studentName,
                    schoolCode: item.credentials.schoolCode,
                    username: item.credentials.username,
                    temporaryPassword:
                        item.credentials.temporaryPassword,
                }));

            const failures = failedResults.map((item: any) => ({
                studentName:
                    students.find(
                        (student) => student.id === item.studentId
                    )?.name || item.studentId,
                error: item.error || "Account generation failed.",
            }));

            setCredentialModalData({ credentials, failures });

            setSelectedStudentIds(
                failedResults.map((item: any) => item.studentId)
            );

            await loadStudentData();
        } catch (error) {
            console.error("Bulk account generation error:", error);

            alert(
                error instanceof Error
                    ? error.message
                    : "Bulk account generation failed."
            );
        } finally {
            setIsGenerating(false);
        }
    }

    async function handleRegenerateSelectedPasswords() {
        if (!selectedAccountStudentIds.length) {
            alert("Please select at least one student.");
            return;
        }

        if (selectedAccountStudentIds.length > 100) {
            alert("Please select no more than 100 students at a time.");
            return;
        }

        const confirmed = window.confirm(
            `Regenerate temporary passwords for ${selectedAccountStudentIds.length} students?\n\n` +
            `Their current passwords will stop working. Each student will need to set a new password at their next login.`
        );

        if (!confirmed) return;

        setIsRegenerating(true);

        try {
            const token = await getAccessToken();

            const credentials: GeneratedCredential[] = [];
            const failures: { studentName: string; error: string }[] = [];
            const failedIds: string[] = [];

            for (const studentId of selectedAccountStudentIds) {
                const student = provisionedStudents.find(
                    (item) => item.id === studentId
                );

                if (!student) continue;

                try {
                    const response = await fetch(
                        "/api/admin/regenerate-student-password",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                                Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify({ studentId }),
                        }
                    );

                    const result = await response.json();

                    if (!response.ok) {
                        throw new Error(
                            result.error || "Password regeneration failed."
                        );
                    }

                    credentials.push({
                        studentId,
                        studentName: result.credentials.studentName,
                        schoolCode: result.credentials.schoolCode,
                        username: result.credentials.username,
                        temporaryPassword:
                            result.credentials.temporaryPassword,
                    });
                } catch (error) {
                    failedIds.push(studentId);
                    failures.push({
                        studentName: student.name,
                        error:
                            error instanceof Error
                                ? error.message
                                : "Password regeneration failed.",
                    });
                }
            }

            setCredentialModalData({ credentials, failures });
            setSelectedAccountStudentIds(failedIds);

            await loadStudentData();
        } catch (error) {
            console.error("Password regeneration error:", error);

            alert(
                error instanceof Error
                    ? error.message
                    : "Password regeneration failed."
            );
        } finally {
            setIsRegenerating(false);
        }
    }

    async function handleRegenerateSinglePassword(student: Student) {
        if (
            !window.confirm(
                `Regenerate the temporary password for ${student.name}?\n\n` +
                `The student's current password will stop working. They will need to set a new password at their next login.`
            )
        ) {
            return;
        }

        setProcessingStudentId(student.id);

        try {
            const token = await getAccessToken();

            const response = await fetch(
                "/api/admin/regenerate-student-password",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({
                        studentId: student.id,
                    }),
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.error || "Password regeneration failed."
                );
            }

            setCredentialModalData({
                credentials: [
                    {
                        studentId: student.id,
                        studentName: result.credentials.studentName,
                        schoolCode: result.credentials.schoolCode,
                        username: result.credentials.username,
                        temporaryPassword:
                            result.credentials.temporaryPassword,
                    },
                ],
                failures: [],
            });

            await loadStudentData();
        } catch (error) {
            alert(
                error instanceof Error
                    ? error.message
                    : "Could not regenerate student password."
            );
        } finally {
            setProcessingStudentId(null);
        }
    }


    async function copyCredentials() {
        if (!credentialModalData?.credentials.length) return;

        const text = credentialModalData.credentials
            .map(
                (item) =>
                    `Student: ${item.studentName}\n` +
                    `School Code: ${item.schoolCode}\n` +
                    `Username: ${item.username}\n` +
                    `Temporary Password: ${item.temporaryPassword}`
            )
            .join("\n\n----------------------\n\n");

        try {
            await navigator.clipboard.writeText(text);
        } catch (error) {
            console.error("Could not copy credentials:", error);
            alert("Could not copy credentials. Please try again.");
        }
    }


    function downloadCredentialsCSV() {
        if (!credentialModalData?.credentials.length) return;

        const confirmed = window.confirm(
            "The CSV contains temporary passwords in plain text. Store it securely and delete it after distributing the credentials. Continue?"
        );

        if (!confirmed) return;

        const headers = [
            "Student Name",
            "School Code",
            "Username",
            "Temporary Password",
        ];

        const escapeCSV = (value: string) =>
            `"${String(value).replace(/"/g, '""')}"`;

        const rows = credentialModalData.credentials.map((item) => [
            item.studentName,
            item.schoolCode,
            item.username,
            item.temporaryPassword,
        ]);

        const csv = [
            headers.map(escapeCSV).join(","),
            ...rows.map((row) => row.map(escapeCSV).join(",")),
        ].join("\r\n");

        const blob = new Blob(["\uFEFF" + csv], {
            type: "text/csv;charset=utf-8;",
        });

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        const now = new Date();

        const timestamp = [
            now.getFullYear(),
            String(now.getMonth() + 1).padStart(2, "0"),
            String(now.getDate()).padStart(2, "0"),
            String(now.getHours()).padStart(2, "0"),
            String(now.getMinutes()).padStart(2, "0"),
            String(now.getSeconds()).padStart(2, "0"),
        ].join("-");

        link.download = `student-credentials-${timestamp}.csv`;

        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        URL.revokeObjectURL(url);
    }


    const parentStatusByStudent = useMemo(() => {
        const statusMap = new Map<string, { status: ParentView; account: ParentAccount | null; link: ParentLink | null; reason: string }>();

        for (const student of students) {
            const hasValidDetails = !!student.is_active &&
                !!student.parent_name?.trim() &&
                !!student.parent_email?.trim() &&
                /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.parent_email.trim()) &&
                !!student.parent_relationship;

            if (!hasValidDetails) {
                statusMap.set(student.id, {
                    status: "ineligible", account: null, link: null,
                    reason: !student.is_active ? "Student is inactive" : "Parent name, valid email or relationship is missing",
                });
                continue;
            }

            const studentLinks = parentLinks.filter((item) => item.student_id === student.id);
            const link = studentLinks.find((item) => item.status === "active") || studentLinks[0] || null;

            if (!link) {
                const existingAccount = parentAccounts.find(
                    (item) => item.email.trim().toLowerCase() === student.parent_email!.trim().toLowerCase()
                ) || null;

                if (existingAccount && !existingAccount.is_active) {
                    statusMap.set(student.id, {
                        status: "review", account: existingAccount, link: null,
                        reason: "A parent account with this email already exists but is inactive",
                    });
                } else {
                    statusMap.set(student.id, {
                        status: "ready", account: existingAccount, link: null,
                        reason: existingAccount
                            ? "Existing parent account found; ready to link (no duplicate account will be needed)"
                            : "No parent account found; ready to generate",
                    });
                }
                continue;
            }

            const account = parentAccounts.find((item) => item.user_id === link.parent_user_id) || null;
            const schoolMembership = parentMemberships.find((item) => item.user_id === link.parent_user_id) || null;
            const emailMatches = !!account && account.email.trim().toLowerCase() === student.parent_email!.trim().toLowerCase();

            if (link.status !== "active" || link.relationship !== student.parent_relationship || !account || !account.is_active || !schoolMembership || schoolMembership.status !== "active" || !emailMatches) {
                statusMap.set(student.id, { status: "review", account, link, reason: "Parent link, account or school membership needs review" });
            } else if (account.must_change_password) {
                statusMap.set(student.id, { status: "pending", account, link, reason: "Parent setup email sent; password setup is pending" });
            } else {
                statusMap.set(student.id, { status: "active", account, link, reason: "Parent account setup completed" });
            }
        }

        return statusMap;
    }, [students, parentLinks, parentAccounts, parentMemberships]);

    const parentStudentsByView = useMemo(() => students.filter((student) =>
        parentStatusByStudent.get(student.id)?.status === parentView
    ), [students, parentStatusByStudent, parentView]);

    const parentReadyCount = students.filter((student) => parentStatusByStudent.get(student.id)?.status === "ready").length;
    const parentPendingCount = students.filter((student) => parentStatusByStudent.get(student.id)?.status === "pending").length;
    const parentActiveCount = students.filter((student) => parentStatusByStudent.get(student.id)?.status === "active").length;
    const parentReviewCount = students.filter((student) => parentStatusByStudent.get(student.id)?.status === "review").length;
    const parentIneligibleCount = students.filter((student) => parentStatusByStudent.get(student.id)?.status === "ineligible").length;

    function toggleParentStudentSelection(studentId: string) {
        setSelectedParentStudentIds((previous) => previous.includes(studentId)
            ? previous.filter((id) => id !== studentId)
            : [...previous, studentId]);
    }

    function toggleAllParentStudents() {
        const visibleIds = parentStudentsByView.map((student) => student.id);
        const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedParentStudentIds.includes(id));
        setSelectedParentStudentIds((previous) => allSelected
            ? previous.filter((id) => !visibleIds.includes(id))
            : [...new Set([...previous, ...visibleIds])]);
    }

    async function handleParentAction(action: "generate" | "resend" | "reset") {
        if (selectedParentStudentIds.length === 0) {
            alert("Please select at least one student.");
            return;
        }
        if (selectedParentStudentIds.length > 100) {
            alert("Please select no more than 100 students at a time.");
            return;
        }

        const actionLabels = {
            generate: "generate or link parent accounts",
            resend: "resend parent setup emails",
            reset: "send parent password reset emails",
        };
        if (!window.confirm(`Are you sure you want to ${actionLabels[action]} for ${selectedParentStudentIds.length} selected students?`)) return;

        setParentActionLoading(true);
        const failedIds: string[] = [];
        const failures: string[] = [];
        let successCount = 0;

        try {
            const token = await getAccessToken();
            const endpoint = action === "generate"
                ? "/api/admin/generate-parent-account"
                : action === "resend"
                    ? "/api/admin/resend-parent-invite"
                    : "/api/admin/reset-parent-password";

            for (const studentId of selectedParentStudentIds) {
                try {
                    const response = await fetch(endpoint, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({ studentId }),
                    });
                    const result = await response.json();
                    if (!response.ok) throw new Error(result.error || "Parent account action failed.");
                    successCount += 1;
                } catch (error) {
                    failedIds.push(studentId);
                    const studentName = students.find((item) => item.id === studentId)?.name || studentId;
                    failures.push(`${studentName}: ${error instanceof Error ? error.message : "Action failed"}`);
                }
            }

            setSelectedParentStudentIds(failedIds);
            await loadParentData();
            alert(`${actionLabels[action]} completed.\nSuccessful: ${successCount}\nFailed: ${failures.length}${failures.length ? `\n\n${failures.join("\n")}` : ""}`);
        } catch (error) {
            alert(error instanceof Error ? error.message : "Parent account action failed.");
        } finally {
            setParentActionLoading(false);
        }
    }

    const activeViewStudents =
        studentView === "ready"
            ? readyStudents
            : studentView === "pending"
                ? notReadyStudents
                : provisionedStudents;

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold text-gray-900">
                    Account Setup
                </h1>
                <p className="text-gray-600 mt-1">
                    Manage login accounts for teachers, students and parents.
                </p>
            </div>

            {/* Account Type Tabs */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;

                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex items-center gap-4 p-5 rounded-xl border text-left transition-colors ${isActive
                                ? "border-emerald-600 bg-emerald-50"
                                : "border-gray-200 bg-white hover:bg-gray-50"
                                }`}
                        >
                            <div
                                className={`p-3 rounded-lg ${isActive
                                    ? "bg-emerald-100 text-emerald-700"
                                    : "bg-gray-100 text-gray-600"
                                    }`}
                            >
                                <Icon size={24} />
                            </div>

                            <div>
                                <h2 className="font-semibold text-gray-900">
                                    {tab.label}
                                </h2>
                                <p className="text-sm text-gray-500 mt-1">
                                    {tab.description}
                                </p>
                            </div>
                        </button>
                    );
                })}
            </div>

            <div className="bg-white border border-gray-200 rounded-xl shadow-sm">
                <div className="p-5 border-b border-gray-200">
                    <h2 className="text-xl font-semibold text-gray-900">
                        {tabs.find((tab) => tab.id === activeTab)?.label} Accounts
                    </h2>
                    <p className="text-sm text-gray-500 mt-1">
                        {tabs.find((tab) => tab.id === activeTab)?.description}
                    </p>
                </div>

                {activeTab === "students" && (
                    <div className="p-5 space-y-6">
                        {loading ? (
                            <div className="flex items-center justify-center gap-2 py-12 text-gray-500">
                                <Loader2 className="animate-spin" size={20} />
                                Loading student information...
                            </div>
                        ) : loadError ? (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                                <div className="flex items-center gap-2 text-red-700">
                                    <AlertCircle size={20} />
                                    <p className="font-medium">{loadError}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={loadStudentData}
                                    className="mt-3 text-sm font-medium text-red-700 underline"
                                >
                                    Try again
                                </button>
                            </div>
                        ) : (
                            <>
                                {/* Summary Cards */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                                    <div className="rounded-xl border border-gray-200 bg-white p-5">
                                        <div className="flex items-center justify-between">
                                            <p className="text-sm text-gray-500">
                                                Total Students
                                            </p>
                                            <Users className="text-gray-400" size={22} />
                                        </div>
                                        <h3 className="text-3xl font-bold text-gray-900 mt-3">
                                            {totalStudents}
                                        </h3>
                                        <p className="text-xs text-gray-500 mt-2">
                                            Including inactive students
                                        </p>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setStudentView("ready")}
                                        className={`rounded-xl border p-5 text-left transition-colors ${studentView === "ready"
                                            // ? "border-green-500 ring-2 ring-green-500"
                                            ? "border-emerald-600 emerald-100"
                                            : "border-green-200"
                                            } bg-green-50 hover:bg-green-100`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <p className="text-sm text-green-700">
                                                Ready for Account Generation
                                            </p>
                                            <CheckCircle2 className="text-green-600" size={22} />
                                        </div>
                                        <h3 className="text-3xl font-bold text-green-700 mt-3">
                                            {readyCount}
                                        </h3>
                                        <p className="text-xs text-green-700 mt-2">
                                            Eligible students without accounts
                                        </p>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setStudentView("pending")}
                                        className={`rounded-xl border p-5 text-left transition-colors ${studentView === "pending"
                                            ? "border-red-500 ring-red-500"
                                            : "border-red-200"
                                            } bg-red-50 hover:bg-red-100`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <p className="text-sm text-red-700">
                                                Not Ready for Account Generation
                                            </p>
                                            {studentView === "pending" ? (
                                                <ChevronUp className="text-red-600" size={22} />
                                            ) : (
                                                <ChevronDown className="text-red-600" size={22} />
                                            )}
                                        </div>
                                        <h3 className="text-3xl font-bold text-red-700 mt-3">
                                            {notReadyCount}
                                        </h3>
                                        <p className="text-xs text-red-700 mt-2">
                                            Informational: setup is pending
                                        </p>
                                    </button>

                                    {/* <button
                                        type="button"
                                        onClick={() => setStudentView("provisioned")}
                                        className={`rounded-xl border p-5 text-left transition-colors ${studentView === "provisioned"
                                            ? "border-blue-500 ring-2 ring-blue-500"
                                            : "border-blue-200"
                                            } bg-blue-50 hover:bg-blue-100`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <p className="text-sm text-blue-700">
                                                Accounts Generated
                                            </p>
                                            <ShieldCheck className="text-blue-600" size={22} />
                                        </div>
                                        <h3 className="text-3xl font-bold text-blue-700 mt-3">
                                            {provisionedCount}
                                        </h3>
                                        <p className="text-xs text-blue-700 mt-2">
                                            Students with login accounts
                                        </p>
                                    </button> */}


                                    <button
                                        type="button"
                                        onClick={() => setStudentView("provisioned")}
                                        className={`rounded-xl border p-5 text-left transition-colors ${studentView === "provisioned"
                                            // ? "border-gray-500 ring-2 ring-gray-500"
                                            ? "border-emerald-600 emerald-100"
                                            : "border-gray-200"
                                            } bg-white hover:bg-gray-50`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <p className="text-sm text-gray-500">
                                                Accounts Generated
                                            </p>
                                            <ShieldCheck className="text-gray-400" size={22} />
                                        </div>
                                        <h3 className="text-3xl font-bold text-gray-900 mt-3">
                                            {provisionedCount}
                                        </h3>
                                        <p className="text-xs text-gray-500 mt-2">
                                            Students with login accounts
                                        </p>
                                    </button>



                                </div>

                                {/* Current List */}
                                <div className="rounded-xl border border-gray-200 overflow-hidden">
                                    <div className="p-4 border-b border-gray-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                                        <div>
                                            <h3 className="font-semibold text-gray-900">
                                                {studentView === "ready"
                                                    ? "Eligible Students"
                                                    : studentView === "pending"
                                                        ? "Students Not Ready for Account Generation"
                                                        : "Students with Generated Accounts"}
                                            </h3>
                                            <p className="text-sm text-gray-500 mt-1">
                                                {studentView === "ready"
                                                    ? "Select students to generate their login accounts."
                                                    : studentView === "pending"
                                                        ? "These students are excluded from account generation until their requirements are completed."
                                                        : "Select students to regenerate temporary passwords."}
                                            </p>
                                        </div>

                                        <span className="text-sm text-gray-500">
                                            {activeViewStudents.length} Students
                                        </span>
                                    </div>

                                    {studentView === "ready" && (
                                        <div className="p-4 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center gap-3">
                                            <button
                                                type="button"
                                                onClick={toggleAllReady}
                                                disabled={!readyStudents.length}
                                                className="rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-white disabled:opacity-50"
                                            >
                                                {readyStudents.length > 0 &&
                                                    readyStudents.every((student) =>
                                                        selectedStudentIds.includes(student.id)
                                                    )
                                                    ? "Deselect All"
                                                    : "Select All Eligible"}
                                            </button>

                                            <span className="text-sm text-gray-600">
                                                {selectedStudentIds.length} selected
                                            </span>

                                            <button
                                                type="button"
                                                onClick={handleGenerateSelectedStudents}
                                                disabled={
                                                    !selectedStudentIds.length ||
                                                    isGenerating
                                                }
                                                className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
                                            >
                                                {isGenerating
                                                    ? "Generating..."
                                                    : `Generate Accounts (${selectedStudentIds.length})`}
                                            </button>
                                        </div>
                                    )}

                                    {studentView === "provisioned" && (
                                        <div className="p-4 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center gap-3">
                                            <button
                                                type="button"
                                                onClick={toggleAllProvisioned}
                                                disabled={!provisionedStudents.length}
                                                className="rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-white disabled:opacity-50"
                                            >
                                                {provisionedStudents.length > 0 &&
                                                    provisionedStudents.every((student) =>
                                                        selectedAccountStudentIds.includes(student.id)
                                                    )
                                                    ? "Deselect All"
                                                    : "Select All Accounts"}
                                            </button>

                                            <span className="text-sm text-gray-600">
                                                {selectedAccountStudentIds.length} selected
                                            </span>

                                            <button
                                                type="button"
                                                onClick={handleRegenerateSelectedPasswords}
                                                disabled={
                                                    !selectedAccountStudentIds.length ||
                                                    isRegenerating
                                                }
                                                //     className="rounded-lg border border-orange-500 text-orange-700 px-4 py-2 text-sm font-medium hover:bg-orange-50 disabled:opacity-50"
                                                // >
                                                className="rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
                                            >
                                                {isRegenerating
                                                    ? "Regenerating..."
                                                    : `Regenerate Passwords (${selectedAccountStudentIds.length})`}
                                            </button>
                                        </div>
                                    )}

                                    {activeViewStudents.length === 0 ? (
                                        <div className="p-10 text-center text-gray-500">
                                            {studentView === "ready"
                                                ? "There are currently no students ready for account generation."
                                                : studentView === "pending"
                                                    ? "There are no students with pending requirements."
                                                    : "No student accounts have been generated yet."}
                                        </div>
                                    ) : (
                                        <div className="overflow-x-auto">
                                            <table className="w-full min-w-[850px] text-sm">
                                                <thead className="bg-gray-50 text-gray-600">
                                                    <tr>
                                                        {studentView !== "pending" && (
                                                            <th className="px-4 py-3 text-center w-12">
                                                                Select
                                                            </th>
                                                        )}
                                                        <th className="px-4 py-3 text-left font-medium">
                                                            Admission No.
                                                        </th>
                                                        <th className="px-4 py-3 text-left font-medium">
                                                            Student Name
                                                        </th>
                                                        <th className="px-4 py-3 text-left font-medium">
                                                            Class
                                                        </th>
                                                        <th className="px-4 py-3 text-left font-medium">
                                                            Section
                                                        </th>
                                                        {studentView === "pending" ? (
                                                            <th className="px-4 py-3 text-left font-medium">
                                                                Pending Requirement
                                                            </th>
                                                        ) : studentView === "provisioned" ? (
                                                            <>
                                                                <th className="px-4 py-3 text-left font-medium">
                                                                    Username
                                                                </th>
                                                                <th className="px-4 py-3 text-left font-medium">
                                                                    Action
                                                                </th>
                                                            </>
                                                        ) : (
                                                            <th className="px-4 py-3 text-left font-medium">
                                                                Status
                                                            </th>
                                                        )}
                                                    </tr>
                                                </thead>

                                                <tbody className="divide-y divide-gray-100">
                                                    {activeViewStudents.map((student) => {
                                                        const studentClass =
                                                            getStudentClass(student);
                                                        const section =
                                                            getStudentSection(student);

                                                        return (
                                                            <tr
                                                                key={student.id}
                                                                className="hover:bg-gray-50"
                                                            >
                                                                {studentView !== "pending" && (
                                                                    <td className="px-4 py-3 text-center">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={
                                                                                studentView === "ready"
                                                                                    ? selectedStudentIds.includes(student.id)
                                                                                    : selectedAccountStudentIds.includes(student.id)
                                                                            }
                                                                            onChange={() =>
                                                                                studentView === "ready"
                                                                                    ? toggleStudentSelection(student.id)
                                                                                    : toggleAccountSelection(student.id)
                                                                            }
                                                                        />
                                                                    </td>
                                                                )}

                                                                <td className="px-4 py-3">
                                                                    {student.admission_no}
                                                                </td>

                                                                <td className="px-4 py-3 font-medium text-gray-900">
                                                                    {student.name}
                                                                </td>

                                                                <td className="px-4 py-3">
                                                                    {studentClass?.name || "Not assigned"}
                                                                </td>

                                                                <td className="px-4 py-3">
                                                                    {section?.name || "Not assigned"}
                                                                </td>

                                                                {studentView === "pending" ? (
                                                                    <td className="px-4 py-3">
                                                                        <span className="inline-flex items-center gap-2 text-red-700">
                                                                            <AlertCircle size={15} />
                                                                            {getEligibility(student, classes).reason}
                                                                        </span>
                                                                    </td>
                                                                ) : studentView === "provisioned" ? (
                                                                    <>
                                                                        <td className="px-4 py-3">
                                                                            {student.login_username}
                                                                        </td>
                                                                        <td className="px-4 py-3">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    handleRegenerateSinglePassword(student)
                                                                                }
                                                                                disabled={
                                                                                    processingStudentId === student.id ||
                                                                                    isRegenerating
                                                                                }
                                                                                //     className="inline-flex items-center gap-2 rounded-lg border border-orange-300 px-3 py-2 text-orange-700 hover:bg-orange-50 disabled:opacity-50"
                                                                                // >

                                                                                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 text-white px-4 py-2 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
                                                                            >

                                                                                <KeyRound size={15} />
                                                                                {processingStudentId === student.id
                                                                                    ? "Regenerating..."
                                                                                    : "Regenerate Password"}
                                                                            </button>
                                                                        </td>
                                                                    </>
                                                                ) : (
                                                                    <td className="px-4 py-3 text-green-700">
                                                                        <span className="inline-flex items-center gap-2">
                                                                            <CheckCircle2 size={15} />
                                                                            Ready
                                                                        </span>
                                                                    </td>
                                                                )}
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>

                                <div className="flex justify-end">
                                    <button
                                        type="button"
                                        onClick={loadStudentData}
                                        disabled={loading}
                                        className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                    >
                                        <RefreshCw size={16} />
                                        Refresh Student Data
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {activeTab === "teachers" && (
                    <div className="p-8 text-center text-gray-600">
                        Teacher account management will be implemented here.
                    </div>
                )}

                {activeTab === "parents" && (
                    <div className="p-5 space-y-6">
                        {parentLoading ? (
                            <div className="flex items-center justify-center gap-2 py-12 text-gray-500">
                                <Loader2 className="animate-spin" size={20} />
                                Loading parent account information...
                            </div>
                        ) : parentLoadError ? (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                                <div className="flex items-center gap-2 text-red-700">
                                    <AlertCircle size={20} />
                                    <p className="font-medium">{parentLoadError}</p>
                                </div>
                                <button type="button" onClick={handleRefreshParentData} className="mt-3 text-sm font-medium text-red-700 underline">
                                    Try again
                                </button>
                            </div>
                        ) : (
                            <>
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
                                    <button type="button" onClick={() => { setParentView("ready"); setSelectedParentStudentIds([]); }} className={`rounded-xl border p-5 text-left transition-colors ${parentView === "ready" ? "border-emerald-600 ring-1 ring-emerald-600" : "border-green-200"} bg-green-50 hover:bg-green-100`}>
                                        <div className="flex items-center justify-between"><p className="text-sm text-green-700">Ready to Generate</p><CheckCircle2 className="text-green-600" size={22} /></div>
                                        <h3 className="text-3xl font-bold text-green-700 mt-3">{parentReadyCount}</h3>
                                        <p className="text-xs text-green-700 mt-2">Eligible students without a student-parent link</p>
                                    </button>
                                    <button type="button" onClick={() => { setParentView("pending"); setSelectedParentStudentIds([]); }} className={`rounded-xl border p-5 text-left transition-colors ${parentView === "pending" ? "border-amber-500 ring-1 ring-amber-500" : "border-amber-200"} bg-amber-50 hover:bg-amber-100`}>
                                        <div className="flex items-center justify-between"><p className="text-sm text-amber-700">Setup Pending</p><KeyRound className="text-amber-600" size={22} /></div>
                                        <h3 className="text-3xl font-bold text-amber-700 mt-3">{parentPendingCount}</h3>
                                        <p className="text-xs text-amber-700 mt-2">Parent must complete password setup</p>
                                    </button>
                                    <button type="button" onClick={() => { setParentView("active"); setSelectedParentStudentIds([]); }} className={`rounded-xl border p-5 text-left transition-colors ${parentView === "active" ? "border-emerald-600 ring-1 ring-emerald-600" : "border-emerald-200"} bg-emerald-50 hover:bg-emerald-100`}>
                                        <div className="flex items-center justify-between"><p className="text-sm text-emerald-700">Accounts Active</p><ShieldCheck className="text-emerald-600" size={22} /></div>
                                        <h3 className="text-3xl font-bold text-emerald-700 mt-3">{parentActiveCount}</h3>
                                        <p className="text-xs text-emerald-700 mt-2">Parent setup completed</p>
                                    </button>
                                    <button type="button" onClick={() => { setParentView("review"); setSelectedParentStudentIds([]); }} className={`rounded-xl border p-5 text-left transition-colors ${parentView === "review" ? "border-red-500 ring-1 ring-red-500" : "border-red-200"} bg-red-50 hover:bg-red-100`}>
                                        <div className="flex items-center justify-between"><p className="text-sm text-red-700">Needs Review</p><AlertCircle className="text-red-600" size={22} /></div>
                                        <h3 className="text-3xl font-bold text-red-700 mt-3">{parentReviewCount}</h3>
                                        <p className="text-xs text-red-700 mt-2">Existing link or membership issue</p>
                                    </button>
                                    <button type="button" onClick={() => { setParentView("ineligible"); setSelectedParentStudentIds([]); }} className={`rounded-xl border p-5 text-left transition-colors ${parentView === "ineligible" ? "border-amber-500 ring-1 ring-amber-500" : "border-amber-200"} bg-amber-50 hover:bg-amber-100`}>
                                        <div className="flex items-center justify-between"><p className="text-sm text-amber-700">Not Eligible</p><AlertCircle className="text-amber-600" size={22} /></div>
                                        <h3 className="text-3xl font-bold text-amber-700 mt-3">{parentIneligibleCount}</h3>
                                        <p className="text-xs text-amber-700 mt-2">Inactive or missing parent details</p>
                                    </button>
                                </div>

                                <div className="flex justify-end">
                                    <button type="button" onClick={handleRefreshParentData} disabled={parentLoading || loading} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                                        <RefreshCw size={16} /> Refresh Parent Data
                                    </button>
                                </div>

                                <div className="rounded-xl border border-gray-200 overflow-hidden">
                                    <div className="p-4 border-b border-gray-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                                        <div>
                                            <h3 className="font-semibold text-gray-900">{parentView === "ready" ? "Students Ready for Parent Account Generation" : parentView === "pending" ? "Parents with Setup Pending" : parentView === "active" ? "Students with Active Parent Accounts" : parentView === "ineligible" ? "Students Not Eligible for Parent Account Setup" : "Parent Accounts Requiring Review"}</h3>
                                            <p className="text-sm text-gray-500 mt-1">{parentView === "ineligible" ? "These students are inactive or have missing/invalid parent details. Review the reason in the Status column." : "Select students to perform the relevant parent account action. Maximum 100 per operation."}</p>
                                        </div>
                                        <span className="text-sm text-gray-500">
                                            {parentStudentsByView.length} Students
                                        </span>
                                    </div>

                                    {parentView !== "review" && parentView !== "ineligible" && (
                                        <div className="p-4 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center gap-3">
                                            <button
                                                type="button"
                                                onClick={toggleAllParentStudents}
                                                disabled={!parentStudentsByView.length}
                                                className="rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-white disabled:opacity-50"
                                            >
                                                {parentStudentsByView.length > 0 && parentStudentsByView.every((student) => selectedParentStudentIds.includes(student.id))
                                                    ? "Deselect All"
                                                    : "Select All"}
                                            </button>
                                            <span className="text-sm text-gray-600">
                                                {selectedParentStudentIds.length} selected
                                            </span>
                                        </div>
                                    )}

                                    {parentStudentsByView.length === 0 ? (
                                        <div className="py-12 text-center text-gray-500">No students found in this category.</div>
                                    ) : (
                                        <div className="overflow-x-auto">
                                            <table className="w-full min-w-[900px] text-sm">
                                                <thead className="bg-gray-50 text-gray-600">
                                                    <tr>
                                                        {parentView !== "review" && parentView !== "ineligible" && <th className="px-4 py-3 text-center w-12">Select</th>}
                                                        <th className="px-4 py-3 text-left font-medium">Admission No.</th>
                                                        <th className="px-4 py-3 text-left font-medium">Student Name</th>
                                                        <th className="px-4 py-3 text-left font-medium">Parent Name</th>
                                                        <th className="px-4 py-3 text-left font-medium">Parent Email</th>
                                                        <th className="px-4 py-3 text-left font-medium">Relationship</th>
                                                        <th className="px-4 py-3 text-left font-medium">Status</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-gray-100">
                                                    {parentStudentsByView.map((student) => {
                                                        const parentStatus = parentStatusByStudent.get(student.id)!;
                                                        const canSelect = parentView === "ready" || parentView === "pending" || parentView === "active";
                                                        return (
                                                            <tr key={student.id} className="hover:bg-gray-50">
                                                                {canSelect && <td className="px-4 py-3 text-center"><input type="checkbox" checked={selectedParentStudentIds.includes(student.id)} onChange={() => toggleParentStudentSelection(student.id)} className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500" /></td>}
                                                                <td className="px-4 py-3 text-gray-600">{student.admission_no}</td>
                                                                <td className="px-4 py-3 font-medium text-gray-900">{student.name}</td>
                                                                <td className="px-4 py-3 text-gray-700">{student.parent_name || "—"}</td>
                                                                <td className="px-4 py-3 text-gray-600">{student.parent_email || "—"}</td>
                                                                <td className="px-4 py-3 capitalize text-gray-600">{student.parent_relationship || "—"}</td>
                                                                <td className="px-4 py-3">
                                                                    {parentView === "ready" ? <span className="inline-flex items-center gap-2 text-green-700"><CheckCircle2 size={15} /> {parentStatus.account ? "Existing Account — Ready to Link" : "Ready to Generate"}</span> : parentView === "pending" ? <span className="inline-flex items-center gap-2 text-amber-700"><KeyRound size={15} /> Setup Pending</span> : parentView === "active" ? <span className="inline-flex items-center gap-2 text-emerald-700"><ShieldCheck size={15} /> Active</span> : <span className="inline-flex items-center gap-2 text-red-700"><AlertCircle size={15} /> {parentStatus.reason}</span>}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>

                                {parentView === "ready" && <div className="flex flex-wrap items-center justify-end gap-3"><button type="button" onClick={() => handleParentAction("generate")} disabled={!selectedParentStudentIds.length || parentActionLoading} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{parentActionLoading ? <Loader2 className="animate-spin" size={16} /> : <UserRound size={16} />} Generate / Link Parent Accounts</button></div>}
                                {parentView === "pending" && <div className="flex justify-end"><button type="button" onClick={() => handleParentAction("resend")} disabled={!selectedParentStudentIds.length || parentActionLoading} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{parentActionLoading ? <Loader2 className="animate-spin" size={16} /> : <RefreshCw size={16} />} Resend Setup Emails</button></div>}
                                {parentView === "active" && <div className="flex justify-end"><button type="button" onClick={() => handleParentAction("reset")} disabled={!selectedParentStudentIds.length || parentActionLoading} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{parentActionLoading ? <Loader2 className="animate-spin" size={16} /> : <KeyRound size={16} />} Send Password Reset Emails</button></div>}
                                <p className="text-xs text-gray-500">Parent accounts are shared by normalized email address. If siblings use the same parent email, the existing parent login is reused and each student receives a separate link.</p>
                            </>
                        )}
                    </div>
                )}
            </div>

            {/* Generated Credentials Modal */}
            {credentialModalData && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                    <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-xl">
                        <div className="flex items-center justify-between border-b p-5">
                            <div>
                                <h2 className="text-xl font-semibold text-gray-900">
                                    Account Credentials
                                </h2>
                                <p className="text-sm text-gray-500 mt-1">
                                    Save these temporary credentials securely.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setCredentialModalData(null)}
                                className="rounded-lg p-2 hover:bg-gray-100"
                                aria-label="Close credentials"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            {credentialModalData.credentials.length > 0 && (
                                <>
                                    <div className="flex items-center justify-between gap-3">
                                        <p className="font-medium text-green-700">
                                            Successful: {credentialModalData.credentials.length}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={copyCredentials}
                                            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50"
                                        >
                                            <Copy size={15} />
                                            Copy All Credentials
                                        </button>
                                    </div>

                                    {credentialModalData.credentials.map((item) => (
                                        <div
                                            key={item.studentId}
                                            className="rounded-lg border border-gray-200 p-4 space-y-2"
                                        >
                                            <p className="font-semibold text-gray-900">
                                                {item.studentName}
                                            </p>
                                            <p className="text-sm text-gray-600">
                                                School Code: {item.schoolCode}
                                            </p>
                                            <p className="text-sm text-gray-600">
                                                Username: <strong>{item.username}</strong>
                                            </p>
                                            <p className="text-sm text-gray-600">
                                                Temporary Password:{" "}
                                                <strong>{item.temporaryPassword}</strong>
                                            </p>
                                        </div>
                                    ))}

                                    <p className="text-xs text-amber-700">
                                        Students must change their temporary password after their first login.
                                    </p>
                                </>
                            )}

                            {credentialModalData.failures.length > 0 && (
                                <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                                    <p className="font-medium text-red-700 mb-2">
                                        Failed: {credentialModalData.failures.length}
                                    </p>
                                    {credentialModalData.failures.map((failure, index) => (
                                        <p
                                            key={`${failure.studentName}-${index}`}
                                            className="text-sm text-red-700"
                                        >
                                            {failure.studentName}: {failure.error}
                                        </p>
                                    ))}
                                </div>
                            )}

                            {/* <div className="flex justify-end">
                                <button
                                    type="button"
                                    onClick={() => setCredentialModalData(null)}
                                    className="rounded-lg bg-gray-900 px-5 py-2 text-white hover:bg-gray-800"
                                >
                                    Close
                                </button>
                            </div> */}


                            <div className="flex flex-wrap justify-end gap-3 pt-3 border-t border-gray-200">
                                <button
                                    type="button"
                                    onClick={copyCredentials}
                                    disabled={!credentialModalData.credentials.length}
                                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                    <Copy size={16} />
                                    Copy All Credentials
                                </button>

                                <button
                                    type="button"
                                    onClick={downloadCredentialsCSV}
                                    disabled={!credentialModalData.credentials.length}
                                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                    <RefreshCw size={16} />
                                    Download CSV
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setCredentialModalData(null)}
                                    className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700"
                                >
                                    Close
                                </button>
                            </div>


                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
