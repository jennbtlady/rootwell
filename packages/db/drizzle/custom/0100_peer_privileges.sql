-- Runs after 0099, which grants every app function to signed-in users. "Riley D." names are
-- for the public page functions only, which call this as its owner. Nobody calls it directly.
revoke execute on function app.public_name(uuid) from authenticated, service_role, anon;
