ALTER TABLE members ADD COLUMN IF NOT EXISTS recovery_hash text UNIQUE;
CREATE INDEX IF NOT EXISTS member_team_idx ON members(team);
CREATE INDEX IF NOT EXISTS session_user_idx ON sessions(person);
CREATE INDEX IF NOT EXISTS invite_team_idx ON invites(team);
CREATE TABLE IF NOT EXISTS login_limits (
  bucket text PRIMARY KEY, until_at timestamptz NOT NULL, hits integer NOT NULL
);
CREATE TABLE IF NOT EXISTS team_history (
  team uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
  rev integer NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL, operation text NOT NULL,
  items jsonb NOT NULL, billing jsonb NOT NULL,
  PRIMARY KEY (team, rev)
);

CREATE OR REPLACE FUNCTION cs_write(session_hash text, expected integer, action_name text, payload jsonb)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  person_record members%ROWTYPE;
  current_team teams%ROWTYPE;
  previous team_history%ROWTYPE;
BEGIN
  SELECT m.* INTO person_record FROM members m JOIN sessions s ON s.person=m.id
   WHERE s.token=session_hash AND s.expires>now() AND m.access IN ('Owner','Editor')
   FOR SHARE OF m,s;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO current_team FROM teams WHERE id=person_record.team FOR UPDATE;
  IF current_team.rev IS DISTINCT FROM expected THEN RETURN NULL; END IF;
  IF action_name='restore' THEN
    IF person_record.access<>'Owner' THEN RETURN NULL; END IF;
    SELECT * INTO previous FROM team_history WHERE team=current_team.id AND rev=(payload->>'rev')::integer;
    IF NOT FOUND THEN RETURN NULL; END IF;
  ELSIF action_name NOT IN ('billing','licenses') THEN RETURN NULL;
  END IF;
  INSERT INTO team_history(team,rev,actor,operation,items,billing)
    VALUES(current_team.id,current_team.rev,person_record.label,action_name,current_team.items,current_team.billing);
  UPDATE teams SET
    items=CASE action_name WHEN 'licenses' THEN payload WHEN 'restore' THEN previous.items ELSE items END,
    billing=CASE action_name WHEN 'billing' THEN payload WHEN 'restore' THEN previous.billing ELSE billing END,
    rev=rev+1 WHERE id=current_team.id;
  DELETE FROM team_history WHERE team=current_team.id AND rev<=current_team.rev-20;
  RETURN current_team.rev+1;
END $$;
