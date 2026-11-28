-- REVIEW CANDIDATE: exact anchors taken from the read-only hosted catalog
-- on 2026-11-28. No production migration. Fails closed on function drift.
-- Security-definer RPCs bypass ordinary RLS, so direct table policies alone
-- are insufficient. This patch retains signatures, return types and grants.
do $$
declare p record; f text; patched text; spec record; matches int;
begin
 for spec in select * from (values
 ('get_pass_with_count(text)','where vp.qr_token = p_qr_token;','where vp.qr_token = p_qr_token and public.entry_directory_origin_visible_v3(vp.community_id);'),
 ('get_visit_group_details_v2(uuid)','where vg.id = p_group_id;','where vg.id = p_group_id and public.entry_directory_origin_visible_v3(vg.community_id);'),
 ('get_visit_group_details_v2(uuid)','where vgm.visit_group_id = p_group_id;','where vgm.visit_group_id = p_group_id and v_group is not null;'),
 ('cancel_pass(uuid)', 'if v_pass.created_by <> v_auth_user then', 'if v_pass.created_by <> v_auth_user or not public.entry_directory_origin_visible_v3(v_pass.community_id) then'),
 ('cancel_visit_group(uuid)', '    vg.id,', '    vg.id,'||chr(10)||'    vg.community_id,'),
 ('cancel_visit_group(uuid)', 'if v_group.created_by <> v_user_id then','if v_group.created_by <> v_user_id or not public.entry_directory_origin_visible_v3(v_group.community_id) then'),
 ('update_visit_group_window(uuid)', '    vg.id,'||chr(10)||'    vg.created_by,','    vg.id,'||chr(10)||'    vg.community_id,'||chr(10)||'    vg.created_by,'),
 ('update_visit_group_window(uuid)', 'if v_group.created_by <> v_user_id then','if v_group.created_by <> v_user_id or not public.entry_directory_origin_visible_v3(v_group.community_id) then'),
 ('add_guests_to_visit_group(uuid,text[])','if v_group.created_by <> v_user_id then','if v_group.created_by <> v_user_id or not public.entry_directory_origin_visible_v3(v_group.community_id) then'),
 ('get_resident_live_activity(integer)','where vp.created_by = v_user_id','where vp.created_by = v_user_id and public.entry_directory_origin_visible_v3(vp.community_id)'),
 ('get_resident_live_activity(integer)','where vg.created_by = v_user_id','where vg.created_by = v_user_id and public.entry_directory_origin_visible_v3(vg.community_id)'),
 ('get_resident_live_activity(integer)','where afv.created_by = v_user_id','where afv.created_by = v_user_id and public.entry_directory_origin_visible_v3(afv.community_id)'),
 ('list_my_facility_reservations()','WHERE fr.resident_user_id = auth.uid()','WHERE fr.resident_user_id = auth.uid() AND public.entry_directory_origin_visible_v3(fr.community_id)'),
 ('cancel_facility_reservation(uuid)','v_is_admin := public.core_is_admin(v_res.community_id);','IF NOT public.entry_directory_origin_visible_v3(v_res.community_id) THEN RAISE EXCEPTION ''Origin community unavailable'' USING ERRCODE = ''42501''; END IF;'||chr(10)||'  v_is_admin := public.core_is_admin(v_res.community_id);'),
 ('list_resident_favorites(uuid)','  return query','  if not public.entry_directory_origin_visible_v3(p_community_id) then raise exception ''Origin community unavailable'' using errcode=''42501''; end if;'||chr(10)||'  return query'),
 ('upsert_resident_favorite(uuid,integer,text)','  if p_position < 1','  if not public.entry_directory_origin_visible_v3(p_community_id) then raise exception ''Origin community unavailable'' using errcode=''42501''; end if;'||chr(10)||'  if p_position < 1'),
 ('delete_resident_favorite(uuid,integer)','  if p_position < 1','  if not public.entry_directory_origin_visible_v3(p_community_id) then raise exception ''Origin community unavailable'' using errcode=''42501''; end if;'||chr(10)||'  if p_position < 1')
 ) as v(signature,anchor,replacement)
 loop
   -- Function body line endings normalized for deterministic anchor checks.
   select replace(pg_get_functiondef(to_regprocedure('public.'||spec.signature)),chr(13),'') into f;
   if f is null then raise exception 'Missing RPC %',spec.signature; end if;
   -- The cancel-group projection must not change its RETURN QUERY projection.
   if spec.signature='cancel_visit_group(uuid)' and spec.anchor='    vg.id,' then
     spec.anchor:='    vg.id,'||chr(10)||'    vg.created_by,';
     spec.replacement:='    vg.id,'||chr(10)||'    vg.community_id,'||chr(10)||'    vg.created_by,';
   end if;
   matches:=(length(f)-length(replace(f,spec.anchor,'')))/length(spec.anchor);
   if matches<>1 then raise exception 'Unexpected RPC anchor count %: %',spec.signature,matches; end if;
   patched:=replace(f,spec.anchor,spec.replacement);
   execute patched;
 end loop;
end $$;
