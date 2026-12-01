-- These SECURITY DEFINER functions bypass RLS and trust server-supplied IDs.
-- Only backend routes using the service-role client may invoke them. Application
-- super_admin is NOT a database service role: browser admins are blocked too.
-- Apply as the function owner after 0006. No function bodies are replaced.
BEGIN;

-- Revoke PUBLIC inheritance AND explicit Supabase browser-role grants.
REVOKE ALL PRIVILEGES ON FUNCTION
  public.create_atomic_checkout(uuid, uuid, public.payment_method, text, text),
  public.restore_inventory_for_merchant_order(uuid),
  public.award_zelvo_order_points(uuid, uuid, integer)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.create_atomic_checkout(uuid, uuid, public.payment_method, text, text),
  public.restore_inventory_for_merchant_order(uuid),
  public.award_zelvo_order_points(uuid, uuid, integer)
TO service_role;

-- A trigger executes through its existing binding, not a browser RPC. Removing
-- direct execution does not prevent auth.users inserts from provisioning users.
REVOKE ALL PRIVILEGES ON FUNCTION public.handle_new_auth_user()
FROM PUBLIC, anon, authenticated, service_role;

-- Keep pg_catalog first and pg_temp last, preventing temporary objects from
-- taking precedence in privileged function name resolution.
ALTER FUNCTION public.create_atomic_checkout(uuid, uuid, public.payment_method, text, text)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.restore_inventory_for_merchant_order(uuid)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.award_zelvo_order_points(uuid, uuid, integer)
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.handle_new_auth_user()
  SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.has_app_role(public.app_role)
  SET search_path = pg_catalog, public, pg_temp;

-- has_app_role intentionally remains browser-callable: RLS and middleware use
-- it to check only auth.uid()'s roles; it accepts no target user ID and writes
-- nothing. Public discovery policies also invoke it for anonymous requests.
GRANT EXECUTE ON FUNCTION public.has_app_role(public.app_role)
TO anon, authenticated, service_role;

COMMIT;
