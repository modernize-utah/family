-- Keep only Male/Female and store capital casing.

UPDATE "persons"
SET "sex" = 'Male'
WHERE lower("sex") = 'male';

UPDATE "persons"
SET "sex" = 'Female'
WHERE lower("sex") = 'female';

UPDATE "profiles"
SET "sex" = 'Male'
WHERE lower("sex") = 'male';

UPDATE "profiles"
SET "sex" = 'Female'
WHERE lower("sex") = 'female';
