import { cookies } from "next/headers";
import { getAuth } from "../lib/auth.ts";

export const dynamic = "force-dynamic";

export default async function Home() {
  const auth = await getAuth();
  const jar = await cookies();
  // The session read goes through the authoritative database store, exactly
  // like the auth.handler route below; no cookie cache is involved.
  const session = await auth.getSession(
    new Request("http://localhost/", { headers: { cookie: jar.toString() } }),
  );

  return (
    <main>
      <h1>Uzi auth example</h1>
      {session ? (
        <>
          <p>
            Signed in as {session.user.email}. Sessions are read from the database on
            every request, so revocation and expiry take effect immediately.
          </p>
          <form method="post" action="/api/auth/sign-out">
            <button type="submit">Sign out</button>
          </form>
        </>
      ) : (
        <p>
          Not signed in. Create an account by POSTing JSON to{" "}
          <code>/api/auth/sign-up/email</code>, then read the session with{" "}
          <code>/api/auth/get-session</code>. See the README and{" "}
          <code>docs/guides/authentication.md</code>.
        </p>
      )}
    </main>
  );
}