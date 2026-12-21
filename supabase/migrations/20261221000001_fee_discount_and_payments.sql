-- Only needed for the optional cloud database; the offline app needs nothing.
alter table students add column if not exists fee_discount numeric default 0;
alter table students add column if not exists discount_reason text;
alter table student_fees add column if not exists payments jsonb default '[]'::jsonb;
