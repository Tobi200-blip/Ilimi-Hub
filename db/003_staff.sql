-- Staff, guardians and invites.
-- Run once as the OWNER role in Neon's SQL Editor.

-- New logins are created with a temporary password; the person must replace it at first sign-in.
alter table users add column if not exists must_change_password boolean not null default false;
