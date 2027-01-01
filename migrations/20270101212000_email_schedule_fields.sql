-- Add authoritative event end times to transactional email contexts.
-- The existing event schedule is stored in gp_events.starts_at / ends_at.
DO $email_schedule_migration$
DECLARE
  signature regprocedure;
  function_definition text;
  updated_definition text;
  signatures regprocedure[] := ARRAY[
    'public.gp_email_manual_pass_context(uuid,uuid)'::regprocedure,
    'public.gp_email_public_context(text)'::regprocedure,
    'public.gp_email_admin_context(uuid,uuid,text)'::regprocedure,
    'public.gp_email_payment_context(uuid)'::regprocedure
  ];
BEGIN
  FOREACH signature IN ARRAY signatures LOOP
    function_definition := pg_get_functiondef(signature);
    updated_definition := replace(
      function_definition,
      '''event_starts_at'',e.starts_at',
      '''event_starts_at'',e.starts_at,''event_ends_at'',e.ends_at'
    );
    updated_definition := replace(
      updated_definition,
      '''event_starts_at'', e.starts_at',
      '''event_starts_at'', e.starts_at,''event_ends_at'',e.ends_at'
    );
    IF updated_definition = function_definition THEN
      RAISE EXCEPTION 'Could not add event end time to %', signature;
    END IF;
    EXECUTE updated_definition;
  END LOOP;
END;
$email_schedule_migration$;
