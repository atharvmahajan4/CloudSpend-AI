DO $$
DECLARE
 t uuid:=gen_random_uuid(); other_team uuid:=gen_random_uuid();
 owner_id uuid:=gen_random_uuid(); viewer_id uuid:=gen_random_uuid();
 token_a text:=gen_random_uuid()::text; token_b text:=gen_random_uuid()::text;
BEGIN
 INSERT INTO teams(id,title) VALUES(t,'QA'),(other_team,'QA isolated');
 INSERT INTO members(id,team,label,access,secret) VALUES
 (owner_id,t,'Test owner','Owner',gen_random_uuid()::text),
 (viewer_id,other_team,'Test viewer','Viewer',gen_random_uuid()::text);
 INSERT INTO sessions(token,person) VALUES(token_a,owner_id),(token_b,viewer_id);
 IF cs_write(token_a,0,'licenses','[["App",4,2,10,"2028-01-01"]]') IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'save'; END IF;
 IF cs_write(token_b,0,'licenses','[]') IS NOT NULL THEN RAISE EXCEPTION 'role'; END IF;
 IF cs_write(token_a,0,'licenses','[]') IS NOT NULL THEN RAISE EXCEPTION 'stale'; END IF;
 IF cs_write(token_a,1,'restore','{"rev":0}') IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'restore'; END IF;
 IF (SELECT items FROM teams WHERE id=t)<>'[]'::jsonb OR (SELECT rev FROM teams WHERE id=other_team)<>0 THEN RAISE EXCEPTION 'isolation'; END IF;
 UPDATE sessions SET expires=now()-interval '1 minute' WHERE token=token_a;
 IF cs_write(token_a,2,'licenses','[]') IS NOT NULL THEN RAISE EXCEPTION 'expired'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='roll back fixture';
EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
END $$;
