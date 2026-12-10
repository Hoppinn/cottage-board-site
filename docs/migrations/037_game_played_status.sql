begin;

-- Keep the original game identifiers in the three source tables.
create table public.game_status_catalogue (
  slug text primary key,
  bgg_id text,
  names text[] not null
);
alter table public.game_status_catalogue enable row level security;

create table public.game_status_catalogue_aliases (
  alias_type text not null,
  alias text not null,
  slug text not null references public.game_status_catalogue(slug),
  primary key (alias_type, alias, slug)
);
alter table public.game_status_catalogue_aliases enable row level security;

create table public.game_played_marks (
  game_key text not null,
  user_id text not null,
  marked_at timestamptz not null default now(),
  game_label text,
  primary key (game_key, user_id)
);
create index game_played_marks_user_idx on public.game_played_marks (user_id);
alter table public.game_played_marks enable row level security;

-- Retain imported reactions and keep a copy of those suppressed by records or backfill.
create table public.game_curious_status_archive (
  like public.game_curious including defaults,
  removed_at timestamptz not null default now(),
  record_id bigint,
  primary key (id)
);
alter table public.game_curious_status_archive enable row level security;

create function public.game_status_name(value text) returns text
language sql immutable strict set search_path = ''
as $$ select lower(normalize(regexp_replace(value, '^[[:space:]]+|[[:space:]]+$', '', 'g'))) $$;

create function public.game_status_member_name(value text) returns text
language sql immutable strict set search_path = ''
as $$ select lower(regexp_replace(value, '[[:space:]]+', '', 'g')) $$;

create function public.game_status_key(value text, custom_name text default null) returns text
language sql stable set search_path = ''
as $$
  select coalesce(
    (select 'id:' || slug from public.game_status_catalogue where slug = value),
    (select 'id:' || min(slug) from public.game_status_catalogue_aliases
      where alias_type = 'bgg' and alias = value having count(*) = 1),
    (select 'id:' || min(slug) from public.game_status_catalogue_aliases
      where alias_type = 'name' and alias = public.game_status_name(coalesce(value, custom_name))
      having count(*) = 1),
    case when value ~ '^[0-9]+$' then 'raw:' || value
         else 'name:' || nullif(public.game_status_name(coalesce(value, custom_name)), '') end
  )
$$;

create function public.sync_game_status_catalogue(entries jsonb) returns void
language plpgsql set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(716492);

  insert into public.game_status_catalogue (slug, bgg_id, names)
  select slug, bgg_id, names
  from jsonb_to_recordset(entries) as entry(slug text, bgg_id text, names text[])
  on conflict (slug) do update
  set bgg_id = excluded.bgg_id,
      names = array(select distinct unnest(public.game_status_catalogue.names || excluded.names));

  delete from public.game_status_catalogue_aliases;
  insert into public.game_status_catalogue_aliases (alias_type, alias, slug)
  select 'bgg', bgg_id, slug from public.game_status_catalogue where bgg_id is not null
  union
  select 'name', public.game_status_name(name), slug
  from public.game_status_catalogue cross join lateral unnest(names) name
  where public.game_status_name(name) <> '';

  -- A newly catalogued game can now resolve an earlier direct entry.
  with recatalogued as (
    select m.*, public.game_status_key(m.game_label) as new_key
    from public.game_played_marks m
    where m.game_key not like 'id:%' and m.game_label is not null
  ), moved as (
    delete from public.game_played_marks m using recatalogued r
    where m.game_key = r.game_key and m.user_id = r.user_id and r.new_key like 'id:%'
    returning r.new_key, m.user_id, m.marked_at, m.game_label
  )
  insert into public.game_played_marks as marks (game_key, user_id, marked_at, game_label)
  select new_key, user_id, min(marked_at), min(game_label) from moved group by new_key, user_id
  on conflict (game_key, user_id) do update set marked_at = least(marks.marked_at, excluded.marked_at);

  -- The same reconciliation covers both the initial catalogue and newly mapped aliases.
  with played as (
    select game_key, user_id from public.game_played_marks
    union select game_key, user_id from public.game_status_record_members
    union select game_key, user_id from public.game_status_preferences where kind = 'liked'
  )
  insert into public.game_curious_status_archive (id, game_id, user_id, created_at, custom_name)
  select c.id, c.game_id, c.user_id, c.created_at, c.custom_name
  from public.game_curious c join played p
    on c.user_id = p.user_id and public.game_status_key(c.game_id, c.custom_name) = p.game_key
  on conflict (id) do nothing;
end;
$$;

create view public.game_status_member_aliases with (security_invoker = true) as
  select alias, min(user_id) as user_id
  from (
    select user_id, public.game_status_member_name(nickname) as alias from public.profiles
    union all select user_id, public.game_status_member_name(real_name) from public.profiles
    union all select user_id, public.game_status_member_name(nickname) from public.member_intros
  ) as aliases
  where alias <> ''
  group by alias having count(distinct user_id) = 1;

create view public.game_status_record_members with (security_invoker = true) as
  select r.id as record_id, r.game_id as record_game_id,
         public.game_status_key(r.game_id) as game_key,
         coalesce(r.played_at::timestamp at time zone 'Asia/Seoul', r.created_at) as played_at,
         member.user_id
  from public.game_play_records r
  cross join lateral (
    select coalesce(nullif(r.user_id, ''), (
      select user_id from public.game_status_member_aliases
      where alias = public.game_status_member_name(r.nickname)
    )) as user_id
    union
    select a.user_id
    from regexp_split_to_table(r.player_names, ',') as token
    join public.game_status_member_aliases a on a.alias = public.game_status_member_name(token)
    where nullif(r.user_id, '') is null or a.alias is distinct from public.game_status_member_name(r.nickname)
  ) member
  where member.user_id is not null;

create view public.game_status_preferences with (security_invoker = true) as
  select id, public.game_status_key(game_id, custom_name) as game_key, user_id, created_at,
         coalesce(custom_name, game_id) as label, 'liked'::text as kind from public.game_likes
  union all
  select c.id, public.game_status_key(c.game_id, c.custom_name), c.user_id, c.created_at,
         coalesce(c.custom_name, c.game_id), 'curious' from public.game_curious c
  where not exists (select 1 from public.game_curious_status_archive a where a.id = c.id);

-- Each public query is scoped to one member or one game and returns effective flags only.
create function public.get_game_status(p_user_id text default null, p_game_key text default null, p_raw_game text default null)
returns table (game_key text, user_id text, game_id text, custom_name text, record_game_id text,
               played_at timestamptz, has_record boolean, played boolean, liked boolean, curious boolean,
               nickname text, photo_url text, rep_achievement_id text)
language sql stable security definer set search_path = ''
as $$
  with target as (
    select coalesce(public.game_status_key(p_raw_game), p_game_key) as key
    where (p_user_id is not null) <> (coalesce(p_raw_game, p_game_key) is not null)
  ), evidence as (
    select r.game_key, r.user_id, r.played_at as activity, true as has_record, false as marked,
           false as liked, false as curious, r.record_game_id as label, r.record_game_id
    from public.game_status_record_members r cross join target
    where (p_user_id is null or r.user_id = p_user_id) and (target.key is null or r.game_key = target.key)
    union all
    select m.game_key, m.user_id, m.marked_at, false, true, false, false, m.game_label, null
    from public.game_played_marks m cross join target
    where (p_user_id is null or m.user_id = p_user_id) and (target.key is null or m.game_key = target.key)
    union all
    select p.game_key, p.user_id, p.created_at, false, false, p.kind = 'liked', p.kind = 'curious', p.label, null
    from public.game_status_preferences p cross join target
    where (p_user_id is null or p.user_id = p_user_id) and (target.key is null or p.game_key = target.key)
  )
  select e.game_key, e.user_id,
    case when e.game_key like 'id:%' then substr(e.game_key, 4) end,
    case when e.game_key not like 'id:%' then coalesce(
      (array_agg(e.label order by e.activity desc nulls last) filter (where e.label is not null))[1],
      substr(e.game_key, strpos(e.game_key, ':') + 1)) end,
    (array_agg(e.record_game_id order by e.activity desc nulls last) filter (where e.record_game_id is not null))[1],
    max(e.activity) filter (where e.has_record or e.marked or e.liked),
    bool_or(e.has_record),
    bool_or(e.has_record or e.marked or e.liked),
    bool_or(e.liked),
    bool_or(e.curious) and not bool_or(e.has_record or e.marked or e.liked),
    profile.nickname, profile.photo_url, profile.rep_achievement_id
  from evidence e
  left join public.profiles profile on profile.user_id = e.user_id
  where e.game_key is not null
  group by e.game_key, e.user_id, profile.nickname, profile.photo_url, profile.rep_achievement_id;
$$;

-- Serialize reaction writes with record changes. Record changes are infrequent and the lock
-- has transaction lifetime. Record updates that only touch photos or reviews skip the trigger.
create function public.lock_game_status_record_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(716492);
  return null;
end;
$$;

create trigger game_status_lock_record_insert before insert on public.game_play_records
  for each statement execute function public.lock_game_status_record_change();
create trigger game_status_lock_record_update before update of game_id, user_id, player_names, nickname on public.game_play_records
  for each statement execute function public.lock_game_status_record_change();
create trigger game_status_lock_record_delete before delete on public.game_play_records
  for each statement execute function public.lock_game_status_record_change();

create function public.clear_record_member_curiosity() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.game_curious_status_archive (id, game_id, user_id, created_at, custom_name, record_id)
  select c.id, c.game_id, c.user_id, c.created_at, c.custom_name, new.id
  from public.game_curious c join public.game_status_record_members r
    on r.record_id = new.id and c.user_id = r.user_id
      and public.game_status_key(c.game_id, c.custom_name) = r.game_key
  on conflict (id) do nothing;
  return null;
end;
$$;
create trigger game_status_record_clears_curiosity after insert or update of game_id, user_id, player_names, nickname
  on public.game_play_records for each row execute function public.clear_record_member_curiosity();

-- Service role only. The caller must supply the Kakao member ID verified by the server.
create function public.set_game_status(p_user_id text, p_game_id text, p_custom_name text,
                                        p_reaction text, p_enabled boolean) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  key text;
  known_slug text;
  preference_id text;
  label text := nullif(btrim(coalesce(p_custom_name, p_game_id)), '');
  locked boolean;
  previous jsonb;
  effective jsonb;
begin
  if p_user_id is null or p_enabled is null
     or p_reaction is null or p_reaction not in ('liked', 'curious', 'played') then
    raise exception 'invalid_game_status' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(716492);
  key := public.game_status_key(p_game_id, p_custom_name);
  if key is null then
    raise exception 'invalid_game_status' using errcode = '22023';
  end if;
  known_slug := case when key like 'id:%' then substr(key, 4) end;
  preference_id := case when key like 'raw:%' then p_game_id else known_slug end;
  select to_jsonb(state) into previous
  from public.get_game_status(null, key) state where state.user_id = p_user_id;
  locked := coalesce((previous->>'has_record')::boolean, false);
  if locked and ((p_reaction = 'played' and not p_enabled) or (p_reaction = 'curious' and p_enabled)) then
    return jsonb_build_object('error', 'play_record');
  end if;

  if (p_enabled and p_reaction in ('liked', 'played'))
     or (p_reaction = 'liked' and coalesce((previous->>'liked')::boolean, false)) then
    insert into public.game_played_marks (game_key, user_id, game_label) values (key, p_user_id, label)
    on conflict do nothing;
  elsif (p_enabled and p_reaction = 'curious') or (not p_enabled and p_reaction = 'played') then
    delete from public.game_played_marks m where m.game_key = key and m.user_id = p_user_id;
  end if;

  if (p_enabled and p_reaction = 'curious') or (not p_enabled and p_reaction in ('liked', 'played')) then
    delete from public.game_likes l where l.user_id = p_user_id and public.game_status_key(l.game_id, l.custom_name) = key;
  elsif p_enabled and p_reaction = 'liked' and not coalesce((previous->>'liked')::boolean, false) then
    insert into public.game_likes (game_id, custom_name, user_id)
    values (preference_id, case when preference_id is null then label end, p_user_id);
  end if;

  if (p_enabled and p_reaction in ('liked', 'played')) or (not p_enabled and p_reaction = 'curious') then
    delete from public.game_curious c where c.user_id = p_user_id and public.game_status_key(c.game_id, c.custom_name) = key;
  elsif p_enabled and p_reaction = 'curious' and not coalesce((previous->>'curious')::boolean, false) then
    -- Explicitly checking again replaces any earlier suppressed row and its timestamp.
    delete from public.game_curious c where c.user_id = p_user_id and public.game_status_key(c.game_id, c.custom_name) = key;
    insert into public.game_curious (game_id, custom_name, user_id)
    values (preference_id, case when preference_id is null then label end, p_user_id)
    on conflict do nothing;
  end if;

  select to_jsonb(state) into effective
  from public.get_game_status(null, key) state where state.user_id = p_user_id;
  return jsonb_build_object('gameKey', key, 'gameId', known_slug, 'customName',
    case when known_slug is null then label end, 'before', previous, 'state', effective);
end;
$$;

revoke all on public.game_status_catalogue, public.game_status_catalogue_aliases, public.game_played_marks,
  public.game_curious_status_archive, public.game_status_member_aliases,
  public.game_status_record_members, public.game_status_preferences from public, anon, authenticated;
grant select on public.game_status_catalogue, public.game_status_catalogue_aliases to service_role;
grant select, insert, update, delete on public.game_played_marks to service_role;
grant select, insert, delete on public.game_likes, public.game_curious to service_role;
revoke all on function public.get_game_status(text, text, text) from public;
grant execute on function public.get_game_status(text, text, text) to anon, authenticated, service_role;
revoke all on function public.game_status_key(text, text), public.sync_game_status_catalogue(jsonb),
  public.set_game_status(text, text, text, text, boolean), public.lock_game_status_record_change(),
  public.clear_record_member_curiosity() from public, anon, authenticated;
grant execute on function public.game_status_key(text,text),
  public.set_game_status(text, text, text, text, boolean) to service_role;

-- Generated from the catalogue by scripts/game-status-catalogue.js.
select public.sync_game_status_catalogue($catalogue$[
{"slug":"7원더스","bgg_id":"68448","names":["7원더스","7 Wonders"]},
{"slug":"가짜예술가뉴욕에가다","bgg_id":"135779","names":["가짜예술가뉴욕에가다","A Fake Artist Goes to New York"]},
{"slug":"갈팡질팡","bgg_id":"370444","names":["갈팡질팡","Hard to Get"]},
{"slug":"게놈의탑","bgg_id":null,"names":["게놈의탑"]},
{"slug":"구두룡저택의살인-미스터리파티시리즈","bgg_id":"336495","names":["구두룡저택의살인 (미스터리파티시리즈)","The Murder at Cthulhu Manor"]},
{"slug":"내마음의주파수","bgg_id":"262543","names":["내마음의주파수","Wavelength"]},
{"slug":"너도나도","bgg_id":"348532","names":["너도나도","Split It"]},
{"slug":"노땡스","bgg_id":"12942","names":["노땡스","No Thanks!"]},
{"slug":"노터치크라켄","bgg_id":"253786","names":["노터치크라켄","Don't Mess with Cthulhu Deluxe"]},
{"slug":"놉놉테이블","bgg_id":"365979","names":["놉놉테이블","Tap the Table!"]},
{"slug":"누가치즈를훔쳤을까","bgg_id":"294175","names":["누가치즈를훔쳤을까","Cheese Thief"]},
{"slug":"늑대인간마을의축제미스터리파티시리즈","bgg_id":"393283","names":["늑대인간마을의축제(미스터리파티시리즈)","人狼村の祝祭 (The Tale of Twilight Wulves)"]},
{"slug":"다크율","bgg_id":"393284","names":["다크율","ダークユールに贖いを(Redemption on Dark Yule)"]},
{"slug":"달무티","bgg_id":"929","names":["달무티","The Great Dalmuti"]},
{"slug":"도블","bgg_id":"63268","names":["도블","Spot it!"]},
{"slug":"두리안","bgg_id":"307963","names":["두리안","Durian"]},
{"slug":"두부왕국","bgg_id":"186475","names":["두부왕국","Tofu Kingdom"]},
{"slug":"디셉션","bgg_id":"156129","names":["디셉션","Deception: Murder in Hong Kong"]},
{"slug":"딕싯","bgg_id":"39856","names":["딕싯","Dixit"]},
{"slug":"레디셋벳","bgg_id":"351040","names":["레디셋벳","Ready Set Bet"]},
{"slug":"로보77","bgg_id":"3337","names":["로보77","Double Down"]},
{"slug":"리코셰로봇","bgg_id":"51","names":["리코셰로봇","Ricochet Robots"]},
{"slug":"마헤","bgg_id":"3383","names":["마헤","Mahé"]},
{"slug":"모자가아니잖아","bgg_id":"375651","names":["모자가아니잖아","That's Not a Hat"]},
{"slug":"뱀파이어퀸","bgg_id":"191073","names":["뱀파이어퀸","Vampire Queen"]},
{"slug":"뱅","bgg_id":"3955","names":["뱅","BANG!"]},
{"slug":"뱅-주사위","bgg_id":"143741","names":["뱅 주사위","BANG! The Dice Game"]},
{"slug":"벨라티","bgg_id":"259374","names":["벨라티","Belratti"]},
{"slug":"보난자","bgg_id":"11","names":["보난자","Bohnanza"]},
{"slug":"블러드바운드","bgg_id":"130877","names":["블러드바운드","Blood Bound"]},
{"slug":"사보타지","bgg_id":"9220","names":["사보타지","Saboteur"]},
{"slug":"섀도우레이더스","bgg_id":"288098","names":["섀도우레이더스","Shadow Raiders"]},
{"slug":"세트","bgg_id":"1198","names":["세트","SET"]},
{"slug":"수상한생선들","bgg_id":"359893","names":["수상한생선들","Sounds Fishy"]},
{"slug":"스파이폴","bgg_id":"166384","names":["스파이폴","Spyfall"]},
{"slug":"스파이폴2","bgg_id":"193308","names":["스파이폴2","Spyfall 2"]},
{"slug":"시계탑에흐른피","bgg_id":"240980","names":["시계탑에흐른피","Blood on the Clocktower"]},
{"slug":"시타델","bgg_id":"205398","names":["시타델","Citadels"]},
{"slug":"레지스탕스-아발론","bgg_id":"128882","names":["레지스탕스 아발론","The Resistance: Avalon"]},
{"slug":"악마성의마차","bgg_id":"25951","names":["악마성의마차","The Castle of the Devil"]},
{"slug":"왓츠잇투야","bgg_id":"5772","names":["왓츠잇투야","What's It to Ya?"]},
{"slug":"우노포켓몬우노","bgg_id":"37330","names":["우노(포켓몬우노)","UNO: Pokémon"]},
{"slug":"웰컴투","bgg_id":"233867","names":["웰컴투","Welcome To..."]},
{"slug":"이매진","bgg_id":"191894","names":["이매진","Imagine"]},
{"slug":"인사이더","bgg_id":"206051","names":["인사이더","Insider"]},
{"slug":"잉카의황금","bgg_id":"15512","names":["잉카의황금","Diamant"]},
{"slug":"재치와눈치","bgg_id":"66588","names":["재치와눈치","Wits & Wagers Family"]},
{"slug":"저스트원","bgg_id":"254640","names":["저스트원","Just One"]},
{"slug":"젝스님트","bgg_id":"432","names":["젝스님트","Take 5"]},
{"slug":"카멜레온","bgg_id":"227072","names":["카멜레온","The Chameleon"]},
{"slug":"카멜업2판","bgg_id":"260605","names":["카멜업2판","Camel Up (Second Edition)"]},
{"slug":"캐시앤건즈","bgg_id":"155362","names":["캐시앤건즈","Ca$h 'n Guns: Second Edition"]},
{"slug":"코드네임","bgg_id":"178900","names":["코드네임","Codenames"]},
{"slug":"코드네임영어","bgg_id":"178900","names":["코드네임(영어)","Codenames"]},
{"slug":"코드네임픽처스","bgg_id":"198773","names":["코드네임픽처스","Codenames: Pictures"]},
{"slug":"콘셉트","bgg_id":"147151","names":["콘셉트","Concept"]},
{"slug":"쿠","bgg_id":"131357","names":["쿠","Coup"]},
{"slug":"퀘스트","bgg_id":"316287","names":["퀘스트","Quest"]},
{"slug":"타코캣고트치즈피자","bgg_id":"253664","names":["타코캣고트치즈피자","Taco Cat Goat Cheese Pizza"]},
{"slug":"탑텐티비","bgg_id":"300905","names":["탑텐티비","Top Ten"]},
{"slug":"텀블링다이스","bgg_id":"16747","names":["텀블링다이스","Tumblin' Dice"]},
{"slug":"텔레스트레이션","bgg_id":"46213","names":["텔레스트레이션","Telestrations"]},
{"slug":"투카나여행길","bgg_id":"283864","names":["투카나여행길","Trails of Tucana"]},
{"slug":"포가튼워터스","bgg_id":"302723","names":["포가튼워터스","Forgotten Waters"]},
{"slug":"포커칩세트","bgg_id":null,"names":["포커칩세트"]},
{"slug":"몇번이고푸른달에불을붙였다","bgg_id":"357173","names":["몇번이고푸른달에불을붙였다","Mystery Party in the Box: Bajo la Luna Azul"]},
{"slug":"플립7","bgg_id":"420087","names":["플립7","Flip 7"]},
{"slug":"한밤의늑대인간","bgg_id":"147949","names":["한밤의늑대인간","One Night Ultimate Werewolf"]},
{"slug":"할라피노","bgg_id":"206","names":["할라피노","Jalape-NO!"]},
{"slug":"1862-이스턴-카운티","bgg_id":"66837","names":["1862 이스턴 카운티","1862: Railway Mania in the Eastern Counties"]},
{"slug":"5초준다","bgg_id":"86073","names":["5초준다","5 Second Rule"]},
{"slug":"그것이문제로다","bgg_id":"226322","names":["그것이문제로다","That's a Question!"]},
{"slug":"나나","bgg_id":"352515","names":["나나","Trio"]},
{"slug":"냥자역학연구소","bgg_id":"324345","names":["냥자역학연구소","Cat in the box"]},
{"slug":"노팅엄의지방관","bgg_id":"298638","names":["노팅엄의지방관","Sheriff of Nottingham: 2nd Edition"]},
{"slug":"다운포스","bgg_id":"215311","names":["다운포스","Downforce"]},
{"slug":"다잉메시지-공범만화가-확장","bgg_id":"400958","names":["다잉메시지 + 공범,만화가 확장","Dying Message: The Novelist's Last Sentence"]},
{"slug":"다크호스","bgg_id":"158356","names":["다크호스","Dark Horse"]},
{"slug":"당나귀다리","bgg_id":"386470","names":["당나귀다리","Donkey Bridge"]},
{"slug":"데스티네이션x","bgg_id":"223726","names":["데스티네이션x","Destination X"]},
{"slug":"딩고디스크","bgg_id":"319598","names":["딩고디스크","Dingo Disc"]},
{"slug":"라마","bgg_id":"266083","names":["라마","L.L.A.M.A."]},
{"slug":"라이즈오브아우구스투스","bgg_id":"137297","names":["라이즈오브아우구스투스","Rise of Augustus"]},
{"slug":"러브레터","bgg_id":"277085","names":["러브레터","Love Letter"]},
{"slug":"러브크래프트-레터","bgg_id":"198740","names":["러브크래프트 레터","Lovecraft Letter"]},
{"slug":"레일로드잉크","bgg_id":"245654","names":["레일로드잉크","Railroad Ink: Deep Blue Edition"]},
{"slug":"레지스탕스-쿠","bgg_id":"131357","names":["레지스탕스 쿠","Coup"]},
{"slug":"리버탈리아","bgg_id":"356033","names":["리버탈리아","Libertalia: Winds of Galecrest"]},
{"slug":"마블좀비","bgg_id":"351817","names":["마블좀비","Marvel Zombies: A Zombicide Game"]},
{"slug":"메디치","bgg_id":"46","names":["메디치","Medici"]},
{"slug":"나의최애명대사","bgg_id":"427325","names":["나의최애명대사","推しセリフOshiSerihu (My Best Lines)"]},
{"slug":"모노폴리-딜럭스","bgg_id":"7098","names":["모노폴리 딜럭스","Monopoly: Deluxe Edition"]},
{"slug":"미노다이스","bgg_id":"191071","names":["미노다이스","Mythical Dice"]},
{"slug":"바퀴벌레포커","bgg_id":"11971","names":["바퀴벌레포커","Cockroach Poker"]},
{"slug":"방방곡곡-세계유랑","bgg_id":"230667","names":["방방곡곡 세계유랑","Itchy Feet: The Travel Game"]},
{"slug":"베티보터보우트썸버터","bgg_id":"426314","names":["베티보터보우트썸버터","Betty Botter Bought Some Butter"]},
{"slug":"듄임페리움봉기","bgg_id":"397598","names":["듄임페리움봉기","Dune: Imperium – Uprising"]},
{"slug":"브레인토피아","bgg_id":"206175","names":["브레인토피아","Braintopia"]},
{"slug":"블리츠","bgg_id":"67877","names":["블리츠","Anomia"]},
{"slug":"서퍼사우르스맥스","bgg_id":"394887","names":["서퍼사우르스맥스","Surfosaurus MAX"]},
{"slug":"셀레스티아-빅박스","bgg_id":"175117","names":["셀레스티아 빅박스","Celestia"]},
{"slug":"숲속의음악대","bgg_id":"999","names":["숲속의음악대","Panda Monium"]},
{"slug":"스위스사는스미스씨","bgg_id":"418896","names":["스위스사는스미스씨","Mr. Smith Living in Swiss"]},
{"slug":"스컬","bgg_id":"92415","names":["스컬","Skull"]},
{"slug":"스컬퀸","bgg_id":"423432","names":["스컬퀸","Skull Queen"]},
{"slug":"스컬킹","bgg_id":"150145","names":["스컬킹","Skull King"]},
{"slug":"스타워즈에픽듀얼","bgg_id":"3284","names":["스타워즈에픽듀얼","Star Wars: Epic Duels"]},
{"slug":"스파이시","bgg_id":"299169","names":["스파이시","Spicy"]},
{"slug":"시퀀스-해리포터","bgg_id":"2375","names":["시퀀스 해리포터","Sequence"]},
{"slug":"아임더보스","bgg_id":"115","names":["아임더보스","I'm the Boss!"]},
{"slug":"야채주식","bgg_id":"328211","names":["야채주식","Vegetable Stock"]},
{"slug":"언더워터항해기","bgg_id":"328251","names":["언더워터항해기","Binomial"]},
{"slug":"에메랄드스컬","bgg_id":"421762","names":["에메랄드스컬","Emerald Skulls"]},
{"slug":"옛날옛적에","bgg_id":"1234","names":["옛날옛적에","Once Upon a Time: The Storytelling Card Game"]},
{"slug":"오딘","bgg_id":"406854","names":["오딘","Odin"]},
{"slug":"오토배틀-챌린저스","bgg_id":"359970","names":["오토배틀 챌린저스","Challengers!"]},
{"slug":"요트다이스","bgg_id":"2243","names":["요트다이스","Yahtzee"]},
{"slug":"워드캡처","bgg_id":"322204","names":["워드캡처","Word Capture"]},
{"slug":"워드캡처-티키타카","bgg_id":"375815","names":["워드캡처 티키타카"]},
{"slug":"원더볼링","bgg_id":"392842","names":["원더볼링","Wonder Bowling"]},
{"slug":"웰컴투더문","bgg_id":"339789","names":["웰컴투더문","Welcome to the Moon"]},
{"slug":"위자드","bgg_id":"1465","names":["위자드","Wizard"]},
{"slug":"유포리아확장","bgg_id":"133848","names":["유포리아+확장","Euphoria: Build a Better Dystopia"]},
{"slug":"인생게임","bgg_id":"2921","names":["인생게임","The Game of Life"]},
{"slug":"잠만보다이스","bgg_id":"411245","names":["잠만보다이스","Pokemon Dice Game"]},
{"slug":"젬블로","bgg_id":"19427","names":["젬블로","Gemblo"]},
{"slug":"차가운그녀가눈을뜨기전에","bgg_id":"326054","names":["차가운그녀가눈을뜨기전에","冷たい彼女が目覚める前に (Embalming Girl)"]},
{"slug":"크로스클루","bgg_id":"300753","names":["크로스클루","Cross Clues"]},
{"slug":"클루","bgg_id":"1294","names":["클루","Clue"]},
{"slug":"키플라워-농부들-확장","bgg_id":"122515","names":["키플라워 + 농부들 확장","Keyflower"]},
{"slug":"트래블블로그영","bgg_id":"85105","names":["트래블블로그(영)","Travel Blog"]},
{"slug":"팀3-핑크","bgg_id":"247694","names":["팀3 핑크","TEAM3 PINK"]},
{"slug":"파워그리드","bgg_id":"2651","names":["파워그리드","Power Grid"]},
{"slug":"페루도","bgg_id":"45","names":["페루도","Perudo"]},
{"slug":"펭귄파티","bgg_id":"56933","names":["펭귄파티","Penguin Party"]},
{"slug":"포인트샐러드-이브이에디션","bgg_id":"274960","names":["포인트샐러드 이브이에디션","Point Salad"]},
{"slug":"프리세이지","bgg_id":"428787","names":["프리세이지","Omens"]},
{"slug":"플래시포인트-영","bgg_id":"100901","names":["플래시포인트 (영)","Flash Point: Fire Rescue"]},
{"slug":"하베스트","bgg_id":"15390","names":["하베스트","Harvest"]},
{"slug":"하이다이브","bgg_id":"170041","names":["하이다이브","Splash!"]},
{"slug":"할리갈리","bgg_id":"2944","names":["할리갈리","Halli Galli"]},
{"slug":"허리컵","bgg_id":"38504","names":["허리컵","Hurry'Cup!"]},
{"slug":"화이트채플","bgg_id":"59959","names":["화이트채플","Letters from Whitechapel"]},
{"slug":"황혼의비문","bgg_id":"361545","names":["황혼의비문","Twilight Inscription"]},
{"slug":"히트","bgg_id":"366013","names":["히트","Heat: Pedal to the Metal"]},
{"slug":"에이지오브스팀","bgg_id":"4098","names":["에이지오브스팀","Age of Steam"]},
{"slug":"1의기적","bgg_id":"378040","names":["1%의기적","1%: A Game of Strategic Chance"]},
{"slug":"12칩트릭","bgg_id":"358669","names":["12칩트릭","12 Chip Trick"]},
{"slug":"5분-마블","bgg_id":"253618","names":["5분 마블","5-Minute Marvel"]},
{"slug":"가이아프로젝트","bgg_id":"220308","names":["가이아프로젝트","Gaia Project"]},
{"slug":"개구리벌주기","bgg_id":"6387","names":["개구리벌주기","Mr. Mouth"]},
{"slug":"개구리사탕먹기","bgg_id":"5895","names":["개구리사탕먹기","Hungry Hungry Hippos"]},
{"slug":"갠지스-다이스차머","bgg_id":"318553","names":["갠지스 다이스차머","Rajas of the Ganges: The Dice Charmers"]},
{"slug":"갠지스의-라자","bgg_id":"220877","names":["갠지스의 라자","Rajas of the Ganges"]},
{"slug":"갤러리스트","bgg_id":"125153","names":["갤러리스트","The Gallerist"]},
{"slug":"갱오브포","bgg_id":"3085","names":["갱오브포","Gang of Four"]},
{"slug":"고고시티","bgg_id":"264638","names":["고고시티","5x5 City"]},
{"slug":"고스트","bgg_id":"2290","names":["고스트","Good & Bad Ghosts"]},
{"slug":"고질라도쿄클래시","bgg_id":"303051","names":["고질라도쿄클래시","Godzilla: Tokyo Clash"]},
{"slug":"골드","bgg_id":"306680","names":["골드","GOLD"]},
{"slug":"골드러시","bgg_id":"297661","names":["골드러시","Gold River"]},
{"slug":"궁신","bgg_id":"402283","names":["궁신","Courtisans"]},
{"slug":"그라운드플로어","bgg_id":"38765","names":["그라운드플로어","Ground Floor"]},
{"slug":"그랜드오스트리아호텔","bgg_id":"182874","names":["그랜드오스트리아호텔","Grand Austria Hotel"]},
{"slug":"그레이트웨스턴트레일","bgg_id":"193738","names":["그레이트웨스턴트레일","Great Western Trail"]},
{"slug":"그레이트웨스턴트레일-뉴질랜드","bgg_id":"380607","names":["그레이트웨스턴트레일 뉴질랜드","Great Western Trail: New Zealand"]},
{"slug":"글래스로드","bgg_id":"143693","names":["글래스로드","Glass Road"]},
{"slug":"글룸헤이븐","bgg_id":"174430","names":["글룸헤이븐","Gloomhaven"]},
{"slug":"기도하고일하라","bgg_id":"70149","names":["기도하고일하라","Ora et Labora"]},
{"slug":"기즈모","bgg_id":"246192","names":["기즈모","Gizmos"]},
{"slug":"기차섬-탑승하세요","bgg_id":"355224","names":["기차섬 탑승하세요","Isle of Trains: All Aboard"]},
{"slug":"기차섬영","bgg_id":"154906","names":["기차섬(영)","Isle of Trains"]},
{"slug":"김밥요리사","bgg_id":"377941","names":["김밥요리사","Gimbap"]},
{"slug":"꼬치의달인","bgg_id":"264797","names":["꼬치의달인","Kushi Express"]},
{"slug":"끝나지않는한여름미스터리파티시리즈","bgg_id":null,"names":["끝나지않는한여름(미스터리파티시리즈)"]},
{"slug":"나나-크리스마스에디션","bgg_id":"352515","names":["나나 크리스마스에디션","Trio"]},
{"slug":"나르","bgg_id":"379629","names":["나르","Knarr"]},
{"slug":"남티그리스의학자들","bgg_id":"367041","names":["남티그리스의학자들","Scholars of the South Tigris"]},
{"slug":"냥냥집사","bgg_id":"440029","names":["냥냥집사","Meow Meow Dice"]},
{"slug":"뉴클리엄","bgg_id":"396790","names":["뉴클리엄","Nucleum"]},
{"slug":"니다벨리르","bgg_id":"293014","names":["니다벨리르","Nidavellir"]},
{"slug":"니말리아","bgg_id":"361850","names":["니말리아","Nimalia"]},
{"slug":"니어앤파","bgg_id":"195421","names":["니어앤파","Near and Far"]},
{"slug":"다빈치코드","bgg_id":"8946","names":["다빈치코드","Da Vinci Code"]},
{"slug":"다빈치코드플러스","bgg_id":"8946","names":["다빈치코드플러스","Da Vinci Code"]},
{"slug":"다섯부족","bgg_id":"157354","names":["다섯부족","Five Tribes: The Djinns of Naqala"]},
{"slug":"다윈의여정","bgg_id":"322289","names":["다윈의여정","Darwin's Journey"]},
{"slug":"다윈의위대한발자취","bgg_id":"376683","names":["다윈의위대한발자취","In the Footsteps of Darwin"]},
{"slug":"다이너스티-혼인과통치","bgg_id":"191972","names":["다이너스티 혼인과통치","Dynasties: Heirate & Herrsche"]},
{"slug":"대만차연대기","bgg_id":"287941","names":["대만차연대기","Formosa Tea"]},
{"slug":"더게임","bgg_id":"173090","names":["더게임","The Game"]},
{"slug":"더루프","bgg_id":"316412","names":["더루프","The LOOP"]},
{"slug":"더리치앤더굿","bgg_id":"38863","names":["더리치앤더굿","The Rich and the Good"]},
{"slug":"더마인드","bgg_id":"244992","names":["더마인드","The Mind"]},
{"slug":"던전레이더스","bgg_id":"80771","names":["던전레이더스","Dungeon Raiders"]},
{"slug":"던전로드","bgg_id":"45315","names":["던전로드","Dungeon Lords"]},
{"slug":"덤불속","bgg_id":"102181","names":["덤불속","In a Grove"]},
{"slug":"데드맨스드로우","bgg_id":"149155","names":["데드맨스드로우","Dead Man's Draw"]},
{"slug":"데드오브윈터","bgg_id":"150376","names":["데드오브윈터","Dead of Winter: A Crossroads Game"]},
{"slug":"데스티니즈","bgg_id":"285192","names":["데스티니즈","Destinies"]},
{"slug":"도르프로만틱","bgg_id":"370591","names":["도르프로만틱","Dorfromantik: The Board Game"]},
{"slug":"도망자","bgg_id":"370597","names":["도망자","Fugitive (Second Edition)"]},
{"slug":"도미니언","bgg_id":"36218","names":["도미니언","Dominion"]},
{"slug":"도미니언-약속된번영","bgg_id":"66690","names":["도미니언 약속된번영","Dominion: Prosperity"]},
{"slug":"도미니언-위대한제국","bgg_id":"192951","names":["도미니언 위대한제국","Dominion: Empires"]},
{"slug":"도미니언-장막뒤의사람들","bgg_id":"40834","names":["도미니언 장막뒤의사람들","Dominion: Intrigue"]},
{"slug":"도블-동물원","bgg_id":"63268","names":["도블 동물원","Spot it!"]},
{"slug":"도적단의월급날","bgg_id":"391761","names":["도적단의월급날","Give Me The Treasure"]},
{"slug":"독수리눈치싸움","bgg_id":"175","names":["독수리눈치싸움","What the Heck?"]},
{"slug":"동물왕와일드사파리","bgg_id":"398","names":["동물왕와일드사파리","Botswana"]},
{"slug":"동인도회사","bgg_id":"354132","names":["동인도회사","East India Companies"]},
{"slug":"두근두근악어이빨","bgg_id":"10453","names":["두근두근악어이빨","Crocodile Dentist"]},
{"slug":"뒤죽박죽서커스","bgg_id":"220738","names":["뒤죽박죽서커스","Topito"]},
{"slug":"뒤집어줘캡틴","bgg_id":"393325","names":["뒤집어줘캡틴","Captain Flip"]},
{"slug":"듄임페리움","bgg_id":"316554","names":["듄임페리움","Dune: Imperium"]},
{"slug":"드라큘라VS반헬싱","bgg_id":"381278","names":["드라큘라VS반헬싱","Dracula vs Van Helsing"]},
{"slug":"드랍잇-독","bgg_id":"244916","names":["드랍잇 (독)","Drop It"]},
{"slug":"드림홈","bgg_id":"194880","names":["드림홈","Dream Home"]},
{"slug":"디센트","bgg_id":"104162","names":["디센트","Descent: Journeys in the Dark (Second Edition)"]},
{"slug":"디스워오브마인","bgg_id":"188920","names":["디스워오브마인","This War of Mine: The Board Game"]},
{"slug":"디스워오브마인-폐허가된도시이야기-확장","bgg_id":"247665","names":["디스워오브마인 폐허가된도시이야기 확장","This War of Mine: Tales from the Ruined City"]},
{"slug":"라그랑하-디럭스-마스터","bgg_id":"341945","names":["라그랑하 디럭스 마스터","La Granja: Deluxe Master Set"]},
{"slug":"라마랜드","bgg_id":"330038","names":["라마랜드","Llamaland"]},
{"slug":"라스베가스","bgg_id":"117959","names":["라스베가스","Las Vegas"]},
{"slug":"라스베가스로얄중","bgg_id":"271319","names":["라스베가스로얄(중)","Las Vegas Royale"]},
{"slug":"라온","bgg_id":"88633","names":["라온","Raon"]},
{"slug":"라운드더월드영","bgg_id":"244951","names":["라운드더월드(영)","Round the World"]},
{"slug":"라이","bgg_id":null,"names":["라이"]},
{"slug":"라이노교수가아는다가오는죽음","bgg_id":null,"names":["라이노교수가아는다가오는죽음"]},
{"slug":"라이벌시티","bgg_id":"433384","names":["라이벌시티","Rival Cities"]},
{"slug":"라이슬라","bgg_id":"154246","names":["라이슬라","La Isla"]},
{"slug":"라타","bgg_id":"374201","names":["라타","Lata"]},
{"slug":"래드랜드","bgg_id":"329082","names":["래드랜드","Radlands"]},
{"slug":"랩터","bgg_id":"177639","names":["랩터","Raptor"]},
{"slug":"랭카스터","bgg_id":"96913","names":["랭카스터","Lancaster"]},
{"slug":"럭키넘버스","bgg_id":"118247","names":["럭키넘버스","Lucky Numbers"]},
{"slug":"레드룸","bgg_id":"442306","names":["레드룸","Red Room"]},
{"slug":"레벨10","bgg_id":"211940","names":["레벨10","Level 10"]},
{"slug":"레이스포더갤럭시-첫번째아크-확장","bgg_id":"28143","names":["레이스포더갤럭시 + 첫번째아크 확장","Race for the Galaxy"]},
{"slug":"레인보우세븐","bgg_id":"351149","names":["레인보우세븐","Rainbow 7"]},
{"slug":"레일웨이붐","bgg_id":"448159","names":["레일웨이붐","Railway Boom"]},
{"slug":"레즈아르카나-확장","bgg_id":"262712","names":["레즈아르카나 + 확장","Res Arcana"]},
{"slug":"레코-플러스","bgg_id":null,"names":["레코 플러스"]},
{"slug":"렉시오","bgg_id":"19184","names":["렉시오","LEXIO"]},
{"slug":"로그","bgg_id":null,"names":["로그"]},
{"slug":"로빈슨크루소","bgg_id":"121921","names":["로빈슨크루소","Robinson Crusoe: Adventures on the Cursed Island"]},
{"slug":"로스트시티","bgg_id":"50","names":["로스트시티","Lost Cities"]},
{"slug":"롤포더갤럭시","bgg_id":"132531","names":["롤포더갤럭시","Roll for the Galaxy"]},
{"slug":"루미큐브","bgg_id":"811","names":["루미큐브","Rummikub"]},
{"slug":"루이스앤클라크","bgg_id":"140620","names":["루이스앤클라크","Lewis & Clark: The Expedition"]},
{"slug":"루트-리버포크-확장","bgg_id":"237182","names":["루트 + 리버포크 확장","Root"]},
{"slug":"루트비히의-성","bgg_id":"155426","names":["루트비히의 성","Castles of Mad King Ludwig"]},
{"slug":"루핑루이","bgg_id":"327","names":["루핑루이","Loopin' Louie"]},
{"slug":"뤄양의사람들","bgg_id":"39683","names":["뤄양의사람들","At the Gates of Loyang"]},
{"slug":"르네상스의거장들","bgg_id":"280453","names":["르네상스의거장들","Masters of Renaissance: Lorenzo il Magnifico – The Card Game"]},
{"slug":"르아브르","bgg_id":"35677","names":["르아브르","Le Havre"]},
{"slug":"르아브르-내륙항","bgg_id":"129051","names":["르아브르 내륙항","Le Havre: The Inland Port"]},
{"slug":"리바이브","bgg_id":"332772","names":["리바이브","Revive"]},
{"slug":"리볼버2","bgg_id":"128733","names":["리볼버2","Revolver 2: Last Stand at Malpaso"]},
{"slug":"마닐라","bgg_id":"15817","names":["마닐라","Manila"]},
{"slug":"마라카이보","bgg_id":"276025","names":["마라카이보","Maracaibo"]},
{"slug":"마라케시-확장","bgg_id":"342810","names":["마라케시 + 확장","Marrakesh"]},
{"slug":"마르코폴로2","bgg_id":"283948","names":["마르코폴로2","Marco Polo II: In the Service of the Khan"]},
{"slug":"마법사의물약독","bgg_id":"95231","names":["마법사의물약(독)","Magician's Cookbook"]},
{"slug":"마스크맨","bgg_id":"159581","names":["마스크맨","Maskmen"]},
{"slug":"마운틴고트","bgg_id":"63975","names":["마운틴고트","Mountain Goats"]},
{"slug":"마이시티","bgg_id":"295486","names":["마이시티","My City"]},
{"slug":"마이티","bgg_id":"172998","names":["마이티","Mighty"]},
{"slug":"마작-미니마작","bgg_id":"2093","names":["마작 (미니마작)","Mahjong"]},
{"slug":"맨덤의던전","bgg_id":"150312","names":["맨덤의던전","Welcome to the Dungeon"]},
{"slug":"메나라","bgg_id":"244608","names":["메나라","Menara"]},
{"slug":"메도우-하류-확장","bgg_id":"314491","names":["메도우 + 하류 확장","Meadow"]},
{"slug":"메르브실크로드의심장","bgg_id":"306040","names":["메르브:실크로드의심장","Merv: The Heart of the Silk Road"]},
{"slug":"메모리아일랜드","bgg_id":"371785","names":["메모리아일랜드","Memory Island"]},
{"slug":"메시나1347","bgg_id":"238799","names":["메시나1347","Messina 1347"]},
{"slug":"메이지나이트-얼티밋-에디션","bgg_id":"248562","names":["메이지나이트 얼티밋 에디션","Mage Knight: Ultimate Edition"]},
{"slug":"멘네페르","bgg_id":"404431","names":["멘네페르","Men-Nefer"]},
{"slug":"모던아트-페가수스","bgg_id":"118","names":["모던아트 (페가수스)","Modern Art"]},
{"slug":"모두의마블","bgg_id":null,"names":["모두의마블"]},
{"slug":"모렐","bgg_id":"122298","names":["모렐","Morels"]},
{"slug":"모아보새","bgg_id":"245476","names":["모아보새","CuBirds"]},
{"slug":"모자익스","bgg_id":"55834","names":["모자익스","Mosaix"]},
{"slug":"몰타의관문","bgg_id":"181960","names":["몰타의관문","Portal of Heroes"]},
{"slug":"문명의시대","bgg_id":"264647","names":["문명의시대","Age of Civilization"]},
{"slug":"뮤제","bgg_id":"234396","names":["뮤제","Muse"]},
{"slug":"미드가르드의챔피언","bgg_id":"172287","names":["미드가르드의챔피언","Champions of Midgard"]},
{"slug":"밀레니엄블레이즈","bgg_id":"151347","names":["밀레니엄블레이즈","Millennium Blades"]},
{"slug":"바람의부족","bgg_id":"362986","names":["바람의부족","Tribes of the Wind"]},
{"slug":"바르셀로나-영","bgg_id":"383607","names":["바르셀로나 (영)","Barcelona"]},
{"slug":"반디도","bgg_id":"191925","names":["반디도","Bandido"]},
{"slug":"반지의제왕-가운데땅여정","bgg_id":"269385","names":["반지의제왕 가운데땅여정","The Lord of the Rings: Journeys in Middle-Earth"]},
{"slug":"반지의제왕가운데땅에서의대결","bgg_id":"421006","names":["반지의제왕가운데땅에서의대결","The Lord of the Rings: Duel for Middle-earth"]},
{"slug":"반지전쟁","bgg_id":"115746","names":["반지전쟁","War of the Ring: Second Edition"]},
{"slug":"배틀쉽","bgg_id":"54137","names":["배틀쉽","Battle Sheep"]},
{"slug":"배틀콘-인다인즈의유린","bgg_id":"123123","names":["배틀콘 인다인즈의유린","BattleCON: Devastation of Indines"]},
{"slug":"백로성","bgg_id":"371942","names":["백로성","The White Castle"]},
{"slug":"백로성대결","bgg_id":"438936","names":["백로성대결","The White Castle Duel"]},
{"slug":"버건디의성-20주년","bgg_id":"84876","names":["버건디의성 20주년","The Castles of Burgundy"]},
{"slug":"버라지-레이흐바터르-나일강-확장","bgg_id":"251247","names":["버라지 (+레이흐바터르 + 나일강 확장)","Barrage"]},
{"slug":"번레이트","bgg_id":"3341","names":["번레이트","Burn Rate"]},
{"slug":"범고래고래","bgg_id":"388413","names":["범고래고래","Whale to Look"]},
{"slug":"베일오브이터니티","bgg_id":"385529","names":["베일오브이터니티","The Vale of Eternity"]},
{"slug":"벨에포크파리","bgg_id":"282954","names":["벨에포크파리","Paris"]},
{"slug":"보랏못리라이트-머더미스터리미니","bgg_id":"379873","names":["보랏못리라이트 (머더미스터리미니)","紫乃淵リライト (Shinobuchi Rewrite)"]},
{"slug":"보타닉가든","bgg_id":"334065","names":["보타닉가든","Verdant"]},
{"slug":"보틀임프","bgg_id":"619","names":["보틀임프","The Bottle Imp"]},
{"slug":"본파이어-빅박스","bgg_id":"304420","names":["본파이어 빅박스","Bonfire"]},
{"slug":"봄버스터즈","bgg_id":"413246","names":["봄버스터즈","Bomb Busters"]},
{"slug":"봉잡았다","bgg_id":"351809","names":["봉잡았다","Stick Collection"]},
{"slug":"부루마불-클래식","bgg_id":"10506","names":["부루마불 클래식","Blue Marble"]},
{"slug":"북쪽숲을-위하여","bgg_id":"334590","names":["북쪽숲을 위하여","For Northwood! A Solo Trick-Taking Game"]},
{"slug":"분레이크","bgg_id":"343905","names":["분레이크","Boonlake"]},
{"slug":"분수영","bgg_id":"440509","names":["분수(영)","Fountains"]},
{"slug":"붉은대성당","bgg_id":"227224","names":["붉은대성당","The Red Cathedral"]},
{"slug":"붑","bgg_id":"355433","names":["붑","boop."]},
{"slug":"브라스-버밍엄","bgg_id":"224517","names":["브라스 버밍엄","Brass: Birmingham"]},
{"slug":"브라질임페리얼","bgg_id":"249277","names":["브라질:임페리얼","Brazil: Imperial"]},
{"slug":"브뤼셀1897","bgg_id":"275913","names":["브뤼셀1897","Bruxelles 1897"]},
{"slug":"블랙소나타","bgg_id":"231218","names":["블랙소나타","Black Sonata"]},
{"slug":"블랙아웃홍콩","bgg_id":"262215","names":["블랙아웃홍콩","Blackout: Hong Kong"]},
{"slug":"블랙프라이데이","bgg_id":"39242","names":["블랙프라이데이","Black Friday"]},
{"slug":"블로커스3D","bgg_id":"6411","names":["블로커스3D","Blokus 3D"]},
{"slug":"블리츠크리그","bgg_id":"258210","names":["블리츠크리그","Blitzkrieg!: World War Two in 20 Minutes"]},
{"slug":"맥주와빵","bgg_id":"369880","names":["맥주와빵","Beer & Bread"]},
{"slug":"비티컬처-에센셜","bgg_id":"183394","names":["비티컬처 에센셜","Viticulture Essential Edition"]},
{"slug":"빅샷","bgg_id":"1125","names":["빅샷","Big Shot"]},
{"slug":"빌라봉","bgg_id":"464","names":["빌라봉","Billabong"]},
{"slug":"빌리저","bgg_id":"241724","names":["빌리저","Villagers"]},
{"slug":"빌리지-빅박스","bgg_id":"365056","names":["빌리지 빅박스","Village: Big Box"]},
{"slug":"사그라다","bgg_id":"199561","names":["사그라다","Sagrada"]},
{"slug":"사이드-준풀확","bgg_id":"169786","names":["사이드 (준풀확)","Scythe"]},
{"slug":"사이베리온","bgg_id":"376893","names":["사이베리온","Cyberion"]},
{"slug":"산타마리아","bgg_id":"229220","names":["산타마리아","Santa Maria"]},
{"slug":"생츄어리-아크노바게임","bgg_id":"441696","names":["생츄어리 아크노바게임","Sanctuary"]},
{"slug":"서머너워즈","bgg_id":"332800","names":["서머너워즈","Summoner Wars (Second Edition)"]},
{"slug":"서스펙트게임-클로즈드-서클-미스터리","bgg_id":"322785","names":["서스펙트게임 : 클로즈드 서클 미스터리","Suspects: Claire Harper Takes the Stage"]},
{"slug":"서스펙트게임-리로드","bgg_id":"322785","names":["서스펙트게임 리로드","Suspects: Claire Harper Takes the Stage"]},
{"slug":"서쪽왕국의건축가","bgg_id":"236457","names":["서쪽왕국의건축가","Architects of the West Kingdom"]},
{"slug":"서쪽왕국의성기사","bgg_id":"266810","names":["서쪽왕국의성기사","Paladins of the West Kingdom"]},
{"slug":"석기시대","bgg_id":"34635","names":["석기시대","Stone Age"]},
{"slug":"선물입니다","bgg_id":"420887","names":["선물입니다","Present"]},
{"slug":"선셋오버워터","bgg_id":"224904","names":["선셋오버워터","Sunset Over Water"]},
{"slug":"성투","bgg_id":"760","names":["성투","Battle Line"]},
{"slug":"세븐원더스-대결-판테온-확장","bgg_id":"173346","names":["세븐원더스 대결 + 판테온 확장","7 Wonders Duel"]},
{"slug":"세티","bgg_id":"418059","names":["세티","SETI: Search for Extraterrestrial Intelligence"]},
{"slug":"센추리1-향신료의-길","bgg_id":"209685","names":["센추리1 향신료의 길","Century: Spice Road"]},
{"slug":"센추리2-동방의-바다","bgg_id":"242574","names":["센추리2 동방의 바다","Century: Eastern Wonders"]},
{"slug":"셜록13","bgg_id":"149869","names":["셜록13","Sherlock 13"]},
{"slug":"솔튼씨","bgg_id":"402663","names":["솔튼씨","Salton Sea"]},
{"slug":"쇼텐토텐","bgg_id":"372","names":["쇼텐토텐","Schotten Totten"]},
{"slug":"수목원-영","bgg_id":"140934","names":["수목원 (영)","Arboretum"]},
{"slug":"슈뢰딩거의고양이","bgg_id":"172235","names":["슈뢰딩거의고양이","Schrödinger's Cats"]},
{"slug":"스릴팡","bgg_id":"9539","names":["스릴팡","Beat the 8 Ball"]},
{"slug":"스카우트","bgg_id":"291453","names":["스카우트","SCOUT"]},
{"slug":"스카이마인","bgg_id":"359438","names":["스카이마인","Skymines"]},
{"slug":"스카이섬","bgg_id":"176494","names":["스카이섬","Isle of Skye: From Chieftain to King"]},
{"slug":"스카이팀-난기류확장","bgg_id":"373106","names":["스카이팀 + 난기류확장","Sky Team"]},
{"slug":"스크래블-딜럭스","bgg_id":"320","names":["스크래블 딜럭스","Scrabble"]},
{"slug":"스키티아의침략자","bgg_id":"301880","names":["스키티아의침략자","Raiders of Scythia"]},
{"slug":"스타워즈-덱빌딩","bgg_id":"374173","names":["스타워즈 덱빌딩","Star Wars: The Deckbuilding Game"]},
{"slug":"스타트업스","bgg_id":"223770","names":["스타트업스","Startups"]},
{"slug":"스탁파일","bgg_id":"161614","names":["스탁파일","Stockpile"]},
{"slug":"스트라테고-퀵배틀","bgg_id":"197108","names":["스트라테고 퀵배틀","Stratego Quick Battle"]},
{"slug":"스파이vs스파이","bgg_id":"299569","names":["스파이vs스파이","Kompromat"]},
{"slug":"스페이스-크루","bgg_id":"284083","names":["스페이스 크루","The Crew: The Quest for Planet Nine"]},
{"slug":"스플렌더","bgg_id":"148228","names":["스플렌더","Splendor"]},
{"slug":"스플렌더-대결","bgg_id":"364073","names":["스플렌더 대결","Splendor Duel"]},
{"slug":"스플렌더-마블","bgg_id":"293296","names":["스플렌더 마블","Splendor: Marvel"]},
{"slug":"스플렌더-찬란한도시확장","bgg_id":"220653","names":["스플렌더 찬란한도시확장","Splendor: Cities of Splendor"]},
{"slug":"스플렌더-포켓몬","bgg_id":"406291","names":["스플렌더 포켓몬","스플렌더: Pokémon (Splendor: Pokémon)"]},
{"slug":"슬리핑퀸즈","bgg_id":"17053","names":["슬리핑퀸즈","Sleeping Queens"]},
{"slug":"시간을달리는트라이앵글-머더미스터리미니","bgg_id":"379872","names":["시간을달리는트라이앵글 (머더미스터리미니 )","시간을 달리는 트라이앵글"]},
{"slug":"시냅스챌린지2","bgg_id":"251481","names":["시냅스챌린지2","Braintopia Beyond"]},
{"slug":"시볼루션","bgg_id":"400602","names":["시볼루션","Civolution"]},
{"slug":"시즌스-마법에걸린왕국-운명의길-확장","bgg_id":"108745","names":["시즌스 (+마법에걸린왕국, 운명의길 확장)","Seasons"]},
{"slug":"시체와온천-머더미스터리미니","bgg_id":"370748","names":["시체와온천 (머더미스터리미니)","In an Inn"]},
{"slug":"시티체이스","bgg_id":"346625","names":["시티체이스","City Chase"]},
{"slug":"실버-아뮬렛","bgg_id":"278553","names":["실버 아뮬렛","Silver"]},
{"slug":"썬플라워밸리","bgg_id":"228390","names":["썬플라워밸리","Sunflower Valley"]},
{"slug":"쓰루디에이지스-신판","bgg_id":"182028","names":["쓰루디에이지스 신판","Through the Ages: A New Story of Civilization"]},
{"slug":"아그리콜라","bgg_id":"31260","names":["아그리콜라","Agricola"]},
{"slug":"아그리콜라-크고작은생물들-확장","bgg_id":"119890","names":["아그리콜라 크고작은생물들 + 확장","Agricola: All Creatures Big and Small"]},
{"slug":"아노1800","bgg_id":"311193","names":["아노1800","Anno 1800: The Board Game"]},
{"slug":"아를의평원","bgg_id":"159675","names":["아를의평원","Fields of Arle"]},
{"slug":"아발론-클래식","bgg_id":"526","names":["아발론 클래식","Abalone"]},
{"slug":"아브라카왓","bgg_id":"163930","names":["아브라카왓","Abracada...What?"]},
{"slug":"아야르","bgg_id":"429438","names":["아야르","Ayar: Children of the Sun"]},
{"slug":"아줄","bgg_id":"230802","names":["아줄","Azul"]},
{"slug":"아컴호러카드게임-던위치-확장","bgg_id":"205637","names":["아컴호러카드게임 + 던위치 확장","Arkham Horror: The Card Game"]},
{"slug":"아쿠아티카","bgg_id":"283393","names":["아쿠아티카","Aquatica"]},
{"slug":"아크노바-마린월드-확장","bgg_id":"342942","names":["아크노바 + 마린월드 확장","Ark Nova"]},
{"slug":"아크로폴리스","bgg_id":"357563","names":["아크로폴리스","Akropolis"]},
{"slug":"아키텍추라","bgg_id":"256390","names":["아키텍추라","Architectura"]},
{"slug":"알렉산드리아-도서관","bgg_id":"432834","names":["알렉산드리아 도서관","The Great Library"]},
{"slug":"알마마터","bgg_id":"299960","names":["알마마터","Alma Mater"]},
{"slug":"알케미스트-왕의골렘-합본","bgg_id":"161970","names":["알케미스트 (왕의골렘 합본)","Alchemists"]},
{"slug":"암스테르담","bgg_id":"314582","names":["암스테르담","Amsterdam"]},
{"slug":"애꾸눈선장룰렛게임","bgg_id":null,"names":["애꾸눈선장룰렛게임"]},
{"slug":"액시스앤얼라이어스1941-영","bgg_id":"123185","names":["액시스앤얼라이어스1941 (영)","Axis & Allies: 1941"]},
{"slug":"액시스앤얼라이어스1942-영","bgg_id":"41863","names":["액시스앤얼라이어스1942 (영)","Axis & Allies: 1942"]},
{"slug":"야옹섬","bgg_id":"281259","names":["야옹섬","The Isle of Cats"]},
{"slug":"양적완화QE","bgg_id":"266830","names":["양적완화(Q.E.)","QE"]},
{"slug":"어비스","bgg_id":"155987","names":["어비스","Abyss"]},
{"slug":"어센션","bgg_id":"69789","names":["어센션","Ascension: Deckbuilding Game"]},
{"slug":"어스","bgg_id":"350184","names":["어스","Earth"]},
{"slug":"언더워터시티즈","bgg_id":"247763","names":["언더워터시티즈","Underwater Cities"]},
{"slug":"언더폴링스카이즈","bgg_id":"306735","names":["언더폴링스카이즈","Under Falling Skies"]},
{"slug":"언락철가면을찾아서","bgg_id":"5556","names":["언락:철가면을찾아서","Treasure (in the Canadian Rockies)"]},
{"slug":"언락1","bgg_id":"213460","names":["언락1","Unlock!: Escape Adventures"]},
{"slug":"언락2","bgg_id":"228867","names":["언락2","Unlock!: Mystery Adventures"]},
{"slug":"언락3","bgg_id":"239307","names":["언락3","Unlock!: Secret Adventures"]},
{"slug":"언락5","bgg_id":"266121","names":["언락5","Unlock!: Heroic Adventures"]},
{"slug":"언락6","bgg_id":"279613","names":["언락6","Unlock!: Timeless Adventures"]},
{"slug":"언락7","bgg_id":"294612","names":["언락7","Unlock!: Epic Adventures"]},
{"slug":"언매치드","bgg_id":"274637","names":["언매치드","Unmatched: Battle of Legends, Volume One"]},
{"slug":"얼티밋레일로드","bgg_id":"329591","names":["얼티밋레일로드","Ultimate Railroads"]},
{"slug":"에버델","bgg_id":"199792","names":["에버델","Everdell"]},
{"slug":"에버델듀오","bgg_id":"425005","names":["에버델듀오","Everdell Duo"]},
{"slug":"에에스오브스페이드","bgg_id":"429861","names":["에에스오브스페이드","Ace of Spades"]},
{"slug":"에이다","bgg_id":null,"names":["에이다"]},
{"slug":"에이언즈-엔드","bgg_id":"191189","names":["에이언즈 엔드","Aeon's End"]},
{"slug":"에이전트애비뉴","bgg_id":"422732","names":["에이전트애비뉴","Agent Avenue"]},
{"slug":"에즈라와-느헤미아","bgg_id":"386368","names":["에즈라와 느헤미아","Ezra and Nehemiah"]},
{"slug":"엑시트-버려진오두막","bgg_id":"203420","names":["엑시트 버려진오두막","EXIT: The Game – The Abandoned Cabin"]},
{"slug":"엑시트-불길한고성","bgg_id":"226520","names":["엑시트 불길한고성","EXIT: The Game – The Sinister Mansion"]},
{"slug":"엑시트-연구실의비밀","bgg_id":"203417","names":["엑시트 연구실의비밀","EXIT: The Game – The Secret Lab"]},
{"slug":"엑시트-저주받은-섬","bgg_id":"215841","names":["엑시트 저주받은 섬","EXIT: The Game – The Forgotten Island"]},
{"slug":"엔데버-대항해시대","bgg_id":"233398","names":["엔데버 대항해시대","Endeavor: Age of Sail"]},
{"slug":"엔데버심해","bgg_id":"367966","names":["엔데버심해","Endeavor: Deep Sea"]},
{"slug":"엔들리스윈확장2","bgg_id":"305096","names":["엔들리스윈(+확장2)","Endless Winter: Paleoamericans"]},
{"slug":"엘더베일의거처","bgg_id":"271055","names":["엘더베일의거처","Dwellings of Eldervale"]},
{"slug":"엘드리치호러-확장","bgg_id":"146021","names":["엘드리치호러 (+확장)","Eldritch Horror"]},
{"slug":"엘리베이터앞에서","bgg_id":"278751","names":["엘리베이터앞에서","In Front of the Elevators"]},
{"slug":"영리한여우","bgg_id":"244522","names":["영리한여우","That's Pretty Clever!"]},
{"slug":"영웅을빌려줘","bgg_id":"135116","names":["영웅을빌려줘","Rent a Hero"]},
{"slug":"오-미우바우","bgg_id":"311031","names":["오 미우바우","Five Three Five"]},
{"slug":"오딘을위하여-노르웨이-사람들-확장-소형확장1","bgg_id":"177736","names":["오딘을위하여 + 노르웨이 사람들 확장 + 소형확장1","A Feast for Odin"]},
{"slug":"오라파마인","bgg_id":"424152","names":["오라파마인","Orapa Mine"]},
{"slug":"오를레앙확장2","bgg_id":"164928","names":["오를레앙+확장2","Orléans"]},
{"slug":"오를로이","bgg_id":"429405","names":["오를로이","Orloj: The Prague Astronomical Clock"]},
{"slug":"오리진스확장","bgg_id":"322588","names":["오리진스+확장","Origins: First Builders"]},
{"slug":"오버부킹","bgg_id":"354328","names":["오버부킹","Overbooking"]},
{"slug":"오스티아","bgg_id":"347767","names":["오스티아","Ostia"]},
{"slug":"오하나미","bgg_id":"270314","names":["오하나미","Ohanami"]},
{"slug":"온마스","bgg_id":"184267","names":["온마스","On Mars"]},
{"slug":"왕국의수도-프라하","bgg_id":"308765","names":["왕국의수도 프라하","Praga Caput Regni"]},
{"slug":"요람에서무덤까지","bgg_id":"371787","names":["요람에서무덤까지","Cradle to Grave"]},
{"slug":"요코하마","bgg_id":"196340","names":["요코하마","Yokohama"]},
{"slug":"용사가죽었다미스터리파티시리즈","bgg_id":null,"names":["용사가죽었다(미스터리파티시리즈)"]},
{"slug":"우드크래프트","bgg_id":"355093","names":["우드크래프트","Woodcraft"]},
{"slug":"우봉고-3D프로","bgg_id":"46396","names":["우봉고 3D프로","Ubongo 3D"]},
{"slug":"우봉고3D","bgg_id":"269971","names":["우봉고3D","Ubongo!: 3-D Family"]},
{"slug":"우봉고미니","bgg_id":"28258","names":["우봉고미니","Ubongo Mini"]},
{"slug":"워체스트","bgg_id":"249259","names":["워체스트","War Chest"]},
{"slug":"워터게이트","bgg_id":"274364","names":["워터게이트","Watergate"]},
{"slug":"워터딥의군주들","bgg_id":"110327","names":["워터딥의군주들","Lords of Waterdeep"]},
{"slug":"원더랜드워-풀확","bgg_id":"227935","names":["원더랜드워 풀확","Wonderland's War"]},
{"slug":"원더풀월드-부폐와진보-확장-전쟁과-평화-확장","bgg_id":"271324","names":["원더풀월드 + 부폐와진보 확장 + 전쟁과 평화 확장","It's a Wonderful World"]},
{"slug":"원더풀킹덤","bgg_id":"327711","names":["원더풀킹덤","It's a Wonderful Kingdom"]},
{"slug":"원덱던전-스토리즈-확장","bgg_id":"179275","names":["원덱던전 + 스토리즈 확장","One Deck Dungeon"]},
{"slug":"웨일스트리트-전용매트","bgg_id":"396995","names":["웨일스트리트 + 전용매트","Whale Street"]},
{"slug":"웬디어른이되렴머더미스터리미니","bgg_id":"370749","names":["웬디어른이되렴(머더미스터리미니)","Wendy, Grow Up"]},
{"slug":"웰컴백투더던전","bgg_id":"195043","names":["웰컴백투더던전","Welcome Back to the Dungeon"]},
{"slug":"위대한로렌초","bgg_id":"203993","names":["위대한로렌초","Lorenzo il Magnifico"]},
{"slug":"위치스톤","bgg_id":"318560","names":["위치스톤","Witchstone"]},
{"slug":"윈드밀밸리","bgg_id":"403441","names":["윈드밀밸리","Windmill Valley"]},
{"slug":"윙스팬-아시아-오세아니아","bgg_id":"266192","names":["윙스팬 + 아시아 + 오세아니아","Wingspan"]},
{"slug":"육식동물짓이야","bgg_id":"451594","names":["육식동물짓이야","A Carnivore Did It!"]},
{"slug":"이베큐에이션","bgg_id":"382843","names":["이베큐에이션","Evacuation"]},
{"slug":"이봐그건내물고기야영","bgg_id":"8203","names":["이봐그건내물고기야(영)","Hey, That's My Fish!"]},
{"slug":"이스탄불-주사위게임","bgg_id":"235488","names":["이스탄불 주사위게임","Istanbul: The Dice Game"]},
{"slug":"이지컴이지고","bgg_id":"10672","names":["이지컴이지고","Easy Come, Easy Go"]},
{"slug":"익스플로딩키튼","bgg_id":"172225","names":["익스플로딩키튼","Exploding Kittens"]},
{"slug":"인더스트리아","bgg_id":"8124","names":["인더스트리아","Industria"]},
{"slug":"인사이더블랙","bgg_id":"307997","names":["인사이더블랙","Insider Black"]},
{"slug":"인사이드잡","bgg_id":"324914","names":["인사이드잡","Inside Job"]},
{"slug":"인쉬","bgg_id":"155821","names":["인쉬","Inis"]},
{"slug":"임페리얼스팀","bgg_id":"338760","names":["임페리얼스팀","Imperial Steam"]},
{"slug":"임호텝","bgg_id":"191862","names":["임호텝","Imhotep"]},
{"slug":"임호텝-대결","bgg_id":"255674","names":["임호텝 대결","Imhotep: The Duel"]},
{"slug":"자금성-디럭스","bgg_id":"250458","names":["자금성 디럭스","Gùgōng"]},
{"slug":"자반도르의셉터","bgg_id":"13884","names":["자반도르의셉터","The Scepter of Zavandor"]},
{"slug":"자이푸르","bgg_id":"54043","names":["자이푸르","Jaipur"]},
{"slug":"전국-첫번째제국","bgg_id":"381819","names":["전국 첫번째제국","Zhanguo: The First Empire"]},
{"slug":"전지적추리시점","bgg_id":"400995","names":["전지적추리시점","Perspectives"]},
{"slug":"점박이","bgg_id":"372559","names":["점박이","Spots"]},
{"slug":"정령섬-가지와발톱-확장","bgg_id":"162886","names":["정령섬 + 가지와발톱 확장","Spirit Island"]},
{"slug":"제왕의깃발","bgg_id":"287084","names":["제왕의깃발","Oriflamme"]},
{"slug":"제왕의불꽃","bgg_id":"313261","names":["제왕의불꽃","Oriflamme: Ablaze"]},
{"slug":"젠가","bgg_id":"2452","names":["젠가","Jenga"]},
{"slug":"좀비사이드-무기를-들어라","bgg_id":"364792","names":["좀비사이드 무기를 들어라","Zombicide: Gear Up"]},
{"slug":"종이와바다","bgg_id":"367220","names":["종이와바다","Sea Salt & Paper"]},
{"slug":"죄와벌의도서관미스터리파티시리즈","bgg_id":"11612","names":["죄와벌의도서관(미스터리파티시리즈)","Crime"]},
{"slug":"줄로레또","bgg_id":"27588","names":["줄로레또","Zooloretto"]},
{"slug":"지킬하이드스코틀랜드야드","bgg_id":"377793","names":["지킬&하이드&스코틀랜드야드","Jekyll & Hyde vs Scotland Yard"]},
{"slug":"차이나타운","bgg_id":"47","names":["차이나타운","Chinatown"]},
{"slug":"챠오챠오","bgg_id":"1163","names":["챠오챠오","Ciao, Ciao..."]},
{"slug":"첫번째화성인","bgg_id":"192455","names":["첫번째화성인","First Martians: Adventures on the Red Planet"]},
{"slug":"체스","bgg_id":"171","names":["체스","Chess"]},
{"slug":"촐킨","bgg_id":"126163","names":["촐킨","Tzolk'in: The Mayan Calendar"]},
{"slug":"치킨차차-미니","bgg_id":"3570","names":["치킨차차 미니","Chicken Cha Cha Cha"]},
{"slug":"칠교신도시","bgg_id":"391497","names":["칠교신도시","Tangram City"]},
{"slug":"카나가와","bgg_id":"200147","names":["카나가와","Kanagawa"]},
{"slug":"카네기","bgg_id":"310873","names":["카네기","Carnegie"]},
{"slug":"카르카손-20주년-기념판","bgg_id":"822","names":["카르카손 20주년 기념판","Carcassonne"]},
{"slug":"카르페디엠","bgg_id":"245934","names":["카르페디엠","Carpe Diem"]},
{"slug":"카리바","bgg_id":"84732","names":["카리바","Kariba"]},
{"slug":"카베르나-잊힌종족-확장","bgg_id":"102794","names":["카베르나 + 잊힌종족 확장","Caverna: The Cave Farmers"]},
{"slug":"카베르나-동대동","bgg_id":"220520","names":["카베르나 동대동","Caverna: Cave vs Cave"]},
{"slug":"카보","bgg_id":"271321","names":["카보","CABO (Second Edition)"]},
{"slug":"카이사르","bgg_id":"338957","names":["카이사르","Caesar!: Seize Rome in 20 Minutes!"]},
{"slug":"카탄영-기사56인-확장","bgg_id":"13","names":["카탄(영) + 기사,56인 확장","Catan"]},
{"slug":"카후나","bgg_id":"394","names":["카후나","Kahuna"]},
{"slug":"캐노피","bgg_id":"295607","names":["캐노피","Canopy"]},
{"slug":"캐스캐디아","bgg_id":"295947","names":["캐스캐디아","Cascadia"]},
{"slug":"캐슬콤보","bgg_id":"416851","names":["캐슬콤보","Castle Combo"]},
{"slug":"캘리코","bgg_id":"283155","names":["캘리코","Calico"]},
{"slug":"캡틴블랙잭","bgg_id":"183528","names":["캡틴블랙잭","Captain Black"]},
{"slug":"캣레이디","bgg_id":"228504","names":["캣레이디","Cat Lady"]},
{"slug":"커피러시","bgg_id":"377061","names":["커피러시","Coffee Rush"]},
{"slug":"컬러레또","bgg_id":"5782","names":["컬러레또","Coloretto"]},
{"slug":"케일러스1303","bgg_id":"284818","names":["케일러스1303","Caylus 1303"]},
{"slug":"코덱스","bgg_id":"314503","names":["코덱스","Codex Naturalis"]},
{"slug":"코드네임-듀엣","bgg_id":"224037","names":["코드네임 듀엣","Codenames: Duet"]},
{"slug":"코티지가든","bgg_id":"204027","names":["코티지가든","Cottage Garden"]},
{"slug":"콩코르디아-비너스-확장","bgg_id":"124361","names":["콩코르디아 + 비너스 확장","Concordia"]},
{"slug":"콰이어트하우스","bgg_id":"411396","names":["콰이어트하우스","Quiet House"]},
{"slug":"쿠키런킹덤","bgg_id":"359009","names":["쿠키런킹덤","Cookie Run: Kingdom The Board Game"]},
{"slug":"쿠키박스-포켓몬","bgg_id":"202564","names":["쿠키박스 포켓몬","Cookie Box"]},
{"slug":"쿠트나호라","bgg_id":"385610","names":["쿠트나호라","Kutná Hora: The City of Silver"]},
{"slug":"쿼리도","bgg_id":"624","names":["쿼리도","Quoridor"]},
{"slug":"쿼키서킷","bgg_id":"274093","names":["쿼키서킷","Quirky Circuits"]},
{"slug":"퀵소","bgg_id":"3190","names":["퀵소","Quixo"]},
{"slug":"퀸도미노","bgg_id":"232043","names":["퀸도미노","Queendomino"]},
{"slug":"큐비토스","bgg_id":"298069","names":["큐비토스","Cubitos"]},
{"slug":"크라스카리어트","bgg_id":"243430","names":["크라스카리어트","Dealt!"]},
{"slug":"크루세이더","bgg_id":"170624","names":["크루세이더","Crusaders: Thy Will Be Done"]},
{"slug":"크리스탈팰리스","bgg_id":"280480","names":["크리스탈팰리스","Crystal Palace"]},
{"slug":"크베들린부르크의돌팔이약장수","bgg_id":"244521","names":["크베들린부르크의돌팔이약장수","Quacks"]},
{"slug":"클라스크","bgg_id":"165722","names":["클라스크","KLASK"]},
{"slug":"클랜오브칼레도니아","bgg_id":"216132","names":["클랜오브칼레도니아","Clans of Caledonia"]},
{"slug":"클랭크","bgg_id":"201808","names":["클랭크","Clank!: A Deck-Building Adventure"]},
{"slug":"클랭크카타콤","bgg_id":"365717","names":["클랭크카타콤","Clank!: Catacombs"]},
{"slug":"클러스터","bgg_id":"277458","names":["클러스터","Kluster"]},
{"slug":"클레임1클레임2","bgg_id":"233961","names":["클레임1+클레임2","Claim"]},
{"slug":"클리닉","bgg_id":"272739","names":["클리닉","Clinic: Deluxe Edition"]},
{"slug":"키친러시","bgg_id":"223953","names":["키친러시","Kitchen Rush"]},
{"slug":"킹덤오브다이스","bgg_id":"436650","names":["킹덤오브다이스","Kingdom of Dice"]},
{"slug":"킹도미노","bgg_id":"204583","names":["킹도미노","Kingdomino"]},
{"slug":"타르기","bgg_id":"118048","names":["타르기","Targi"]},
{"slug":"타이니에픽던전-스토리즈-확장","bgg_id":"331787","names":["타이니에픽던전 + 스토리즈 확장","Tiny Epic Dungeons"]},
{"slug":"타이니타운","bgg_id":"265736","names":["타이니타운","Tiny Towns"]},
{"slug":"탁상탐정단1","bgg_id":null,"names":["탁상탐정단1"]},
{"slug":"탁상탐정단2","bgg_id":null,"names":["탁상탐정단2"]},
{"slug":"탁상탐정단3","bgg_id":null,"names":["탁상탐정단3"]},
{"slug":"탁상탐정단4","bgg_id":null,"names":["탁상탐정단4"]},
{"slug":"탐험가들","bgg_id":"368413","names":["탐험가들","Relic Hunters"]},
{"slug":"태양너머로-새여명의지도자들-확장","bgg_id":"317985","names":["태양너머로 (+새여명의지도자들 확장)","Beyond the Sun"]},
{"slug":"태양신라","bgg_id":"12","names":["태양신라","Ra"]},
{"slug":"테라포밍마스-서곡-맵확장","bgg_id":"167791","names":["테라포밍마스 + 서곡 + 맵확장","Terraforming Mars"]},
{"slug":"테라포밍마스주사위","bgg_id":"296108","names":["테라포밍마스주사위","Terraforming Mars: The Dice Game"]},
{"slug":"테오티우아칸","bgg_id":"229853","names":["테오티우아칸","Teotihuacan: City of Gods"]},
{"slug":"테케누","bgg_id":"297030","names":["테케누","Tekhenu: Obelisk of the Sun"]},
{"slug":"텔미모어","bgg_id":"378256","names":["텔미모어","Tell Me More"]},
{"slug":"트라야누스","bgg_id":"102680","names":["트라야누스","Trajan"]},
{"slug":"트루아-영","bgg_id":"73439","names":["트루아 (영)","Troyes"]},
{"slug":"트릭케리언","bgg_id":"163068","names":["트릭케리언","Trickerion: Legends of Illusion"]},
{"slug":"트릭테이커스","bgg_id":"343566","names":["트릭테이커스","TRICKTAKERs"]},
{"slug":"티츄-딜럭스","bgg_id":"215","names":["티츄 딜럭스","Tichu"]},
{"slug":"티칼","bgg_id":"54","names":["티칼","Tikal"]},
{"slug":"티켓투라이드-유럽-15주년-기념판","bgg_id":"9209","names":["티켓투라이드 유럽 15주년 기념판","Ticket to Ride"]},
{"slug":"티키토플","bgg_id":"34373","names":["티키토플","Tiki Topple"]},
{"slug":"틸레툼","bgg_id":"351913","names":["틸레툼","Tiletum"]},
{"slug":"파러웨이","bgg_id":"385761","names":["파러웨이","Faraway"]},
{"slug":"파수꾼","bgg_id":"228855","names":["파수꾼","Set a Watch"]},
{"slug":"팍스파미르","bgg_id":"256960","names":["팍스파미르","Pax Pamir: Second Edition"]},
{"slug":"판타지디펜스","bgg_id":"223950","names":["판타지디펜스","Fantasy Defense"]},
{"slug":"판타지왕국","bgg_id":"223040","names":["판타지왕국","Fantasy Realms"]},
{"slug":"팔레오","bgg_id":"300531","names":["팔레오","Paleo"]},
{"slug":"패치워크-크리스마스에디션","bgg_id":"163412","names":["패치워크 크리스마스에디션","Patchwork"]},
{"slug":"팬데믹-벼랑끝에서-확장","bgg_id":"30549","names":["팬데믹 + 벼랑끝에서 확장","Pandemic"]},
{"slug":"팬암영","bgg_id":"303057","names":["팬암(영)","Pan Am"]},
{"slug":"퍼스트클래스","bgg_id":"206941","names":["퍼스트클래스","First Class: All Aboard the Orient Express!"]},
{"slug":"펄서2849","bgg_id":"228341","names":["펄서2849","Pulsar 2849"]},
{"slug":"페야의늪","bgg_id":"438442","names":["페야의늪","Feya's Swamp"]},
{"slug":"페이퍼사파리","bgg_id":"39534","names":["페이퍼사파리","Paper Safari"]},
{"slug":"페이퍼사파리스모키","bgg_id":"39534","names":["페이퍼사파리(스모키)","Paper Safari"]},
{"slug":"펜스테르담","bgg_id":null,"names":["펜스테르담"]},
{"slug":"펠리시티-자루속고양이","bgg_id":"32125","names":["펠리시티 자루속고양이","Felicity: The Cat in the Sack"]},
{"slug":"펭귄얼음깨기","bgg_id":"225981","names":["펭귄얼음깨기","Penguin Trap"]},
{"slug":"포레스트셔플","bgg_id":"391163","names":["포레스트셔플","Forest Shuffle"]},
{"slug":"포비든데저트","bgg_id":"136063","names":["포비든데저트","Forbidden Desert"]},
{"slug":"포비든아일랜드","bgg_id":"65244","names":["포비든아일랜드","Forbidden Island"]},
{"slug":"포션폭발-다섯번째학생-확장","bgg_id":"180974","names":["포션폭발 + 다섯번째학생 확장","Potion Explosion"]},
{"slug":"포켓디텍티브-13","bgg_id":"275589","names":["포켓디텍티브 (1~3)","Pocket Detective"]},
{"slug":"포켓몬사다리게임","bgg_id":null,"names":["포켓몬사다리게임"]},
{"slug":"포트로얄","bgg_id":"156009","names":["포트로얄","Port Royal"]},
{"slug":"폭시","bgg_id":"359318","names":["폭시","Foxy"]},
{"slug":"푸들택시","bgg_id":"429662","names":["푸들택시","Poodle Taxi"]},
{"slug":"푸에르토리코-2014","bgg_id":"3076","names":["푸에르토리코 2014","Puerto Rico"]},
{"slug":"프라이머-각성","bgg_id":"303731","names":["프라이머 각성","Primal: The Awakening"]},
{"slug":"프레스코","bgg_id":"66188","names":["프레스코","Fresco"]},
{"slug":"프로젝트L","bgg_id":"260180","names":["프로젝트L","Project L"]},
{"slug":"플립타운","bgg_id":"352418","names":["플립타운","Fliptown"]},
{"slug":"피렌체의제후-영","bgg_id":"555","names":["피렌체의제후 (영)","The Princes of Florence"]},
{"slug":"핀카","bgg_id":"40628","names":["핀카","Finca"]},
{"slug":"필름을감아일","bgg_id":"215471","names":["필름을감아(일)","Photograph"]},
{"slug":"하나미코지","bgg_id":"158600","names":["하나미코지","Hanamikoji"]},
{"slug":"하나비-거대한불꽃","bgg_id":"98778","names":["하나비 거대한불꽃","Hanabi"]},
{"slug":"하다라","bgg_id":"269144","names":["하다라","Hadara"]},
{"slug":"하드리아누스방벽","bgg_id":"304783","names":["하드리아누스방벽","Hadrian's Wall"]},
{"slug":"하모니즈","bgg_id":"414317","names":["하모니즈","Harmonies"]},
{"slug":"하이브","bgg_id":"2655","names":["하이브","Hive"]},
{"slug":"하이소사이어티","bgg_id":"220","names":["하이소사이어티","High Society"]},
{"slug":"하트오브크라운페어리-확장2","bgg_id":"131904","names":["하트오브크라운페어리 + 확장2","Heart of Crown"]},
{"slug":"한자토이토니카-빅박스","bgg_id":"286749","names":["한자토이토니카 빅박스","Hansa Teutonica: Big Box"]},
{"slug":"할러타우","bgg_id":"300322","names":["할러타우","Hallertau"]},
{"slug":"할리갈리컵스","bgg_id":"146149","names":["할리갈리컵스","Quick Cups"]},
{"slug":"할리우드골든에이지","bgg_id":"904","names":["할리우드골든에이지","Nightmare Productions"]},
{"slug":"항로개척자","bgg_id":"434343","names":["항로개척자","Uncharted Passage"]},
{"slug":"해기스","bgg_id":"37628","names":["해기스","Haggis"]},
{"slug":"핵클레드-확장","bgg_id":"352228","names":["핵클레드 + 확장","HacKClaD"]},
{"slug":"햄버거타이쿤","bgg_id":"223094","names":["햄버거타이쿤","Burgermania"]},
{"slug":"행복을찾아서","bgg_id":"181687","names":["행복을찾아서","The Pursuit of Happiness"]},
{"slug":"행성x를찾아서","bgg_id":"279537","names":["행성x를찾아서","The Search for Planet X"]},
{"slug":"허즐방탈출-Hex-it","bgg_id":null,"names":["허즐방탈출 Hex-it"]},
{"slug":"헤게모니-역사적사건들-확장","bgg_id":"321608","names":["헤게모니 + 역사적사건들 확장","Hegemony: Lead Your Class to Victory"]},
{"slug":"혁신의시대","bgg_id":"383179","names":["혁신의시대","Age of Innovation"]},
{"slug":"황금의강영","bgg_id":"399941","names":["황금의강(영)","River of Gold"]},
{"slug":"황금의땅-엘도라도","bgg_id":"217372","names":["황금의땅 엘도라도","The Quest for El Dorado"]},
{"slug":"황하와장강","bgg_id":"244114","names":["황하와장강","Yellow & Yangtze"]},
{"slug":"황혼의투쟁","bgg_id":"12333","names":["황혼의투쟁","Twilight Struggle"]},
{"slug":"후지","bgg_id":"258308","names":["후지","Fuji"]},
{"slug":"휘슬마운틴","bgg_id":"301255","names":["휘슬마운틴","Whistle Mountain"]},
{"slug":"럼블네이션","bgg_id":"266722","names":["럼블네이션","Rumble Nation"]},
{"slug":"테베","bgg_id":"30869","names":["테베","Thebes"]},
{"slug":"원드러스크리처","bgg_id":"400366","names":["원드러스크리처","Wondrous Creatures"]},
{"slug":"글렌모어연대기","bgg_id":"265188","names":["글렌모어연대기","Glen More II: Chronicles"]},
{"slug":"딥씨크루","bgg_id":null,"names":["딥씨크루"]},
{"slug":"에이다의꿈","bgg_id":"413469","names":["에이다의꿈","Ada's Dream"]},
{"slug":"레지사이드-레거시","bgg_id":null,"names":["레지사이드 레거시"]},
{"slug":"사라진속옷과-하늘을나는물고기","bgg_id":"350586","names":["사라진속옷과 하늘을나는물고기","消えたパンツと空飛ぶサカナ (Kieta Pantsu To Soratobu SAKANA)"]},
{"slug":"로나에나-재앙의-선물","bgg_id":"350585","names":["로나에나: 재앙의 선물","ロナエナ ―厄災のギフト (Ronaena: Gift of Disaster)"]},
{"slug":"아르낙의잊혀진유적","bgg_id":"312484","names":["아르낙의잊혀진유적","Lost Ruins of Arnak"]},
{"slug":"스위트랜드","bgg_id":"425445","names":["스위트랜드","Sweet Lands"]},
{"slug":"니폰-자이바츠","bgg_id":"434367","names":["니폰 자이바츠","Nippon: Zaibatsu"]},
{"slug":"섀클턴베이스기업확장포함","bgg_id":"408180","names":["섀클턴베이스(기업확장포함)","Shackleton Base: A Journey to the Moon"]},
{"slug":"이-세계에-오신-것을-환영합니다","bgg_id":null,"names":["이 세계에 오신 것을 환영합니다"]},
{"slug":"0719-낙하를-향하는-두-개의-수","bgg_id":null,"names":["0719: 낙하를 향하는 두 개의 수"]},
{"slug":"개화-꽃피우다","bgg_id":null,"names":["개화: 꽃피우다"]},
{"slug":"유각관의-살인","bgg_id":null,"names":["유각관의 살인"]},
{"slug":"괴조는-깊은-탄식의-끝에","bgg_id":null,"names":["괴조는 깊은 탄식의 끝에"]},
{"slug":"숨겨진-이야기-H","bgg_id":null,"names":["숨겨진 이야기 H"]},
{"slug":"축구게임","bgg_id":null,"names":["축구게임"]},
{"slug":"숲속의여우듀엣","bgg_id":"288169","names":["숲속의여우듀엣","The Fox in the Forest Duet"]}
]$catalogue$::jsonb);

insert into public.game_played_marks (game_key, user_id, marked_at, game_label)
select game_key, user_id, min(created_at), (array_agg(label order by created_at desc))[1]
from public.game_status_preferences
where kind = 'liked' and game_key is not null
group by game_key, user_id
on conflict do nothing;

commit;
