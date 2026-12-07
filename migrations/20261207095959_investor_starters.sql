CREATE TABLE public.investor_starters (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  ciphertext text NOT NULL
);
--> statement-breakpoint
ALTER TABLE public.investor_starters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.investor_starters FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- Even an older app instance or a maintenance script must retire an issued password.
CREATE FUNCTION public.retire_investor_starter() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  DELETE FROM public.investor_starters WHERE user_id = NEW.id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER retire_investor_starter
AFTER UPDATE OF password_hash, last_login_at, deactivated_at, role ON public.users
FOR EACH ROW WHEN (OLD.password_hash IS DISTINCT FROM NEW.password_hash OR
  OLD.last_login_at IS DISTINCT FROM NEW.last_login_at OR NEW.deactivated_at IS NOT NULL OR NEW.role <> 'investor')
EXECUTE FUNCTION public.retire_investor_starter();
