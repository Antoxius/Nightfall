import assert from "node:assert/strict";
import { test } from "node:test";
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

nextEnv.loadEnvConfig(process.cwd());

const {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
  NIGHTFALL_STAGING_TEST_CONFIRM: confirmation,
  NIGHTFALL_TEST_EMAIL_A: emailA,
  NIGHTFALL_TEST_PASSWORD_A: passwordA,
  NIGHTFALL_TEST_EMAIL_B: emailB,
  NIGHTFALL_TEST_PASSWORD_B: passwordB,
} = process.env;

test("staging API enforces access-request permissions for real sessions", async () => {
  assert.equal(confirmation, "nightfall-staging", "Confirm the project is disposable staging");
  assert.ok(url && key && emailA && passwordA && emailB && passwordB, "Staging URL, key, and both test accounts are required");
  assert.notEqual(emailA, emailB, "Use two separate test accounts");

  const client = () => createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const anonymous = client();
  const a = client();
  const b = client();
  const login = async (supabase, email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    assert.ok(!error, "Test account sign-in failed");
    const verified = await supabase.auth.getUser();
    assert.ok(!verified.error, "Test account could not be verified");
    assert.ok(verified.data.user?.id, "Test account has no user ID");
    return verified.data.user.id;
  };
  const idA = await login(a, emailA, passwordA);
  const idB = await login(b, emailB, passwordB);
  assert.notEqual(idA, idB, "The test accounts must have different IDs");

  const denied = (result, description) => {
    assert.equal(result.error?.code, "42501", `${description} must be denied`);
  };
  denied(await anonymous.from("access_requests").select("*"), "Anonymous read");
  for (const [supabase, id] of [[a, idA], [b, idB]]) {
    const existing = await supabase.from("access_requests").select("user_id").eq("user_id", id);
    assert.ok(!existing.error, "Could not check the test account");
    assert.equal(existing.data.length, 0, "Use fresh test accounts without access requests");
  }
  denied(await a.from("access_requests").insert({ user_id: idB }), "Requesting for another user");
  denied(await a.from("access_requests").insert({ user_id: idA, status: "approved" }), "Choosing an approved status");

  for (const [supabase, id] of [[a, idA], [b, idB]]) {
    const created = await supabase.from("access_requests").insert({ user_id: id });
    assert.ok(!created.error, "Own pending request could not be created");
    const own = await supabase.from("access_requests").select("user_id,status").eq("user_id", id).single();
    assert.ok(!own.error, "Own request could not be read");
    assert.equal(own.data.status, "pending");
  }
  const other = await a.from("access_requests").select("user_id").eq("user_id", idB);
  assert.ok(!other.error, "Cross-user read failed unexpectedly");
  assert.equal(other.data.length, 0, "Another user's request must not be visible");
  if (process.env.NIGHTFALL_TEST_OWNER_POLICY === "yes") {
    const ownerRecord = await a.from("site_owner").select("user_id");
    assert.ok(!ownerRecord.error, "Could not check the owner policy");
    assert.equal(ownerRecord.data.length, 0, "A non-owner must not see the owner account");
    const ownerAuthorization = await a.rpc("is_verified_owner");
    assert.ok(!ownerAuthorization.error, "Could not check owner authorization");
    assert.equal(ownerAuthorization.data, false, "A non-owner must not have owner access");
    denied(await a.from("site_owner").insert({ user_id: idA, discord_id: "not-an-owner" }), "Assigning an owner");
  }
  const update = await a.from("access_requests").update({ status: "approved" }).eq("user_id", idA).select("user_id");
  if (update.error) denied(update, "Updating a request");
  else assert.equal(update.data.length, 0, "Updating a request must not affect any rows");
  const unchanged = await a.from("access_requests").select("status").eq("user_id", idA).single();
  assert.ok(!unchanged.error, "Could not verify the request status");
  assert.equal(unchanged.data.status, "pending");
  denied(await a.from("access_requests").delete().eq("user_id", idA), "Deleting a request");
});
