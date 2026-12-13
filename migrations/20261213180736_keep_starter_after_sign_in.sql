-- Admin-issued passwords stay readable after the investor signs in (owner's request, 14 December 2026). They are still
-- removed when the password changes (a password the investor chooses is never stored readably), on deactivation or a
-- role change.
DROP TRIGGER IF EXISTS retire_investor_starter ON public.users;--> statement-breakpoint
CREATE TRIGGER retire_investor_starter
AFTER UPDATE OF password_hash, deactivated_at, role ON public.users
FOR EACH ROW WHEN (OLD.password_hash IS DISTINCT FROM NEW.password_hash OR NEW.deactivated_at IS NOT NULL OR NEW.role <> 'investor')
EXECUTE FUNCTION public.retire_investor_starter();
