INSERT INTO "career_member" ("career_id", "user_id", "club_id", "role")
SELECT "id", "user_id", "club_id", 'owner'
FROM "career"
ON CONFLICT ("career_id", "user_id") DO NOTHING;
