-- mark_shared_lesson_requirement_completed is only called from SECURITY DEFINER
-- wrappers and triggers, not from client RPCs. Revoke PUBLIC/anon/authenticated
-- EXECUTE so it cannot be invoked via PostgREST. Keep service_role.

revoke execute on function public.mark_shared_lesson_requirement_completed(uuid, uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function public.mark_shared_lesson_requirement_completed(uuid, uuid, uuid, text)
  to service_role;
