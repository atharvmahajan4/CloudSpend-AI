CREATE TABLE teams(id uuid primary key, title text not null, items jsonb not null default '[]', rev int not null default 0);
CREATE TABLE members(id uuid primary key, team uuid references teams, label text not null, access text check(access in ('Owner','Editor','Viewer')), secret text unique not null);
CREATE TABLE sessions(token text primary key, person uuid references members on delete cascade, expires timestamptz default now()+interval '12 hours');
CREATE TABLE invites(token text primary key, team uuid references teams, access text check(access in ('Editor','Viewer')), expires timestamptz default now()+interval '1 day');
ALTER TABLE teams ADD COLUMN IF NOT EXISTS billing jsonb NOT NULL DEFAULT '{"currency":"INR","budget":0,"lines":[]}'::jsonb;
