CREATE SEQUENCE "public"."access_password_numbers" INCREMENT BY 1 MINVALUE 0 MAXVALUE 9223372036854775807 START WITH 0 CACHE 1;
-- Only the Next.js server may use this counter.
REVOKE ALL ON SEQUENCE public.access_password_numbers FROM PUBLIC, anon, authenticated;
