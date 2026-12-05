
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

function getBearerToken(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }

  return authorization.substring(7).trim() || null;
}

async function verifyParent(token: string) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    throw new Error("Missing Supabase environment variables.");
  }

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
    return { error: "Invalid or expired session.", status: 401 as const };
  }

  const adminClient = createAdminClient();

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
    console.error("Parent membership check failed:", membershipError);
    return { error: "Unable to verify parent access.", status: 500 as const };
  }

  if (!membership) {
    return { error: "Active parent membership not found.", status: 403 as const };
  }

  const { data: parentAccount, error: parentError } =
    await adminClient
      .from("parent_accounts")
      .select("id, is_active, must_change_password")
      .eq("user_id", user.id)
      .maybeSingle();

  if (parentError) {
    console.error("Parent account lookup failed:", parentError);
    return { error: "Unable to verify parent account.", status: 500 as const };
  }

  if (!parentAccount || !parentAccount.is_active) {
    return { error: "Parent account is inactive or unavailable.", status: 403 as const };
  }

  return {
    userId: user.id,
    adminClient,
    parentAccount,
  };
}

export async function GET(request: NextRequest) {
  try {
    const token = getBearerToken(request);

    if (!token) {
      return NextResponse.json(
        { error: "Authorization token is required." },
        { status: 401 }
      );
    }

    const result = await verifyParent(token);

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({
      mustChangePassword: result.parentAccount.must_change_password,
    });
  } catch (error) {
    console.error("Parent password status error:", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const token = getBearerToken(request);

    if (!token) {
      return NextResponse.json(
        { error: "Authorization token is required." },
        { status: 401 }
      );
    }

    const result = await verifyParent(token);

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    let body: { action?: string; claimToken?: string };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request body." },
        { status: 400 }
      );
    }

    const { action, claimToken } = body;

    if (!["claim", "complete", "release"].includes(action ?? "")) {
      return NextResponse.json(
        { error: "Invalid password setup action." },
        { status: 400 }
      );
    }

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!claimToken || !uuidRegex.test(claimToken)) {
      return NextResponse.json(
        { error: "Invalid claim token." },
        { status: 400 }
      );
    }

    const rpcName = {
      claim: "claim_parent_password_setup",
      complete: "complete_parent_password_setup",
      release: "release_parent_password_setup",
    }[action as "claim" | "complete" | "release"];

    const { data, error } = await result.adminClient.rpc(rpcName, {
      p_user_id: result.userId,
      p_claim_token: claimToken,
    });

    if (error) {
      console.error("Parent password setup RPC failed:", error);

      return NextResponse.json(
        { error: "Unable to process password setup." },
        { status: 500 }
      );
    }

    if (data !== true) {
      return NextResponse.json(
        {
          error:
            action === "claim"
              ? "Password setup is already in progress. Please try again later."
              : "Password setup could not be completed.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Parent password setup error:", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}
