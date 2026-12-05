import { getCurrentSchoolMembership } from "@/lib/getCurrentSchoolMembership";

export type UserRole = "admin" | "teacher" | "student" | "parent";

export async function getUserRole(): Promise<UserRole | null> {
    const { membership, error } =
        await getCurrentSchoolMembership();

    if (error || !membership) {
        console.error(
            "Could not load user role:",
            error
        );

        return null;
    }

    const role = membership.role;

    if (
        role !== "admin" &&
        role !== "teacher" &&
        role !== "student" &&
        role !== "parent"
    ) {
        return null;
    }

    return role;
}
