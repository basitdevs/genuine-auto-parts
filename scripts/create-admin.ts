/**
 * Create an admin (or staff) user, or promote an existing account:
 *   npm run admin:create -- you@example.com            → role admin
 *   npm run admin:create -- you@example.com staff      → role staff
 *
 * Asks for a password (hidden) when the email has no account yet. The new user is
 * pre-confirmed, so no confirmation email is sent. Uses SUPABASE_SERVICE_ROLE_KEY from
 * .env.local; the service role is allowed to change roles (profiles_guard_role, 0600).
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline";

config({ path: ".env.local", quiet: true });

const [emailArg, roleArg = "admin"] = process.argv.slice(2);
const email = emailArg?.trim().toLowerCase();
const role = roleArg.trim().toLowerCase();

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (role !== "admin" && role !== "staff")) {
  console.error("Usage: npm run admin:create -- <email> [admin|staff]");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

/** Reads a line from the terminal without echoing it. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
    out._writeToOutput = (s: string) => {
      if (s.includes(question)) out.output.write(s);
      else if (s === "\r\n" || s === "\n") out.output.write(s);
      else out.output.write("*".repeat(s.length));
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function findUser(target: string) {
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === target);
    if (hit || data.users.length < 200) return hit ?? null;
  }
}

async function main() {
  let user = await findUser(email);

  if (user) {
    console.log(`Found an existing account for ${email}.`);
  } else {
    const password = await askHidden(`Password for ${email} (min 8 characters): `);
    if (password.length < 8) throw new Error("Password must be at least 8 characters.");
    const again = await askHidden("Repeat password: ");
    if (again !== password) throw new Error("Passwords don't match.");

    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    user = data.user;
    console.log(`Created and confirmed ${email}.`);
  }

  // The handle_new_user trigger normally creates the profile; upsert in case it didn't.
  const { error: upsertError } = await db
    .from("profiles")
    .upsert({ id: user.id, email, role }, { onConflict: "id" });
  if (upsertError) throw upsertError;

  const { data: profile, error: readError } = await db.from("profiles").select("email, role").eq("id", user.id).single();
  if (readError) throw readError;
  if (profile.role !== role) throw new Error(`Role is still "${profile.role}"; expected "${role}".`);

  console.log(`✓ ${profile.email} is now ${role}. Sign in at /admin/login.`);
}

main().catch((err: unknown) => {
  console.error("✗", err instanceof Error ? err.message : err);
  process.exit(1);
});
